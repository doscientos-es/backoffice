-- NDA: keep the exact issued text and richer signature evidence.
-- `document` is the rendered NDA (parties, clauses) frozen at issue time, so later
-- changes to settings or to the clause template never alter an issued NDA.
alter table public.lead_ndas
  add column if not exists document jsonb,
  add column if not exists document_hash text,
  add column if not exists signed_role text,
  add column if not exists signed_user_agent text,
  add column if not exists signed_document_hash text;

create or replace function public.lead_ndas_protect_evidence()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.document is not null
     and (new.document is distinct from old.document
          or new.document_hash is distinct from old.document_hash) then
    raise exception 'El texto de un NDA emitido no se puede modificar';
  end if;
  if old.status = 'signed'
     and (new.status is distinct from old.status
          or new.signed_at is distinct from old.signed_at
          or new.signed_name is distinct from old.signed_name
          or new.signed_document_hash is distinct from old.signed_document_hash) then
    raise exception 'Un NDA firmado no se puede modificar';
  end if;
  return new;
end;
$$;

drop trigger if exists lead_ndas_protect_evidence on public.lead_ndas;
create trigger lead_ndas_protect_evidence
  before update on public.lead_ndas
  for each row execute function public.lead_ndas_protect_evidence();

notify pgrst, 'reload schema';
