-- An additional pack is linked to its subscription without taking a billing period.
create function public.generate_extra_subscription_invoice(
  p_subscription_id uuid,
  p_actor_id uuid
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_subscription public.subscriptions%rowtype;
  v_client public.clients%rowtype;
  v_today date := (now() at time zone 'Europe/Madrid')::date;
  v_invoice_id uuid;
  v_series text;
  v_subtotal numeric(12,2);
  v_tax_amount numeric(12,2);
begin
  -- Serialize retries for the same subscription, including concurrent clicks.
  select * into v_subscription
  from public.subscriptions
  where id = p_subscription_id and deleted_at is null
  for update;

  if not found or v_subscription.status <> 'active'
     or v_today < v_subscription.start_date or v_today > v_subscription.end_date then
    raise exception 'La suscripción debe estar activa y vigente para crear una factura adicional';
  end if;

  select id into v_invoice_id
  from public.invoices
  where subscription_id = p_subscription_id and subscription_period_start is null
    and status = 'draft' and deleted_at is null
  order by created_at desc
  limit 1;

  if found then
    return v_invoice_id;
  end if;

  select * into v_client from public.clients
  where id = v_subscription.client_id and deleted_at is null;
  if not found then
    raise exception 'El cliente necesita una ficha de facturación activa';
  end if;

  select nullif(trim(invoice_series), '') into v_series from public.settings where id = 1;
  v_subtotal := round(v_subscription.amount, 2);
  v_tax_amount := round(v_subtotal * v_subscription.vat_rate / 100, 2);

  insert into public.invoices (
    client_id, project_id, subscription_id, series, status, currency,
    subtotal, tax_amount, total, client_nif, client_name,
    client_address_street, client_address_zip, client_address_city,
    client_address_province, client_address_country, created_by
  ) values (
    v_client.id, v_subscription.project_id, v_subscription.id, coalesce(v_series, 'A'),
    'draft', v_subscription.currency, v_subtotal, v_tax_amount, v_subtotal + v_tax_amount,
    v_client.nif, v_client.name, v_client.billing_address_street, v_client.billing_address_zip,
    v_client.billing_address_city, v_client.billing_address_province,
    v_client.billing_address_country, p_actor_id
  ) returning id into v_invoice_id;

  insert into public.invoice_items (
    invoice_id, position, description, quantity, unit_price, vat_rate
  ) values (
    v_invoice_id, 0, v_subscription.name || ' · Pack adicional', 1,
    v_subtotal, v_subscription.vat_rate
  );

  return v_invoice_id;
end;
$$;

revoke all on function public.generate_extra_subscription_invoice(uuid, uuid) from public, anon, authenticated;
grant execute on function public.generate_extra_subscription_invoice(uuid, uuid) to service_role;

notify pgrst, 'reload schema';
