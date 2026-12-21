-- Save one debrief and its internal follow-up atomically. The receipt contains no notes.
create table public.mcp_debrief_receipts (
  request_id uuid primary key,
  fingerprint text not null,
  result jsonb not null
);
alter table public.mcp_debrief_receipts enable row level security;
revoke all on public.mcp_debrief_receipts from public, anon, authenticated;

create function public.mcp_record_meeting_debrief(
  p_request_id uuid, p_lead_id uuid, p_kind text, p_date date,
  p_title text, p_summary text, p_notes text, p_actions jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  fingerprint_input text := md5(jsonb_build_array(actor,p_lead_id,p_kind,p_date,p_title,p_summary,p_notes,p_actions)::text);
  receipt public.mcp_debrief_receipts%rowtype;
  entry jsonb;
  interaction_id uuid;
  action_id uuid;
  assignee uuid;
  action_ids uuid[] := '{}';
begin
  if not coalesce(public.can_use_mcp_full_catalog(), false) then
    raise exception 'Full MCP access required' using errcode = '42501';
  end if;
  if p_request_id is null or p_date is null or p_kind is null or p_kind not in ('call','meeting')
    or coalesce(length(trim(p_title)),0) not between 1 and 200
    or coalesce(length(trim(p_summary)),0) not between 1 and 8000 or length(p_notes)>4000
    or jsonb_typeof(p_actions) is distinct from 'array' or jsonb_array_length(p_actions)>50 then
    raise exception 'Invalid debrief';
  end if;
  insert into public.mcp_debrief_receipts values (p_request_id,fingerprint_input,'{}')
    on conflict do nothing;
  if not found then
    select * into strict receipt from public.mcp_debrief_receipts where request_id=p_request_id;
    if receipt.fingerprint <> fingerprint_input then raise exception 'Request key already used with different content'; end if;
    return receipt.result;
  end if;

  perform 1 from public.leads where id=p_lead_id and deleted_at is null for update;
  if not found then raise exception 'Lead not found'; end if;
  insert into public.lead_interactions(lead_id,type,subject,body,performed_by,payload)
    values (p_lead_id,p_kind::public.interaction_type,p_title,p_summary,actor,
      jsonb_build_object('call_date',p_date,'meeting_date',p_date,'source','mcp_debrief'))
    returning id into interaction_id;
  if nullif(trim(p_notes),'') is not null then
    update public.leads set notes=concat_ws(E'\n\n',nullif(notes,''),p_date::text || ' · ' || trim(p_notes))
      where id=p_lead_id;
  end if;
  for entry in select value from jsonb_array_elements(p_actions) loop
    if coalesce(length(trim(entry->>'title')),0) not between 1 and 200
      or length(entry->>'description')>4000 or entry->>'kind' is null or entry->>'kind' not in ('task','event') then
      raise exception 'Invalid follow-up action';
    end if;
    if entry->>'kind'='event' and (entry->>'start' is null or entry->>'end' is null
      or (entry->>'end')::timestamptz <= (entry->>'start')::timestamptz) then
      raise exception 'Calendar blocks need a start and a later end';
    end if;
    assignee := (entry->>'assigneeId')::uuid;
    if assignee is not null and not exists(select 1 from public.team_members where id=assignee and deleted_at is null) then
      raise exception 'Unknown team member';
    end if;
    insert into public.tasks(lead_id,kind,title,description,due_date,start_at,end_at,created_by,assignee_id,
      is_client_visible,is_billable,created_via)
      values (p_lead_id,entry->>'kind',entry->>'title',entry->>'description',(entry->>'dueDate')::date,
        (entry->>'start')::timestamptz,(entry->>'end')::timestamptz,actor,assignee,false,false,'mcp')
      returning id into action_id;
    if entry->>'kind'='event' then
      insert into public.task_members(task_id,member_id) values(action_id,coalesce(assignee,actor)) on conflict do nothing;
    end if;
    action_ids := array_append(action_ids,action_id);
  end loop;
  update public.mcp_debrief_receipts set result=jsonb_build_object('leadId',p_lead_id,'interactionId',interaction_id,
    'actionIds',action_ids,'path','/leads/' || p_lead_id || '/history/' || interaction_id)
    where request_id=p_request_id returning result into receipt.result;
  return receipt.result;
end $$;
revoke all on function public.mcp_record_meeting_debrief(uuid,uuid,text,date,text,text,text,jsonb) from public, anon;
grant execute on function public.mcp_record_meeting_debrief(uuid,uuid,text,date,text,text,text,jsonb) to authenticated;
notify pgrst, 'reload schema';
