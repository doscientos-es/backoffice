begin;

-- Keep category paths valid while old app instances may still serve requests.
-- The new path remains bound to the same document id and next version.
create or replace function public.replace_internal_document_file(
  p_document_id uuid,
  p_actor_id uuid,
  p_expected_version int,
  p_expected_path text,
  p_expected_category text,
  p_new_path text,
  p_filename text,
  p_mime_type text,
  p_size_bytes bigint
) returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_document public.internal_documents%rowtype;
  replacement_id uuid;
begin
  select * into current_document
  from public.internal_documents d
  where d.id = p_document_id
    and d.deleted_at is null
    and d.version = p_expected_version
    and d.storage_path = p_expected_path
    and d.category::text = p_expected_category
  for update;

  if not found or not exists (
    select 1 from public.team_members member
    where member.id = p_actor_id
      and member.deleted_at is null
      and member.role in ('owner', 'admin', 'member')
      and (current_document.visibility = 'all_team' or member.role in ('owner', 'admin'))
  ) then
    return false;
  end if;

  if p_new_path = p_expected_path or p_size_bytes is null or p_size_bytes <= 0
    or p_new_path is null
    or p_new_path !~ (
      '^(' || current_document.category::text || '|documents)/' || p_document_id::text ||
      '/v' || (p_expected_version + 1)::text || '-[a-zA-Z0-9._-]+$'
    ) then
    raise exception 'Invalid internal document replacement metadata' using errcode = '22023';
  end if;

  insert into public.internal_document_events (document_id, action, actor_id, payload)
  values (
    p_document_id, 'file_replaced', p_actor_id,
    pg_catalog.jsonb_build_object(
      'from', pg_catalog.jsonb_build_object(
        'filename', split_part(current_document.storage_path, '/', 3),
        'size', current_document.size_bytes,
        'version', p_expected_version
      ),
      'to', pg_catalog.jsonb_build_object(
        'filename', p_filename, 'size', p_size_bytes, 'version', p_expected_version + 1
      )
    )
  ) returning id into replacement_id;

  -- Leave out malformed preexisting pointers, not the audit record. Never
  -- import old audit payloads as revision references.
  if current_document.storage_path ~ (
    '^[a-z_]+/' || p_document_id::text || '/[a-zA-Z0-9._-]+$'
  ) and split_part(current_document.storage_path, '/', 3) not in ('.', '..') then
    insert into public.internal_document_revisions (
      document_id, version, storage_path, replacement_event_id
    ) values (
      p_document_id, p_expected_version, current_document.storage_path, replacement_id
    );
  end if;

  update public.internal_documents
  set storage_path = p_new_path,
      mime_type = p_mime_type,
      size_bytes = p_size_bytes,
      version = p_expected_version + 1,
      updated_at = pg_catalog.now()
  where id = p_document_id;

  return true;
end;
$$;

commit;
