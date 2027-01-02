import { scopedLogger } from '@/lib/logger'
import { notDeleted } from '@/lib/supabase/filters'
import { createServerClient } from '@/lib/supabase/server'

import { loadProjectLeadOptions } from './lead-options'
import {
  OPEN_PROJECT_STATUSES,
  PROJECT_LIST_PAGE_SIZE,
  PROJECT_RELATED_LIMIT,
  PROJECT_TASKS_LIMIT,
  type ProjectListParams,
  type ProjectListResult,
} from './types'

const log = scopedLogger('projects.queries')

function escapeIlike(value: string): string {
  return value.replace(/[%_\\]/g, (m) => `\\${m}`)
}

export async function listProjects(params: ProjectListParams): Promise<ProjectListResult> {
  const supabase = await createServerClient()
  const page = Math.max(1, params.page ?? 1)
  const from = (page - 1) * PROJECT_LIST_PAGE_SIZE
  const to = from + PROJECT_LIST_PAGE_SIZE - 1
  let query = notDeleted(
    supabase
      .from('projects')
      .select(
        'id, name, status, description, updated_at, client_id, github_sync_mode, github_repo, leads(name), clients(name)',
        { count: 'exact' },
      ),
  )

  if (params.q && params.q.length > 0) query = query.ilike('name', `%${escapeIlike(params.q)}%`)
  if (params.status === 'open') query = query.in('status', OPEN_PROJECT_STATUSES)
  else if (params.status) query = query.eq('status', params.status)
  if (params.leadId) query = query.eq('lead_id', params.leadId)

  const sortCol = params.sort ?? 'created_at'
  const ascending = params.sort ? params.dir !== 'desc' : false
  const { data, error, count } = await query
    .order(sortCol, { ascending, nullsFirst: false })
    .order('id')
    .range(from, to)

  if (error) log.error({ err: error.message }, 'list_projects_failed')

  return {
    data: (data ?? []).map((p) => ({
      id: p.id as string,
      name: p.name as string,
      status: (p.status as string | null) ?? null,
      description: (p.description as string | null) ?? null,
      updated_at: (p.updated_at as string | null) ?? null,
      client_id: (p.client_id as string | null) ?? null,
      github_sync_mode: (p.github_sync_mode as string | null) ?? null,
      github_repo: (p.github_repo as string | null) ?? null,
      client_name: projectRecipientName(p),
    })),
    count: count ?? 0,
  }
}

function projectRecipientName(row: unknown) {
  const { leads, clients } = row as {
    leads: { name: string } | null
    clients: { name: string } | null
  }
  return leads?.name ?? clients?.name ?? null
}

export async function listAccessibleProjects(
  params: Pick<ProjectListParams, 'q' | 'sort' | 'dir' | 'status'> & { page: number },
) {
  const supabase = await createServerClient()
  const from = (params.page - 1) * PROJECT_LIST_PAGE_SIZE
  let query = notDeleted(
    supabase
      .from('projects')
      .select(
        'id, name, status, description, updated_at, github_sync_mode, github_repo, leads(name), clients(name)',
        {
          count: 'exact',
        },
      ),
  )
  if (params.q) query = query.ilike('name', `%${escapeIlike(params.q)}%`)
  if (params.status === 'open') query = query.in('status', OPEN_PROJECT_STATUSES)
  else if (params.status) query = query.eq('status', params.status)
  const { data, count, error } = await query
    .order(params.sort ?? 'name', { ascending: params.dir !== 'desc', nullsFirst: false })
    .order('id')
    .range(from, from + PROJECT_LIST_PAGE_SIZE - 1)
  if (error) log.error({ err: error.message }, 'list_accessible_projects_failed')
  return {
    data: (data ?? []).map((project) => ({
      id: project.id as string,
      name: project.name as string,
      status: (project.status as string | null) ?? null,
      description: (project.description as string | null) ?? null,
      updated_at: (project.updated_at as string | null) ?? null,
      github_sync_mode: (project.github_sync_mode as string | null) ?? null,
      github_repo: (project.github_repo as string | null) ?? null,
      client_name: projectRecipientName(project),
    })),
    count: count ?? 0,
  }
}

/**
 * Read model for the project workspace. It intentionally owns every query used
 * by the detail screen so pages remain composition-only server components.
 */
