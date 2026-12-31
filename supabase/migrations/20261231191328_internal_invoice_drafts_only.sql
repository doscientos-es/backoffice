-- Backoffice is an internal drafting tool. Do not issue, cancel or rectify
-- fiscal documents here; the advisor handles issuance in a separate system.
-- Keep existing fiscal evidence and the existing payment ledger intact.
create function public.guard_internal_invoice_draft() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'Emisión fiscal desactivada: crea un borrador para gestoría';
    end if;
  else
    if old.status = 'draft' and new.status <> 'draft' then
      raise exception 'Emisión fiscal desactivada: conserva el borrador para gestoría';
    end if;
    if new.status in ('cancelled', 'rectified') and new.status is distinct from old.status then
      raise exception 'La gestoría debe tramitar las anulaciones y rectificaciones';
    end if;
  end if;
  if new.status = 'draft' and (new.number is not null or new.issued_at is not null) then
    raise exception 'Un borrador interno no puede tener numeración ni fecha de emisión fiscal';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_internal_invoice_draft() from public, anon, authenticated;
create trigger zz_guard_internal_invoice_draft
before insert or update of status, number, issued_at on public.invoices
for each row execute function public.guard_internal_invoice_draft();

create function public.block_verifactu_issuance() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Emisión fiscal VERI*FACTU desactivada';
end;
$$;
revoke all on function public.block_verifactu_issuance() from public, anon, authenticated;
create trigger block_verifactu_ledger_insert
before insert on public.verifactu_ledger
for each row execute function public.block_verifactu_issuance();
create trigger block_verifactu_outbox_insert
before insert on public.verifactu_outbox
for each row execute function public.block_verifactu_issuance();
create trigger block_verifactu_outbox_processing
before update of state on public.verifactu_outbox
for each row when (new.state = 'processing')
execute function public.block_verifactu_issuance();

-- Preserve the existing payment validation, locks, referral discounts, series,
-- and idempotency contract, including compatibility with old webhook clients.
-- Only change fiscal issuance and client visibility, not payment recognition.
do $migration$
declare
  definition text := pg_get_functiondef('public.issue_abaco_subscription_invoice(jsonb,jsonb)'::regprocedure);
  old_visibility constant text := $old$(v_paid_at at time zone 'Europe/Madrid')::date, true) returning id into invoice_id;$old$;
  new_visibility constant text := $new$(v_paid_at at time zone 'Europe/Madrid')::date, false) returning id into invoice_id;$new$;
  old_issue constant text := $old$  perform set_config('app.abaco_invoice_issuance', invoice_id::text, true);
  perform public.issue_invoice_with_number_and_verifactu_outbox(invoice_id, p_software);$old$;
  old_paid constant text := $old$update public.invoices set status = 'paid', paid_at = v_paid_at,$old$;
  new_paid constant text := $new$update public.invoices set paid_at = v_paid_at,$new$;
begin
  if position(old_visibility in definition) = 0 or position(old_issue in definition) = 0
     or position(old_paid in definition) = 0 then
    raise exception 'La función de facturación de suscripciones no coincide con la versión esperada';
  end if;
  execute replace(replace(replace(definition, old_visibility, new_visibility), old_issue, ''), old_paid, new_paid);
end;
$migration$;

notify pgrst, 'reload schema';
