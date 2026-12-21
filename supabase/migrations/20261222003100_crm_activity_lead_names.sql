-- CRM interactions stay in the CRM; this read model never creates billable logs.
create or replace view public.crm_activity_time with (security_invoker = true) as
with parsed as (
  select i.id as interaction_id, i.lead_id, i.client_id, i.project_id,
    i.performed_by as member_id, i.type::text as activity_type,
    coalesce(nullif(btrim(l.company), ''), l.name) as lead_name, l.status::text as lead_status,
    l.source as lead_source,
    case when i.type = 'call' and pg_input_is_valid(i.payload->>'call_date','date')
      then (i.payload->>'call_date')::date
      when i.type = 'meeting' and pg_input_is_valid(i.payload->'meet_artifacts'->>'actual_start','timestamp with time zone')
      then ((i.payload->'meet_artifacts'->>'actual_start')::timestamptz at time zone 'Europe/Madrid')::date
      when i.type = 'meeting' and pg_input_is_valid(i.payload->>'start','timestamp with time zone')
      then ((i.payload->>'start')::timestamptz at time zone 'Europe/Madrid')::date
      else (i.created_at at time zone 'Europe/Madrid')::date end as work_date,
    case when i.type = 'call' and jsonb_typeof(i.payload->'duration_minutes') = 'number'
      then (i.payload->>'duration_minutes')::numeric
      when i.type = 'meeting' and jsonb_typeof(i.payload->'meet_artifacts'->'duration_minutes') = 'number'
      then (i.payload->'meet_artifacts'->>'duration_minutes')::numeric end as raw_minutes,
    case when i.type = 'meeting' and pg_input_is_valid(i.payload->>'start','timestamp with time zone')
      then (i.payload->>'start')::timestamptz > now() else false end as future_meeting,
    case when i.type = 'meeting' then nullif(i.payload->'meet_artifacts'->>'conference_record','') end as conference_id,
    exists(select 1 from public.work_logs w where w.source_interaction_id = i.id and w.deleted_at is null) as already_logged
  from public.lead_interactions i
  left join public.leads l on l.id = i.lead_id and l.deleted_at is null
  where i.type in ('call','meeting') and i.performed_by is not null
), deduplicated as (
  select *, row_number() over (
    partition by member_id, coalesce(conference_id, interaction_id::text)
    order by already_logged desc, (raw_minutes > 0) desc nulls last, interaction_id
  ) as occurrence
  from parsed
)
select interaction_id, lead_id, client_id, project_id, member_id, activity_type,
  lead_name, lead_status, lead_source, work_date,
  case when raw_minutes > 0 and not future_meeting then raw_minutes end as duration_minutes,
  already_logged
from deduplicated
where occurrence = 1 and not future_meeting;

revoke all on public.crm_activity_time from public, anon, authenticated;
grant select on public.crm_activity_time to anon, authenticated;


notify pgrst, 'reload schema';
