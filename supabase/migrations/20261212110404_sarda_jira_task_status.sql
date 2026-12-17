-- Last accepted Jira snapshot, separate from customer-facing task data.
create table public.sarda_jira_status_watermarks (
  issue_key text primary key check (issue_key ~ '^DEV-(18[1-9]|19[0-3])$'),
  task_id uuid not null references public.tasks(id) on delete cascade,
  source_updated_at timestamptz not null
);

alter table public.sarda_jira_status_watermarks enable row level security;
revoke all on public.sarda_jira_status_watermarks from public, anon, authenticated, service_role;
grant select, insert, update on public.sarda_jira_status_watermarks to service_role;

create function public.sync_sarda_jira_task_status(
  p_issue_key text,
  p_status_id text,
  p_source_updated_at timestamptz
) returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_references text[];
  v_status text;
  v_match record;
  v_task_id uuid;
  v_previous_status text;
begin
  if p_issue_key is null or p_issue_key !~ '^DEV-(18[1-9]|19[0-3])$'
    or p_source_updated_at is null or not isfinite(p_source_updated_at) then
    return 'out_of_scope';
  end if;

  -- DEV workflow IDs verified in Jira; labels may be localized or renamed.
  v_status := case p_status_id
    when '10000' then 'todo'
    when '10001' then 'in_progress'
    when '10002' then 'in_review'
    when '10003' then 'in_review'
    when '10004' then 'done'
    else null
  end;

  -- Construct U+2014 explicitly so file / shell encoding cannot alter the marker.
  v_references := array[
    format('Jira: %s - https://doscientos.atlassian.net/browse/%s', p_issue_key, p_issue_key),
    format('Jira: %s %s https://doscientos.atlassian.net/browse/%s', p_issue_key, chr(8212), p_issue_key)
  ];

  -- The only link is an exact, standalone line in the internal description.
  -- Lock before comparing the watermark so concurrent deliveries serialize.
  for v_match in
    select t.id, t.status, t.description
    from public.tasks t
    join public.projects p on p.id = t.project_id
    where t.project_id = '8308264a-bd8f-43e7-8682-66ee492fdac7'::uuid
      and p.deleted_at is null and t.deleted_at is null and t.kind = 'task'
      and string_to_array(replace(t.description, chr(13), ''), chr(10)) && v_references
    order by t.id
    limit 2
    for update of t
  loop
    if v_task_id is not null or (
      select count(*)
      from unnest(string_to_array(replace(v_match.description, chr(13), ''), chr(10))) as line
      where line ~ (
        '^Jira: (DEV-(?:18[1-9]|19[0-3])) [-' || chr(8212) ||
        E'] https://doscientos[.]atlassian[.]net/browse/\\1$'
      )
    ) <> 1 then
      return 'ambiguous';
    end if;
    v_task_id := v_match.id;
    v_previous_status := v_match.status;
  end loop;

  if v_task_id is null then return 'unlinked'; end if;

  -- No-op/back-to-back review statuses still advance the watermark. An older
  -- snapshot must not override a newer snapshot that happened to match locally.
  insert into public.sarda_jira_status_watermarks as saved (issue_key, task_id, source_updated_at)
  values (p_issue_key, v_task_id, p_source_updated_at)
  on conflict (issue_key) do update
    set task_id = excluded.task_id, source_updated_at = excluded.source_updated_at
    where saved.task_id <> excluded.task_id or saved.source_updated_at < excluded.source_updated_at;

  if not found then return 'stale'; end if;
  if v_status is null then return 'unmapped'; end if;
  if v_previous_status = v_status then return 'unchanged'; end if;

  update public.tasks
    set status = v_status,
        started_at = case when v_status = 'in_progress' then coalesce(started_at, now()) else started_at end,
        completed_at = case when v_status = 'done' then now() else null end
    where id = v_task_id;

  insert into public.activity_log(entity_type, entity_id, action, details)
    values ('task', v_task_id, 'jira.status_changed', jsonb_build_object(
      'issue_key', p_issue_key,
      'from', v_previous_status,
      'to', v_status,
      'source_updated_at', p_source_updated_at
    ));

  return 'updated';
end;
$$;

revoke all on function public.sync_sarda_jira_task_status(text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.sync_sarda_jira_task_status(text, text, timestamptz) to service_role;

notify pgrst, 'reload schema';
