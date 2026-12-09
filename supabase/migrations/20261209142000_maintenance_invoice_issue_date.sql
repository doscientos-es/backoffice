-- A maintenance draft is not yet a fiscal invoice. Keep its service period
-- and explicit operation date separate from its date of expedition.
alter table public.invoices alter column issue_date drop not null;
alter table public.invoices add constraint invoices_issue_date_required_outside_maintenance_draft
  check (issue_date is not null or (status = 'draft' and subscription_id is not null));

create function public.clear_maintenance_draft_issue_date()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'draft' and new.subscription_id is not null then
    new.issue_date := null;
  end if;
  return new;
end;
$$;

create trigger trg_clear_maintenance_draft_issue_date
  before insert or update of issue_date on public.invoices
  for each row execute function public.clear_maintenance_draft_issue_date();

-- Only drafts with no assigned number and no historical fiscal record.
update public.invoices i set issue_date = null
 where i.status = 'draft' and i.subscription_id is not null
   and i.number is null and i.issued_at is null and i.issue_date is not null
   and not exists (select 1 from public.verifactu_ledger l where l.invoice_id = i.id);

-- Patch the installed fiscal issuer, preserving its authorization, ACLs,
-- validation and durable outbox. Fail the migration if its anchors drift.
do $migration$
declare
  definition text := pg_get_functiondef('public.issue_invoice_with_verifactu_outbox_base(uuid,jsonb)'::regprocedure);
  old_clock constant text := 'v_generated_at timestamptz := clock_timestamp();';
  old_format constant text := $anchor$v_generated_at_local := to_char(v_generated_at, 'YYYY-MM-DD"T"HH24:MI:SSTZH:TZM');$anchor$;
  old_update constant text := $anchor$update public.invoices set status = 'issued', issued_at = v_generated_at,$anchor$;
  old_operation constant text := $anchor$'operationDate', v_invoice.issue_date,$anchor$;
begin
  if position(old_clock in definition) = 0 or position(old_format in definition) = 0
     or position(old_update in definition) = 0 or position(old_operation in definition) = 0 then
    raise exception 'La función de emisión fiscal no coincide con la versión esperada';
  end if;
  definition := replace(definition, old_clock, 'v_generated_at timestamptz;');
  definition := replace(definition, old_format, $replacement$
  v_generated_at := clock_timestamp();
  if v_invoice.subscription_id is not null then
    v_invoice.issue_date := (v_generated_at at time zone 'Europe/Madrid')::date;
  end if;
  v_generated_at_local := to_char(v_generated_at, 'YYYY-MM-DD"T"HH24:MI:SSTZH:TZM');$replacement$);
  definition := replace(definition, old_update,
    $replacement$update public.invoices set status = 'issued', issued_at = v_generated_at,
    issue_date = v_invoice.issue_date,$replacement$);
  definition := replace(definition, old_operation,
    $replacement$'operationDate', case when v_invoice.subscription_id is not null
      then coalesce(v_invoice.operation_date, v_invoice.issue_date) else v_invoice.issue_date end,$replacement$);
  execute definition;
end;
$migration$;

notify pgrst, 'reload schema';
