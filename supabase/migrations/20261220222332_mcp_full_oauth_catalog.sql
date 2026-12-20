-- The full catalog includes administrative actions and private business data.
-- Evaluate the current member on every call, independently of OAuth scopes.
create function public.can_use_mcp_full_catalog()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(auth.jwt()->>'aal' = 'aal2', false) and exists (
    select 1
    from public.team_members member
    where member.id = auth.uid()
      and member.deleted_at is null
      and member.onboarded_at is not null
      and member.role in ('owner', 'admin')
  )
$$;

revoke all on function public.can_use_mcp_full_catalog() from public, anon, authenticated;
grant execute on function public.can_use_mcp_full_catalog() to authenticated;

-- Keep the existing implementation of each RPC, including its latest
-- validation and concurrency checks. Expand only these entry points to AAL2
-- administrators. The legacy token predicate and token-based RLS stay intact.
do $$
declare
  rpc regprocedure;
  definition text;
  legacy_guard constant text := 'public.has_valid_mcp_access_token()';
  admin_guard constant text := '(public.has_valid_mcp_access_token() or public.can_use_mcp_full_catalog())';
begin
  foreach rpc in array array[
    'public.mcp_create_lead(jsonb,uuid)'::regprocedure,
    'public.mcp_update_lead(uuid,jsonb)'::regprocedure,
    'public.mcp_convert_lead_to_client(uuid,jsonb)'::regprocedure,
    'public.mcp_create_proposal(uuid,uuid,jsonb,jsonb,uuid)'::regprocedure,
    'public.mcp_update_proposal(uuid,bigint,jsonb,jsonb)'::regprocedure,
    'public.mcp_create_project(uuid,uuid,jsonb,uuid)'::regprocedure,
    'public.mcp_update_project(uuid,bigint,uuid,boolean,jsonb)'::regprocedure,
    'public.mcp_create_project_task(uuid,text,text,text,date,boolean,uuid,uuid,numeric,boolean,uuid)'::regprocedure,
    'public.mcp_create_project_task_with_client_content(uuid,text,text,text,text,text,date,boolean,uuid,uuid,numeric,boolean,uuid)'::regprocedure,
    'public.mcp_batch_create_project_tasks(uuid,jsonb)'::regprocedure,
    'public.mcp_update_project_task(uuid,bigint,text,boolean,text,text,boolean,date,boolean,boolean,uuid,boolean,uuid,boolean,numeric,boolean)'::regprocedure,
    'public.mcp_set_task_status(uuid,bigint,text)'::regprocedure,
    'public.mcp_log_work_hours(uuid,uuid,uuid,date,numeric,text)'::regprocedure,
    'public.mcp_log_team_work_hours(uuid,uuid,date,jsonb,text)'::regprocedure,
    'public.mcp_get_work_hours(uuid,uuid,uuid,text,date,date)'::regprocedure,
    'public.mcp_upsert_company_goal(text,numeric)'::regprocedure,
    'public.mcp_delete_company_goal(text)'::regprocedure
  ] loop
    definition := pg_get_functiondef(rpc);
    if length(definition) - length(replace(definition, legacy_guard, '')) <> length(legacy_guard) then
      raise exception 'Unexpected MCP access guard in %', rpc;
    end if;
    execute replace(definition, legacy_guard, admin_guard);
  end loop;
end
$$;

-- The base table deliberately withholds price columns from authenticated users.
-- Reuse the guarded price view and keep proposal RLS when combining the fields
-- used by the catalog. Direct table grants for existing roles stay intact.
create view public.mcp_oauth_proposals with (security_invoker = true) as
select
  p.id, p.lead_id, p.client_id, p.project_id, p.number, p.title, p.status, p.currency,
  p.valid_until, p.notes, p.context_markdown, p.problems, p.solutions, p.terms,
  p.scope_modules, p.timeline, p.development_approach, p.deliverables, p.acceptance_criteria,
  p.payment_schedule, p.payment_plan, p.change_management_terms, p.maintenance_selected_plan_id,
  p.version, p.updated_at, p.created_at, p.sent_at, p.viewed_at, p.responded_at, p.deleted_at,
  prices.subtotal, prices.tax_amount, prices.total, prices.maintenance_options, prices.payment_terms,
  prices.discount_type, prices.discount_value, prices.discount_reason,
  public.proposal_is_archived(p.id) as mcp_proposal_is_archived
from public.proposals p
join public.proposal_prices prices on prices.proposal_id = p.id
where public.can_use_mcp_full_catalog() and p.deleted_at is null;

revoke all on public.mcp_oauth_proposals from public, anon, authenticated;
grant select on public.mcp_oauth_proposals to authenticated;

notify pgrst, 'reload schema';
