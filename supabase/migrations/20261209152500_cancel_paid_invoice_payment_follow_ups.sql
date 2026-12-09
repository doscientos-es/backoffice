-- Disable queued payment reminders atomically with the paid transition.
-- Retain sent and in-flight reminders as delivery history.
create function public.cancel_paid_invoice_payment_follow_up()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.invoice_automations
     set status = 'cancelled',
         cancelled_at = pg_catalog.now(),
         updated_at = pg_catalog.now()
   where invoice_id = new.id
     and kind = 'payment_follow_up'
     and status in ('pending', 'failed');
  return new;
end;
$$;

revoke all on function public.cancel_paid_invoice_payment_follow_up() from public, anon, authenticated;

create trigger invoices_cancel_paid_payment_follow_up
  after update of status on public.invoices
  for each row
  when (new.status = 'paid' and old.status is distinct from new.status)
  execute function public.cancel_paid_invoice_payment_follow_up();

update public.invoice_automations a
   set status = 'cancelled',
       cancelled_at = now(),
       updated_at = now()
  from public.invoices i
 where i.id = a.invoice_id
   and i.status = 'paid'
   and a.kind = 'payment_follow_up'
   and a.status in ('pending', 'failed');


-- Both schedule paths lock the invoice before writing the queue. Payment
-- updates take the same lock first, so a stale request cannot re-open a paid
-- reminder. This is invoker-scoped: existing Finance RLS still applies.
create function public.program_invoice_payment_follow_up(
  p_invoice_id uuid,
  p_run_at timestamptz,
  p_new_reminder jsonb default null
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  invoice_status public.invoice_status;
begin
  select i.status into invoice_status
    from public.invoices i
   where i.id = p_invoice_id and i.deleted_at is null
   for share;

  if invoice_status is null or invoice_status not in ('issued', 'overdue') then
    return false;
  end if;

  if p_new_reminder is not null then
    insert into public.invoice_automations (
      invoice_id, kind, status, run_at, recipient, subject, message, created_by
    ) values (
      p_invoice_id, 'payment_follow_up', 'pending', p_run_at,
      p_new_reminder->>'recipient', p_new_reminder->>'subject', p_new_reminder->>'message',
      (p_new_reminder->>'created_by')::uuid
    )
    on conflict (invoice_id, kind) do nothing;
    return true;
  end if;

  if p_run_at <= now() then
    raise exception 'La fecha debe estar en el futuro' using errcode = '22023';
  end if;

  update public.invoice_automations
     set status = 'pending',
         run_at = p_run_at,
         cancelled_at = null,
         last_error = null,
         updated_at = now()
   where invoice_id = p_invoice_id
     and kind = 'payment_follow_up'
     and status in ('pending', 'failed', 'cancelled');
  return found;
end;
$$;

revoke all on function public.program_invoice_payment_follow_up(uuid, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.program_invoice_payment_follow_up(uuid, timestamptz, jsonb) to authenticated, service_role;

