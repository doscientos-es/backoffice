import type { SupabaseClient } from '@supabase/supabase-js'

import type { MemberRole } from '@/lib/auth'
import { can } from '@/lib/permissions'

import { daysSince, fitTime, madridDay, rankActions, shiftDay, type NextAction } from './next-action-rules'

const LIMIT = 300
const OPEN_TASKS = ['todo', 'in_progress', 'in_review']
const OPEN_LEADS = ['new', 'qualifying', 'contacted', 'in_conversation', 'quoted']

type Member = { id: string; name: string; role: MemberRole }
type Task = {
  id: string; title: string; status: string; priority: string; kind: string | null
  assignee_id: string | null; project_id: string | null; lead_id: string | null
  due_date: string | null; start_at: string | null; updated_at: string | null
  started_at: string | null; estimated_hours: number | null; blocked_reason: string | null
  blocker_owner_id: string | null; blocker_review_on: string | null; action_type: string | null
}
type Lead = {
  id: string; name: string; company: string | null; status: string; assigned_to: string | null
  created_at: string; updated_at: string; first_contacted_at: string | null
}
type OwnerRef = { assigned_to: string | null }
type Ref<T> = T | T[] | null
type Proposal = {
  id: string; title: string; status: string; sent_at: string | null; valid_until: string | null
  lead_id: string | null; leads: Ref<OwnerRef>
  clients: Ref<{ leads: Ref<OwnerRef> }>
}
type Invoice = {
  id: string; full_number: string | null; client_name: string | null; status: string
  due_date: string | null; total: number; currency: string; project_id: string | null
}
type Project = { id: string; name: string; status: string; ends_at: string | null }
type Result = { data: unknown; error: unknown }

function one<T>(value: Ref<T> | undefined): T | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null
}

type BriefInput = {
  member: Member
  actor: Member
  includeBusiness: boolean
  date?: string
  availableMinutes?: number
  limit?: number
  delegateTo?: string
  now?: Date
}
type Source = 'tasks' | 'leads' | 'proposals' | 'invoices' | 'projects' | 'members'

