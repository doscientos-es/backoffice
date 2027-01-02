-- Issue ordinary invoices during the statutory transition without touching
-- the VERI*FACTU ledger, outbox, or invoices already issued.
alter table public.invoices add column issued_without_verifactu boolean not null default false;

create or replace function public.guard_internal_invoice_draft() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' or new.issued_without_verifactu then
      raise exception 'Crea primero un borrador de factura';
    end if;
  else
    if (new.issued_without_verifactu is distinct from old.issued_without_verifactu
        or (old.status = 'draft' and new.status <> 'draft')) and not (
      current_user = 'service_role'
      and current_setting('app.manual_invoice_issuance', true) is not distinct from old.id::text
      and old.status = 'draft'
      and new.status in ('issued', 'paid')
      and new.verifactu_status = 'excluded'
      and new.issued_without_verifactu
    ) then
      raise exception 'Usa la acción Emitir para asignar el número de factura';
    end if;
    if new.status = 'draft' and old.status <> 'draft' then
      raise exception 'Una factura emitida no puede volver a borrador';
    end if;
    if new.status in ('cancelled', 'rectified') and new.status is distinct from old.status then
      raise exception 'La gestoría debe tramitar las anulaciones y rectificaciones';
    end if;
    if old.issued_without_verifactu and (
      new.operation_date is distinct from old.operation_date
      or new.invoice_type is distinct from old.invoice_type
      or new.issued_at is distinct from old.issued_at
      or new.verifactu_status is distinct from old.verifactu_status
      or new.deleted_at is distinct from old.deleted_at
    ) then
      raise exception 'Los datos fiscales de una factura emitida son inmutables';
    end if;
  end if;
  if new.status = 'draft' and (new.number is not null or new.issued_at is not null) then
    raise exception 'Un borrador no puede tener numeración ni fecha de emisión fiscal';
  end if;
  return new;
end;
$$;

drop trigger zz_guard_internal_invoice_draft on public.invoices;
create trigger zz_guard_internal_invoice_draft
before insert or update of status, number, issued_at, issued_without_verifactu,
  operation_date, invoice_type, verifactu_status, deleted_at on public.invoices
for each row execute function public.guard_internal_invoice_draft();

create function public.guard_manually_issued_invoice_items() returns trigger
language plpgsql set search_path = '' as $$
declare
  old_invoice_id uuid;
  new_invoice_id uuid;
begin
  if tg_op <> 'INSERT' then old_invoice_id := old.invoice_id; end if;
  if tg_op <> 'DELETE' then new_invoice_id := new.invoice_id; end if;
  -- Serialize changes to draft lines against issuance of their parent invoice.
  if exists (
    select 1 from (
      select issued_without_verifactu from public.invoices
      where id in (old_invoice_id, new_invoice_id) order by id for update
    ) as locked_invoices where issued_without_verifactu
  ) then
    raise exception 'Las líneas de una factura emitida son inmutables';
  end if;
  return coalesce(new, old);
end;
$$;
revoke all on function public.guard_manually_issued_invoice_items() from public, anon, authenticated;
create trigger zz_guard_manually_issued_invoice_items
before insert or update or delete on public.invoice_items
for each row execute function public.guard_manually_issued_invoice_items();

create function public.issue_invoice_without_verifactu(p_invoice_id uuid)
returns void
language plpgsql set search_path = '' as $$
declare
  invoice public.invoices%rowtype;
  client public.clients%rowtype;
  next_number integer;
  issued_at_local timestamptz;
  issue_day date;
  paid_amount numeric;
  last_payment_at timestamptz;
  is_paid boolean;
begin
  select * into invoice from public.invoices
   where id = p_invoice_id and deleted_at is null for update;
  if not found then raise exception 'Factura no encontrada'; end if;
  if invoice.status in ('issued', 'paid', 'overdue') and invoice.issued_without_verifactu
    and invoice.number is not null and invoice.issued_at is not null then
    return;
  end if;
  if invoice.status <> 'draft' or invoice.invoice_type not in ('F1', 'F2')
    or invoice.is_rectification then
    raise exception 'Solo se pueden emitir facturas ordinarias en borrador';
  end if;

  select * into client from public.clients where id = invoice.client_id and deleted_at is null;
  if not found or (invoice.invoice_type = 'F1' and (
    coalesce(btrim(client.name), '') = '' or coalesce(btrim(client.nif), '') = ''
    or coalesce(btrim(client.billing_address_street), '') = ''
  )) then
    raise exception 'Completa el nombre, NIF y domicilio fiscal del cliente';
  end if;
  if not exists (
    select 1 from public.settings where id = 1
      and nullif(btrim(company_name), '') is not null
      and nullif(btrim(company_nif), '') is not null
      and nullif(btrim(company_address), '') is not null
  ) then
    raise exception 'Completa los datos fiscales de la empresa';
  end if;
  if not exists (select 1 from public.invoice_items where invoice_id = invoice.id) then
    raise exception 'Añade al menos una línea a la factura';
  end if;

  perform pg_advisory_xact_lock(hashtext('invoice-series:' || invoice.series)::bigint);
  issued_at_local := clock_timestamp();
  issue_day := (issued_at_local at time zone 'Europe/Madrid')::date;
  if issue_day >= date '2028-10-06' then
    raise exception 'Ha finalizado el plazo transitorio de adaptación de la facturación';
  end if;
  select coalesce(max(number), 0) + 1 into next_number
    from public.invoices where series = invoice.series;
  select coalesce(sum(amount), 0), max(confirmed_at) into paid_amount, last_payment_at
    from public.invoice_payments where invoice_id = invoice.id and status = 'confirmed';
  is_paid := paid_amount > 0 and paid_amount >= invoice.total;

  perform set_config('app.manual_invoice_issuance', invoice.id::text, true);
  update public.invoices set
    number = next_number, issued_at = issued_at_local, issue_date = issue_day,
    status = case when is_paid then 'paid'::public.invoice_status else 'issued'::public.invoice_status end,
    client_name = client.name, client_nif = client.nif,
    client_address_street = client.billing_address_street,
    client_address_zip = client.billing_address_zip,
    client_address_city = client.billing_address_city,
    client_address_province = client.billing_address_province,
    client_address_country = client.billing_address_country,
    updated_at = issued_at_local,
    paid_at = case when is_paid then coalesce(invoice.paid_at, last_payment_at, issued_at_local) end,
    verifactu_status = 'excluded', issued_without_verifactu = true
    where id = invoice.id;
  perform set_config('app.manual_invoice_issuance', '', true);
end;
$$;

revoke all on function public.issue_invoice_without_verifactu(uuid) from public, anon, authenticated;
grant execute on function public.issue_invoice_without_verifactu(uuid) to service_role;

notify pgrst, 'reload schema';