export async function getProjectWorkspace(
  id: string,
  options: { includeLeadOptions: boolean; tasksView: 'board' | 'list' },
) {
  const supabase = await createServerClient()
  const { data: project, error } = await supabase
    .from('projects')
    .select('*, leads(id, name, email, phone), clients(id, name, email, phone)')
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle()

  if (error) log.error({ projectId: id, err: error.message }, 'get_project_workspace_failed')
  if (!project) return null

  type Contact = { id: string; name: string; email: string | null; phone: string | null }
  const { clients: client, leads: lead } = project as unknown as {
    clients: Contact | null
    leads: Contact | null
  }
  const leadId = project.lead_id as string

  const [
    { data: tasks },
    { data: projectTeam },
    { data: proposals },
    { data: invoices },
    { data: members },
    { data: attachments },
    { data: workLogsData },
    { data: invoiceTotals },
    { data: expenseTotals },
    { data: settings },
    { data: checklistData },
    { data: unlinkedProposals },
    leadOptions,
    { data: reminders },
    { data: clientRequests },
    { data: webProjects },
  ] = await Promise.all([
    options.tasksView === 'board'
      ? supabase
          .from('tasks')
          .select(
            'id, title, status, priority, due_date, kanban_order, blocked_reason, team_members:assignee_id(id, name)',
          )
          .eq('project_id', id)
          .is('deleted_at', null)
          .order('kanban_order', { ascending: true })
      : supabase
          .from('tasks')
          .select('id, title, status, blocked_reason')
          .eq('project_id', id)
          .is('deleted_at', null)
          .order('created_at', { ascending: false })
          .limit(PROJECT_TASKS_LIMIT),
    supabase.from('project_team_members').select('member_id').eq('project_id', id),
    supabase
      .from('proposals')
      .select('id, number, title, status')
      .eq('project_id', id)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(PROJECT_RELATED_LIMIT),
    supabase
      .from('invoices')
      .select('id, full_number, status, total, issue_date')
      .eq('project_id', id)
      .is('deleted_at', null)
      .order('issue_date', { ascending: false })
      .limit(PROJECT_RELATED_LIMIT),
    supabase.from('team_members').select('id, name, role').is('deleted_at', null).order('name'),
    supabase
      .from('attachments')
      .select('id, name, mime_type, size_bytes, created_at, source, drive_file_id, web_view_link')
      .eq('project_id', id)
      .is('deleted_at', null)
      .order('created_at', { ascending: false }),
    supabase
      .from('work_logs')
      .select(
        'id, work_date, start_time, end_time, hours, note, team_members:member_id(id, name, avatar_url, github_handle)',
      )
      .eq('project_id', id)
      .is('deleted_at', null)
      .order('work_date', { ascending: false }),
    supabase.from('invoices').select('total, status').eq('project_id', id).is('deleted_at', null),
    supabase
      .from('expenses')
      .select('total')
      .eq('project_id', id)
      .is('deleted_at', null)
      .neq('status', 'cancelled'),
    supabase.from('settings').select('internal_hourly_cost').eq('id', 1).maybeSingle(),
    supabase
      .from('project_checklist_items')
      .select('id, label, is_done, position')
      .eq('project_id', id)
      .is('deleted_at', null)
      .order('position'),
    supabase
      .from('proposals')
      .select('id, number, title')
      .eq('lead_id', leadId)
      .is('project_id', null)
      .is('deleted_at', null)
      .order('created_at', { ascending: false }),
    options.includeLeadOptions ? loadProjectLeadOptions(supabase) : [],
    supabase
      .from('tasks')
      .select('id, title, start_at')
      .eq('kind', 'reminder')
      .eq('project_id', id)
      .is('completed_at', null)
      .is('deleted_at', null)
      .order('start_at', { ascending: true })
      .limit(PROJECT_RELATED_LIMIT),
    supabase
      .from('project_requests')
      .select('id, category, subject, body, status, requester_name, requester_email, created_at')
      .eq('project_id', id)
      .order('created_at', { ascending: false })
      .limit(25),
    supabase
      .from('web_projects')
      .select('id, name, url, is_client_visible')
      .eq('project_id', id)
      .is('deleted_at', null)
      .order('name'),
  ])

  const proposalPriceMap = new Map<string, number>()
  const proposalIds = (proposals ?? []).map((proposal) => proposal.id as string)
  if (proposalIds.length > 0) {
    const { data: proposalPrices } = await supabase
      .from('proposal_prices')
      .select('proposal_id, total')
      .in('proposal_id', proposalIds)
    for (const price of proposalPrices ?? []) {
      proposalPriceMap.set(price.proposal_id as string, Number(price.total) || 0)
    }
  }

  return {
    project,
    client,
    lead,
    leadId,
    leadOptions,
    tasks: tasks ?? [],
    projectTeamMemberIds: (projectTeam ?? []).map((row) => row.member_id as string),
    proposals: (proposals ?? []).map((proposal) => ({
      ...proposal,
      total: proposalPriceMap.get(proposal.id as string) ?? null,
    })),
    invoices: invoices ?? [],
    members: members ?? [],
    attachments: attachments ?? [],
    workLogsData: workLogsData ?? [],
    invoiceTotals: invoiceTotals ?? [],
    expenseTotals: expenseTotals ?? [],
    settings,
    checklistData: checklistData ?? [],
    unlinkedProposals: unlinkedProposals ?? [],
    reminders: reminders ?? [],
    clientRequests: clientRequests ?? [],
    webProjects: webProjects ?? [],
  }
}
