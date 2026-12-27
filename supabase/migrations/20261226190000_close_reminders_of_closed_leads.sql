-- Closing a lead (lost, not interested, archived) ends its pending follow-ups:
-- reminders already due and automatic ones. Future manual reminders are kept as
-- deliberate re-contacts, and so is anything scheduled after the closure.
create or replace function public.close_reminders_on_lead_closure()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.tasks
  set status = 'done',
      completed_at = now()
  where lead_id = new.id
    and kind = 'reminder'
    and status = 'todo'
    and completed_at is null
    and deleted_at is null
    and (start_at <= now() or description in ('AUTO_LEAD_FIRST_TOUCH', 'CALL_AUTO_FOLLOW_UP'));
  return new;
end;
$$;

revoke all on function public.close_reminders_on_lead_closure() from public, anon, authenticated;

drop trigger if exists close_reminders_on_lead_closure on public.leads;
create trigger close_reminders_on_lead_closure
after update of status on public.leads
for each row
when (
  new.status in ('lost', 'not_interested', 'archived')
  and old.status not in ('lost', 'not_interested', 'archived')
)
execute function public.close_reminders_on_lead_closure();

-- Backfill. Without lost_at (older archived leads) every due reminder is stale.
update public.tasks t
set status = 'done',
    completed_at = now()
from public.leads l
where l.id = t.lead_id
  and l.status in ('lost', 'not_interested', 'archived')
  and (l.lost_at is null or t.created_at <= l.lost_at)
  and t.kind = 'reminder'
  and t.status = 'todo'
  and t.completed_at is null
  and t.deleted_at is null
  and (t.start_at <= now() or t.description in ('AUTO_LEAD_FIRST_TOUCH', 'CALL_AUTO_FOLLOW_UP'));
