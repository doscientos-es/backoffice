-- NDA: handwritten signature of the counterparty, kept as signature evidence.
-- The issuer's drawing travels inside the frozen `document` (copied, not referenced).
alter table public.lead_ndas
  add column if not exists signed_signature jsonb;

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
          or new.signed_signature is distinct from old.signed_signature
          or new.signed_document_hash is distinct from old.signed_document_hash) then
    raise exception 'Un NDA firmado no se puede modificar';
  end if;
  return new;
end;
$$;

notify pgrst, 'reload schema';
