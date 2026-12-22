alter table public.invoices
  drop constraint invoices_issue_date_required_outside_maintenance_draft,
  add constraint invoices_issue_date_required_outside_deferred_draft check (
    issue_date is not null or (
      status = 'draft' and (subscription_id is not null or proposal_payment_plan_item_id is not null)
    )
  );

drop trigger trg_clear_maintenance_draft_issue_date on public.invoices;
alter function public.clear_maintenance_draft_issue_date() rename to clear_deferred_draft_issue_date;

create or replace function public.clear_deferred_draft_issue_date()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'draft' and (new.subscription_id is not null or new.proposal_payment_plan_item_id is not null) then
    new.issue_date := null;
  end if;
  return new;
end;
$$;

create trigger trg_clear_deferred_draft_issue_date
  before insert or update of issue_date, status, subscription_id, proposal_payment_plan_item_id on public.invoices
  for each row execute function public.clear_deferred_draft_issue_date();

-- Existing installments can already have a planning date from draft creation.
update public.invoices i set issue_date = null
 where i.status = 'draft' and i.proposal_payment_plan_item_id is not null
   and i.number is null and i.issued_at is null and i.issue_date is not null
   and i.deleted_at is null
   and not exists (select 1 from public.verifactu_ledger l where l.invoice_id = i.id);

-- Extend the issuance-date rule already used by maintenance. The issuer assigns
-- the date after locking and before writing the invoice and fiscal record.
do $migration$
declare
  definition text := pg_get_functiondef('public.issue_invoice_with_verifactu_outbox_base(uuid,jsonb)'::regprocedure);
  old_date constant text := 'if v_invoice.subscription_id is not null then';
  new_date constant text := 'if v_invoice.subscription_id is not null or v_invoice.proposal_payment_plan_item_id is not null then';
  old_operation constant text := $anchor$'operationDate', case when v_invoice.subscription_id is not null$anchor$;
  new_operation constant text := $anchor$'operationDate', case when v_invoice.subscription_id is not null or v_invoice.proposal_payment_plan_item_id is not null$anchor$;
begin
  if position(old_date in definition) = 0 or position(old_operation in definition) = 0 then
    raise exception 'La función de emisión fiscal no coincide con la versión esperada';
  end if;
  execute replace(replace(definition, old_date, new_date), old_operation, new_operation);
end;
$migration$;

notify pgrst, 'reload schema';
