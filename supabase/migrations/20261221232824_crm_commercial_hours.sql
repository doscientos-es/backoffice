-- CRM interactions stay in the CRM; this read model never creates billable logs.
create or replace view public.crm_activity_time with (security_invoker = true) as
with parsed as (
  select i.id as interaction_id, i.lead_id, i.client_id, i.project_id,
    i.performed_by as member_id, i.type::text as activity_type,
    coalesce(l.company, l.name) as lead_name, l.status::text as lead_status,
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

-- Preserve the existing MCP authorization contract. A lead filter can now
-- return its commercial activity even if there is no project, or several.
create or replace function public.mcp_get_work_hours(
  p_project_id uuid, p_lead_id uuid, p_member_id uuid, p_member_name text, p_from date, p_to date
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_member_id uuid := p_member_id;
  v_result jsonb;
begin
  if not (public.has_valid_mcp_access_token() or public.can_use_mcp_full_catalog()) then
    raise exception 'Invalid MCP access token' using errcode = '42501';
  end if;
  if v_member_id is null and p_member_name is not null then
    select id into v_member_id from public.team_members
    where deleted_at is null and lower(name) = lower(btrim(p_member_name)) limit 1;
    if v_member_id is null then
      return jsonb_build_object('status','member_not_found','memberName',p_member_name);
    end if;
  end if;
  with crm as (
    select c.*, m.name as member_name, coalesce(m.internal_hourly_cost,s.internal_hourly_cost,0) as hourly_cost
    from public.crm_activity_time c
    join public.team_members m on m.id=c.member_id
    cross join public.settings s
    where s.id=1
      and (p_project_id is null or c.project_id=p_project_id)
      and (p_lead_id is null or c.lead_id=p_lead_id)
      and (v_member_id is null or c.member_id=v_member_id)
      and (p_from is null or c.work_date>=p_from) and (p_to is null or c.work_date<=p_to)
  ), recorded as (
    select w.id, w.member_id, m.name as member_name, w.project_id, p.name as project_name,
      p.lead_id, w.work_date, w.hours, coalesce(m.internal_hourly_cost,s.internal_hourly_cost,0) as hourly_cost,
      w.note, 'project'::text as source, w.source_interaction_id as interaction_id
    from public.work_logs w
    join public.team_members m on m.id=w.member_id
    join public.projects p on p.id=w.project_id
    cross join public.settings s
    where s.id=1 and w.deleted_at is null
      and (p_project_id is null or w.project_id=p_project_id)
      and (p_lead_id is null or p.lead_id=p_lead_id)
      and (v_member_id is null or w.member_id=v_member_id)
      and (p_from is null or w.work_date>=p_from) and (p_to is null or w.work_date<=p_to)
  ), entries as (
    select * from recorded
    union all
    select c.interaction_id, c.member_id, c.member_name, c.project_id, p.name, c.lead_id,
      c.work_date, c.duration_minutes/60, c.hourly_cost,
      case when c.activity_type='call' then 'Llamada CRM' else 'Reunión CRM' end,
      c.activity_type, c.interaction_id
    from crm c left join public.projects p on p.id=c.project_id
    where c.duration_minutes is not null and not c.already_logged
  ), members as (
    select member_id, member_name, sum(hours) as hours, hourly_cost,
      sum(hours*hourly_cost) as labor_cost,
      coalesce(sum(hours) filter(where source='project'),0) as project_hours,
      coalesce(sum(hours) filter(where source<>'project'),0) as additional_commercial_hours
    from entries group by member_id,member_name,hourly_cost
  ), commercial_by_lead as (
    select lead_id, lead_name, lead_status, lead_source,
      count(*) filter(where activity_type='call') as calls,
      count(*) filter(where activity_type='meeting') as meetings,
      count(*) filter(where duration_minutes is null) as missing_duration,
      coalesce(sum(duration_minutes),0)/60 as hours,
      coalesce(sum(duration_minutes) filter(where not already_logged),0)/60 as additional_hours
    from crm group by lead_id,lead_name,lead_status,lead_source
  )
  select jsonb_build_object(
    'status','ok','projectId',p_project_id,'leadId',p_lead_id,
    'totalHours',round(coalesce((select sum(hours) from entries),0),2),
    'projectHours',round(coalesce((select sum(hours) from recorded),0),2),
    'commercialHours',round(coalesce((select sum(duration_minutes)/60 from crm),0),2),
    'additionalCommercialHours',round(coalesce((select sum(duration_minutes)/60 from crm where not already_logged),0),2),
    'commercialMissingDuration', (select count(*) from crm where duration_minutes is null),
    'laborCost',round(coalesce((select sum(hours*hourly_cost) from entries),0),2),
    'byMember',coalesce((select jsonb_agg(jsonb_build_object('memberId',member_id,'memberName',member_name,
      'hours',round(hours,2),'hourlyCost',hourly_cost,'laborCost',round(labor_cost,2),
      'projectHours',round(project_hours,2),'additionalCommercialHours',round(additional_commercial_hours,2)) order by member_name) from members),'[]'::jsonb),
    'commercialByLead',coalesce((select jsonb_agg(jsonb_build_object('leadId',lead_id,'leadName',lead_name,
      'status',lead_status,'source',lead_source,'calls',calls,'meetings',meetings,'missingDuration',missing_duration,
      'hours',round(hours,2),'additionalHours',round(additional_hours,2)) order by hours desc) from commercial_by_lead),'[]'::jsonb),
    'entries',coalesce((select jsonb_agg(jsonb_build_object('memberId',member_id,'memberName',member_name,
      'hours',round(hours,4),'hourlyCost',hourly_cost,'workDate',work_date,'note',note,
      'source',source,'projectId',project_id,'projectName',project_name,'leadId',lead_id,'interactionId',interaction_id)
      order by work_date desc,id) from entries),'[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

revoke all on function public.mcp_get_work_hours(uuid,uuid,uuid,text,date,date) from public, anon, authenticated;
grant execute on function public.mcp_get_work_hours(uuid,uuid,uuid,text,date,date) to anon, authenticated;
notify pgrst, 'reload schema';