/** One live, read-only queue for the dashboard and MCP, always using the caller's RLS session. */
export async function getNextActions(db: SupabaseClient, input: BriefInput) {
  const now = input.now ?? new Date()
  const day = input.date ?? madridDay(now)
  const tomorrow = shiftDay(day, 1)
  const member = input.member
  const manage = input.includeBusiness && can(input.actor.role, 'team.manage')
  if (member.id !== input.actor.id && !manage) throw new Error('Forbidden member scope')
  const sources: Partial<Record<Source, 'ok' | 'truncated' | 'unavailable' | 'not_permitted'>> = {}
  function rows<T>(source: Source, result: Result | null): T[] {
    if (!result) { sources[source] = 'not_permitted'; return [] }
    if (result.error || !Array.isArray(result.data)) { sources[source] = 'unavailable'; return [] }
    sources[source] = result.data.length > LIMIT ? 'truncated' : 'ok'
    return result.data.slice(0, LIMIT) as T[]
  }

  let taskQuery = db.from('tasks').select('id,title,status,priority,kind,assignee_id,project_id,lead_id,due_date,start_at,updated_at,started_at,estimated_hours,blocked_reason,blocker_owner_id,blocker_review_on,action_type')
    .is('deleted_at', null).is('completed_at', null).in('status', OPEN_TASKS)
    .order('due_date', { ascending: true, nullsFirst: false }).order('id').limit(LIMIT + 1)
  if (!manage) taskQuery = taskQuery.or(`assignee_id.eq.${member.id},blocker_owner_id.eq.${member.id}`)
  let leadQuery = db.from('leads').select('id,name,company,status,assigned_to,created_at,updated_at,first_contacted_at')
    .is('deleted_at', null).in('status', OPEN_LEADS).order('updated_at').order('id').limit(LIMIT + 1)
  if (!manage) leadQuery = leadQuery.eq('assigned_to', member.id)
  const [taskResult, leadResult, proposalResult, invoiceResult, projectResult, memberResult] = await Promise.all([
    can(member.role, 'tasks.read') ? taskQuery : null,
    can(member.role, 'leads.read') ? leadQuery : null,
    // Only assigned proposal actions are returned to a personal session; no prices or private content.
    can(member.role, 'leads.read') && can(member.role, 'proposals.read')
      ? db.from('proposal_list').select('id,title,status,sent_at,valid_until,lead_id,leads(assigned_to),clients(leads(assigned_to))')
        .is('deleted_at', null).eq('is_archived', false).in('status', ['sent', 'viewed']).is('responded_at', null)
        .order('sent_at').order('id').limit(LIMIT + 1) : null,
    input.includeBusiness && can(input.actor.role, 'finance.read') && can(member.role, 'finance.read')
      ? db.from('invoices').select('id,full_number,client_name,status,due_date,total,currency,project_id')
        .is('deleted_at', null).in('status', ['draft', 'issued', 'overdue'])
        .order('due_date', { ascending: true, nullsFirst: false }).order('id').limit(LIMIT + 1) : null,
    manage && can(member.role, 'projects.read')
      ? db.from('projects').select('id,name,status,ends_at').is('deleted_at', null)
        .in('status', ['planning', 'active']).order('ends_at', { nullsFirst: false }).order('id').limit(LIMIT + 1) : null,
    manage ? db.from('team_members').select('id,name,role').is('deleted_at', null)
      .not('onboarded_at', 'is', null).order('id').limit(LIMIT + 1) : null,
  ])
  const tasks = rows<Task>('tasks', taskResult)
  const leads = rows<Lead>('leads', leadResult)
  const proposals = rows<Proposal>('proposals', proposalResult)
  const invoices = rows<Invoice>('invoices', invoiceResult)
  const projects = rows<Project>('projects', projectResult)
  const members = rows<Member>('members', memberResult)
  const mine: NextAction[] = []
  const shared: NextAction[] = []
  const team: NextAction[] = []
  const tomorrowCommitments: NextAction[] = []
  const unfinished: NextAction[] = []
  const reminderLeads = new Set(tasks.filter(t => t.kind === 'reminder' && t.lead_id && t.assignee_id === member.id).map(t => t.lead_id))
  const place = (action: NextAction) => {
    if (action.ownerId === member.id) mine.push(action)
    else if (!action.ownerId && manage) shared.push(action)
    else if (manage && action.ownerId) team.push(action)
  }

  for (const task of tasks) {
    const date = task.kind === 'reminder' && task.start_at ? madridDay(new Date(task.start_at)) : task.due_date
    const stale = daysSince(day, task.updated_at)
    const openLoop = ['in_progress', 'in_review'].includes(task.status)
    const unblocking = Boolean(task.blocked_reason) && task.blocker_owner_id === member.id
    const blocked = Boolean(task.blocked_reason) && !unblocking
    const overdue = Boolean(date && date < day)
    const today = date === day
    const score = Math.min(100, (overdue ? 82 : today ? 74 : task.priority === 'urgent' ? 77 : task.priority === 'high' ? 60 : openLoop ? 55 : 35)
      + (openLoop && stale !== null && stale >= 3 ? 10 : 0) + (unblocking ? 10 : 0))
    const reason = unblocking ? 'Otra tarea necesita que resuelvas un bloqueo.'
      : blocked ? 'Tarea bloqueada; comprobar dependencia antes de continuar.'
      : overdue ? 'Fecha de compromiso vencida.'
      : today ? 'Compromiso para hoy.'
      : openLoop && stale !== null && stale >= 3 ? `Trabajo abierto sin actualización desde hace ${stale} días.`
      : task.status === 'in_review' ? 'Pendiente de revisión.'
      : openLoop ? 'Trabajo iniciado y no cerrado.' : 'Tarea abierta.'
    const action: NextAction = {
      id: task.id, kind: 'task', title: task.title, reason,
      nextStep: unblocking ? 'Resolver o actualizar el bloqueo' : blocked ? 'Revisar dependencia'
        : task.kind === 'reminder' ? 'Revisar recordatorio y cumplir seguimiento'
        : task.status === 'in_review' ? 'Validar y cerrar si procede' : 'Continuar tarea',
      score, date, href: '/tasks/' + task.id,
      ownerId: unblocking ? member.id : task.assignee_id, projectId: task.project_id,
      leadId: task.lead_id, updatedAt: task.updated_at,
      estimatedMinutes: !blocked && !unblocking && task.status === 'todo' && Number(task.estimated_hours) > 0
        ? Math.ceil(Number(task.estimated_hours) * 60) : null, blocked,
    }
    if (task.assignee_id === member.id || unblocking) {
      if (date === tomorrow) tomorrowCommitments.push(action)
      if (openLoop || blocked) unfinished.push(action)
    }
    if (!date || date <= shiftDay(day, 7) || openLoop || unblocking || task.priority === 'urgent') place(action)
  }
  for (const lead of leads) {
    // An existing reminder is the next explicit action, not another duplicate lead alert.
    if (reminderLeads.has(lead.id)) continue
    const stale = daysSince(day, lead.updated_at)
    const hoursOpen = Math.floor((now.getTime() - Date.parse(lead.created_at)) / 3_600_000)
    const firstContact = !lead.first_contacted_at && (lead.status === 'new' || lead.status === 'qualifying')
    if (!firstContact && (stale === null || stale < 3)) continue
    place({
      id: lead.id, kind: 'lead', title: lead.company || lead.name,
      ownerId: lead.assigned_to, date: madridDay(new Date(lead.updated_at)),
      reason: firstContact ? 'Lead sin primer contacto registrado.' : `Lead abierto sin actualización en ${stale} días; verificar último contacto.`,
      nextStep: firstContact ? 'Contactar y acordar siguiente paso' : 'Revisar historial y preparar seguimiento',
      score: firstContact ? (hoursOpen >= 4 ? 85 : 72) : Math.min(80, 58 + (stale ?? 0)),
      href: '/leads/' + lead.id, estimatedMinutes: null, blocked: false,
    })
  }
  for (const proposal of proposals) {
    const stale = daysSince(day, proposal.sent_at)
    const expired = Boolean(proposal.valid_until && proposal.valid_until <= tomorrow)
    if (!expired && (stale === null || stale < 3)) continue
    place({
      id: proposal.id, kind: 'proposal', title: proposal.title,
      ownerId: one(proposal.leads)?.assigned_to ?? one(one(proposal.clients)?.leads)?.assigned_to ?? null,
      date: proposal.valid_until, reason: expired ? 'Validez de la propuesta vencida o próxima a vencer.' : 'Propuesta enviada sin respuesta registrada.',
      nextStep: 'Verificar último contacto y acordar seguimiento', score: expired ? 86 : Math.min(80, 62 + (stale ?? 0)),
      href: '/proposals/' + proposal.id, estimatedMinutes: null, blocked: false,
    })
  }
  for (const invoice of invoices) {
    const draft = invoice.status === 'draft'
    if (invoice.due_date && invoice.due_date > day) continue
    if (!draft && !invoice.due_date) continue
    shared.push({
      id: invoice.id, kind: 'invoice', title: [invoice.full_number || 'Borrador', invoice.client_name].filter(Boolean).join(' · '),
      ownerId: null, date: invoice.due_date, score: draft ? 68 : 88,
      reason: draft ? (invoice.due_date ? 'Borrador con fecha de pago alcanzada; validar si corresponde emitir.'
        : 'Borrador sin fecha; no consta si el hito está cumplido.') : 'Factura con vencimiento alcanzado; verificar el saldo real.',
      nextStep: draft ? 'Revisar hito, datos y borrador antes de emitir' : 'Comprobar cobro y preparar seguimiento',
      href: '/invoices/' + invoice.id, projectId: invoice.project_id, estimatedMinutes: null, blocked: false,
      amount: Number(invoice.total), currency: invoice.currency,
    })
  }
  for (const project of projects) {
    const open = tasks.filter(t => t.project_id === project.id && t.kind === 'task')
    const late = project.ends_at && project.ends_at < day
    const overdue = open.filter(t => t.due_date && t.due_date < day).length
    const blockers = open.filter(t => t.blocked_reason).length
    const noNext = sources.tasks === 'ok' && open.length === 0 && project.status === 'active'
    if (!late && !overdue && !blockers && !noNext) continue
    shared.push({
      id: project.id, kind: 'project', title: project.name, ownerId: null, date: project.ends_at,
      score: late || blockers ? 76 : overdue ? 70 : 56,
      reason: [late && 'Fecha de cierre superada', overdue && `${overdue} tareas vencidas visibles`, blockers && `${blockers} tareas bloqueadas visibles`, noNext && 'Sin tareas abiertas visibles'].filter(Boolean).join(' · '),
      nextStep: 'Revisar pendientes, responsables y previsión de entrega', href: '/projects/' + project.id,
      estimatedMinutes: null, blocked: false,
    })
  }
  const limit = input.limit ?? 8
  const personal = rankActions(mine)
  const company = rankActions(shared)
  const teamActions = rankActions(team)
  const delegation = manage && sources.tasks === 'ok' && sources.members === 'ok'
    ? tasks.filter(t => t.assignee_id === member.id && t.project_id && t.kind === 'task' &&
        t.status === 'todo' && !t.blocked_reason && t.priority !== 'urgent')
      .map(t => ({
        taskId: t.id, title: t.title, href: '/tasks/' + t.id, estimatedHours: t.estimated_hours,
        candidates: members.filter(m => m.id !== member.id && can(m.role, 'tasks.write') &&
            (!input.delegateTo || m.name.toLowerCase().includes(input.delegateTo.toLowerCase())) &&
            tasks.some(other => other.project_id === t.project_id && other.assignee_id === m.id))
          .map(m => ({ id: m.id, name: m.name, openTasks: tasks.filter(other => other.assignee_id === m.id).length }))
          .sort((a, b) => a.openTasks - b.openTasks).slice(0, 3),
      })).filter(t => t.candidates.length > 0).slice(0, limit) : []

  return {
    member, date: day, tomorrow, sources, recordBaseUrl: 'https://app.doscientos.es',
    focus: personal.slice(0, limit), morePersonal: personal.length > limit, moreShared: company.length > limit,
    inProgress: rankActions(unfinished).slice(0, limit),
    tomorrowCommitments: rankActions(tomorrowCommitments).slice(0, limit),
    commercial: personal.filter(a => a.kind === 'lead' || a.kind === 'proposal' || a.leadId).slice(0, limit),
    companyCommercial: rankActions([...personal, ...company, ...teamActions].filter(a => a.kind === 'lead' || a.kind === 'proposal' || a.leadId)).slice(0, limit),
    billingReview: company.filter(a => a.kind === 'invoice').slice(0, limit),
    projectRisks: company.filter(a => a.kind === 'project').slice(0, limit),
    shared: company.slice(0, limit), team: teamActions.slice(0, limit), delegation,
    ...(input.availableMinutes !== undefined && { timePlan: fitTime(personal.filter(a => a.kind === 'task'), input.availableMinutes) }),
    notes: [
      'Solo datos visibles del backoffice; no confirma compromisos externos de Gmail, Calendar, Jira o GitHub.',
      'Fecha de actualización no equivale a último contacto ni trabajo realizado.',
      'Las estimaciones son totales de tarea, no tiempo restante ni disponibilidad real; valida antes de delegar.',
      'Borradores y facturas son candidatos para revisión, nunca autorización de emisión ni saldo confirmado. El importe es el total del documento.',
      'Si una fuente es unavailable o truncated, el resultado es parcial y no deben inferirse ausencias.',
    ],
  }
}
