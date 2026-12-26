import type { SupabaseClient } from '@supabase/supabase-js'

import type { MemberRole } from '@/lib/auth'
import { ACTIVE_LEAD_STATUSES, STAGE_ROT_DAYS } from '@/lib/leads/pipeline'
import { can } from '@/lib/permissions'
import {
  effectivePaymentPlan,
  parsePaymentPlan,
  splitItemsForPaymentPlan,
} from '@/lib/proposals/scope'
import type { LeadStatus } from '@/lib/status'
import { mergeTaskMemberIds } from '@/lib/tasks/assignments'

import {
  daysSince,
  fitTime,
  madridDay,
  rankActions,
  shiftDay,
  type NextAction,
} from './next-action-rules'
import {
  agendaOnDay,
  latestContactByLead,
  linkedContactSignals,
  madridTime,
  mergeAgenda,
  suggestedFreeSlots,
  validBusinessDay,
  weekStart,
  type AgendaEvent,
  type ContactSignal,
  type SourceState,
} from './next-action-signals'

const LIMIT = 300
const OPEN_TASKS = ['todo', 'in_progress', 'in_review']
const OPEN_LEADS = [...ACTIVE_LEAD_STATUSES]

type Member = { id: string; name: string; role: MemberRole; email?: string | null }
type Task = {
  id: string
  title: string
  status: string
  priority: string
  kind: string | null
  assignee_id: string | null
  project_id: string | null
  lead_id: string | null
  due_date: string | null
  start_at: string | null
  updated_at: string | null
  end_at: string | null
  all_day: boolean | null
  task_members?: { member_id: string }[] | null
  started_at: string | null
  estimated_hours: number | null
  blocked_reason: string | null
  blocker_owner_id: string | null
  blocker_review_on: string | null
  action_type: string | null
}
type Lead = {
  id: string
  name: string
  company: string | null
  status: string
  assigned_to: string | null
  created_at: string
  updated_at: string
  first_contacted_at: string | null
  email: string | null
}
type OwnerRef = { assigned_to: string | null }
type Ref<T> = T | T[] | null
type Proposal = {
  id: string
  title: string
  status: string
  sent_at: string | null
  valid_until: string | null
  total?: number | null
  lead_id: string | null
  leads: Ref<OwnerRef>
  clients: Ref<{ leads: Ref<OwnerRef> }>
}
type Invoice = {
  id: string
  full_number: string | null
  client_name: string | null
  status: string
  due_date: string | null
  subscription_period_start?: string | null
  total: number
  currency: string
  project_id: string | null
}
type Project = { id: string; name: string; status: string; ends_at: string | null }
type Result = { data: unknown; error: unknown }
type AcceptedProposal = {
  id: string
  title: string
  client_id: string
  project_id: string | null
  responded_at: string | null
  delivered_at: string | null
  payment_plan: unknown
  payment_schedule: unknown
}
type Subscription = {
  id: string
  name: string
  next_invoice_date: string
  end_date: string | null
  currency: string
  project_id: string | null
}
type BillingLink = {
  proposal_id?: string | null
  proposal_payment_plan_item_id?: string | null
  subscription_id?: string | null
  subscription_period_start?: string | null
}
type OneTimeItem = {
  proposal_id: string
  quantity: number
  unit_price: number
  vat_rate: number
}
type HistoryRow = Parameters<typeof linkedContactSignals>[0][number]

function taskOwners(task: Task) {
  return mergeTaskMemberIds(
    task.assignee_id,
    (task.task_members ?? []).map((row) => row.member_id),
  )
}

function taskDate(task: Task) {
  return (task.kind === 'reminder' || task.kind === 'event') && task.start_at
    ? validBusinessDay(task.start_at)
    : task.due_date
}

/** Batch only known visible IDs; a cap or failed batch is never treated as proof of absence. */
async function relatedRows<T>(
  ids: string[],
  query: (chunk: string[]) => PromiseLike<Result>,
): Promise<{ items: T[]; state: SourceState }> {
  if (!ids.length) return { state: 'ok', items: [] }
  const chunks: string[][] = []
  for (let i = 0; i < ids.length; i += 50) chunks.push(ids.slice(i, i + 50))
  const results = await Promise.allSettled(chunks.map((chunk) => query(chunk)))
  const items: T[] = []
  let errors = 0
  let truncated = false
  for (const result of results) {
    if (result.status === 'rejected' || result.value.error || !Array.isArray(result.value.data)) {
      errors++
      continue
    }
    if (result.value.data.length > LIMIT) truncated = true
    items.push(...(result.value.data.slice(0, LIMIT) as T[]))
  }
  return {
    items,
    state: errors === results.length ? 'unavailable' : errors || truncated ? 'truncated' : 'ok',
  }
}

function one<T>(value: Ref<T> | undefined): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null)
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
  /** Confirmed auth email, provided only by the authenticated server entrypoint. */
  authEmail?: string | null
}
type Source =
  | 'tasks'
  | 'events'
  | 'leads'
  | 'customerLeads'
  | 'proposals'
  | 'invoices'
  | 'projects'
  | 'members'
  | 'leadHistory'
  | 'gmail'
  | 'calendar'
  | 'acceptedProposals'
  | 'subscriptions'
  | 'billingLinks'

/** One live, read-only queue for the dashboard and MCP, always using the caller's RLS session. */
export async function getNextActions(db: SupabaseClient, input: BriefInput) {
  const now = input.now ?? new Date()
  const day = input.date ?? madridDay(now)
  const tomorrow = shiftDay(day, 1)
  const member = input.member
  const manage = input.includeBusiness && can(input.actor.role, 'team.manage')
  if (member.id !== input.actor.id && !manage) throw new Error('Forbidden member scope')
  const sources: Partial<Record<Source, SourceState>> = {}
  function rows<T>(source: Source, result: Result | null): T[] {
    if (!result) {
      sources[source] = 'not_permitted'
      return []
    }
    if (result.error || !Array.isArray(result.data)) {
      sources[source] = 'unavailable'
      return []
    }
    sources[source] = result.data.length > LIMIT ? 'truncated' : 'ok'
    return result.data.slice(0, LIMIT) as T[]
  }

  const taskFields =
    'id,title,status,priority,kind,assignee_id,project_id,lead_id,due_date,start_at,end_at,all_day,updated_at,started_at,estimated_hours,blocked_reason,blocker_owner_id,blocker_review_on,action_type,task_members(member_id),assigned:task_members()'
  let taskQuery = db
    .from('tasks')
    .select(taskFields)
    .neq('kind', 'event')
    .is('deleted_at', null)
    .is('completed_at', null)
    .in('status', OPEN_TASKS)
    .order('due_date', { ascending: true, nullsFirst: false })
    .order('id')
    .limit(LIMIT + 1)
  if (!manage)
    taskQuery = taskQuery
      .eq('assigned.member_id', member.id)
      .or(`assignee_id.eq.${member.id},blocker_owner_id.eq.${member.id},assigned.not.is.null`)
  let eventQuery = db
    .from('tasks')
    .select(taskFields)
    .eq('kind', 'event')
    .is('deleted_at', null)
    .or(
      `end_at.gte.${madridTime(day, 0).toISOString()},start_at.gte.${madridTime(day, 0).toISOString()}`,
    )
    .lt('start_at', madridTime(shiftDay(day, 2), 0).toISOString())
    .order('start_at')
    .order('id')
    .limit(LIMIT + 1)
  if (!manage)
    eventQuery = eventQuery
      .eq('assigned.member_id', member.id)
      .or(`assignee_id.eq.${member.id},assigned.not.is.null`)
  let leadQuery = db
    .from('leads')
    .select('id,name,company,status,assigned_to,created_at,updated_at,first_contacted_at,email')
    .is('deleted_at', null)
    .in('status', OPEN_LEADS)
    .order('updated_at')
    .order('id')
    .limit(LIMIT + 1)
  if (!manage) leadQuery = leadQuery.eq('assigned_to', member.id)
  let customerQuery = db
    .from('leads')
    .select('id,name,company,status,assigned_to,created_at,updated_at,first_contacted_at,email')
    .is('deleted_at', null)
    .eq('status', 'won')
    .order('updated_at', { ascending: false })
    .order('id')
    .limit(LIMIT + 1)
  if (!manage) customerQuery = customerQuery.eq('assigned_to', member.id)
  const finance =
    input.includeBusiness &&
    can(input.actor.role, 'finance.read') &&
    can(member.role, 'finance.read')
  const [
    taskResult,
    leadResult,
    proposalResult,
    invoiceResult,
    projectResult,
    memberResult,
    customerResult,
    acceptedResult,
    subscriptionResult,
    eventResult,
  ] = await Promise.all([
    can(member.role, 'tasks.read') ? taskQuery : null,
    can(member.role, 'leads.read') ? leadQuery : null,
    // Only assigned proposal actions are returned to a personal session; no prices or private content.
    can(member.role, 'leads.read') && can(member.role, 'proposals.read')
      ? db
          .from('proposal_list')
          .select(
            'id,title,status,sent_at,valid_until,lead_id,leads(assigned_to),clients(leads(assigned_to))' +
              (finance ? ',total' : ''),
          )
          .is('deleted_at', null)
          .eq('is_archived', false)
          .in('status', ['sent', 'viewed'])
          .is('responded_at', null)
          .order('sent_at')
          .order('id')
          .limit(LIMIT + 1)
      : null,
    finance
      ? db
          .from('invoices')
          .select(
            'id,full_number,client_name,status,due_date,total,currency,project_id,subscription_period_start',
          )
          .is('deleted_at', null)
          .in('status', ['draft', 'issued', 'overdue'])
          .order('due_date', { ascending: true, nullsFirst: false })
          .order('id')
          .limit(LIMIT + 1)
      : null,
    manage && can(member.role, 'projects.read')
      ? db
          .from('projects')
          .select('id,name,status,ends_at')
          .is('deleted_at', null)
          .in('status', ['planning', 'active'])
          .order('ends_at', { nullsFirst: false })
          .order('id')
          .limit(LIMIT + 1)
      : null,
    manage
      ? db
          .from('team_members')
          .select('id,name,role')
          .is('deleted_at', null)
          .not('onboarded_at', 'is', null)
          .order('id')
          .limit(LIMIT + 1)
      : null,
    can(member.role, 'leads.read') ? customerQuery : null,
    finance && can(member.role, 'proposals.read')
      ? db
          .from('proposals')
          .select(
            'id,title,client_id,project_id,responded_at,delivered_at,payment_plan,payment_schedule',
          )
          .eq('status', 'accepted')
          .is('deleted_at', null)
          .not('client_id', 'is', null)
          .order('responded_at', { ascending: false })
          .order('id')
          .limit(LIMIT + 1)
      : null,
    finance
      ? db
          .from('subscriptions')
          .select('id,name,next_invoice_date,end_date,currency,project_id')
          .eq('status', 'active')
          .is('deleted_at', null)
          .or(`next_invoice_date.lte.${shiftDay(day, 7)},end_date.lte.${shiftDay(day, 30)}`)
          .order('next_invoice_date')
          .order('id')
          .limit(LIMIT + 1)
      : null,
    can(member.role, 'tasks.read') ? eventQuery : null,
  ])
  const tasks = [
    ...rows<Task>('tasks', taskResult).filter((t) => t.kind !== 'event'),
    ...rows<Task>('events', eventResult).filter((t) => t.kind === 'event'),
  ]
  const leads = rows<Lead>('leads', leadResult)
  const proposals = rows<Proposal>('proposals', proposalResult)
  const invoices = rows<Invoice>('invoices', invoiceResult)
  const projects = rows<Project>('projects', projectResult)
  const members = rows<Member>('members', memberResult)
  const customers = rows<Lead>('customerLeads', customerResult)
  const accepted = rows<AcceptedProposal>('acceptedProposals', acceptedResult)
  const subscriptions = rows<Subscription>('subscriptions', subscriptionResult)
  const contactLeads = [
    ...new Map([...leads, ...customers].map((lead) => [lead.id, lead])).values(),
  ]
  const [history, workspace, proposalLinks, paidMilestones, oneTimeItems, subscriptionLinks] =
    await Promise.all([
      can(member.role, 'leads.read')
        ? relatedRows<HistoryRow>(
            contactLeads.map((lead) => lead.id),
            (ids) =>
              db
                .from('lead_interactions')
                .select(
                  'lead_id,type,created_at,source:payload->>source,campaign_id:payload->>campaign_id,sequence_step_id:payload->>sequence_step_id,marketing_send_id:payload->>marketing_send_id',
                )
                .in('lead_id', ids)
                .in('type', ['email_sent', 'email_received'])
                .order('created_at', { ascending: false })
                .order('id')
                .limit(LIMIT + 1),
          )
        : Promise.resolve({ state: 'not_permitted' as const, items: [] as HistoryRow[] }),
      input.authEmail && member.id === input.actor.id
        ? import('./next-action-workspace')
            .then(({ readWorkspaceSignals }) =>
              readWorkspaceSignals({
                authEmail: input.authEmail,
                memberEmail: input.actor.email,
                day,
                own: true,
                allowGmail: can(member.role, 'leads.read'),
                contacts: contactLeads
                  .filter((lead) => lead.assigned_to === member.id)
                  .map((lead) => ({ id: lead.id, email: lead.email })),
              }),
            )
            .catch(() => ({
              gmail: { state: 'unavailable' as const, items: [] as ContactSignal[] },
              calendar: { state: 'unavailable' as const, items: [] as AgendaEvent[] },
            }))
        : Promise.resolve({
            gmail: { state: 'not_permitted' as const, items: [] as ContactSignal[] },
            calendar: { state: 'not_permitted' as const, items: [] as AgendaEvent[] },
          }),
      finance
        ? relatedRows<BillingLink>(
            accepted.map((p) => p.id),
            (ids) =>
              db
                .from('invoices')
                .select('proposal_id,proposal_payment_plan_item_id')
                .in('proposal_id', ids)
                .is('deleted_at', null)
                .order('id')
                .limit(LIMIT + 1),
          )
        : Promise.resolve({ state: 'not_permitted' as const, items: [] as BillingLink[] }),
      finance
        ? relatedRows<BillingLink>(
            accepted.map((p) => p.id),
            (ids) =>
              db
                .from('invoice_payments')
                .select('proposal_id,proposal_payment_plan_item_id')
                .in('proposal_id', ids)
                .eq('status', 'confirmed')
                .not('proposal_payment_plan_item_id', 'is', null)
                .order('id')
                .limit(LIMIT + 1),
          )
        : Promise.resolve({ state: 'not_permitted' as const, items: [] as BillingLink[] }),
      finance && can(input.actor.role, 'proposals.prices') && can(member.role, 'proposals.prices')
        ? relatedRows<OneTimeItem>(
            accepted.map((p) => p.id),
            (ids) =>
              db
                .from('proposal_items')
                .select('proposal_id,quantity,unit_price,vat_rate')
                .in('proposal_id', ids)
                .eq('billing_cycle', 'none')
                .order('id')
                .limit(LIMIT + 1),
          )
        : Promise.resolve({ state: 'not_permitted' as const, items: [] as OneTimeItem[] }),
      finance
        ? relatedRows<BillingLink>(
            subscriptions.map((p) => p.id),
            (ids) =>
              db
                .from('invoices')
                .select('subscription_id,subscription_period_start')
                .in('subscription_id', ids)
                .is('deleted_at', null)
                .order('id')
                .limit(LIMIT + 1),
          )
        : Promise.resolve({ state: 'not_permitted' as const, items: [] as BillingLink[] }),
    ])
  sources.leadHistory = history.state
  sources.gmail = workspace.gmail.state
  sources.calendar = workspace.calendar.state
  sources.billingLinks =
    proposalLinks.state === 'ok' &&
    paidMilestones.state === 'ok' &&
    oneTimeItems.state === 'ok' &&
    subscriptionLinks.state === 'ok'
      ? 'ok'
      : !finance
        ? 'not_permitted'
        : 'truncated'
  const contact = latestContactByLead(
    [...linkedContactSignals(history.items), ...workspace.gmail.items],
    now,
  )
  const agenda: AgendaEvent[] = []
  const waitingForUs: NextAction[] = []
  const waitingForClient: NextAction[] = []
  const companyWaitingForUs: NextAction[] = []
  const companyWaitingForClient: NextAction[] = []
  const mine: NextAction[] = []
  const shared: NextAction[] = []
  const team: NextAction[] = []
  const tomorrowCommitments: NextAction[] = []
  const unfinished: NextAction[] = []
  const reminderLeads = new Set(
    tasks
      .filter(
        (t) => t.kind === 'reminder' && t.lead_id && (manage || taskOwners(t).includes(member.id)),
      )
      .map((t) => t.lead_id),
  )
  const futureContact = new Set(
    tasks
      .filter(
        (t) =>
          t.kind === 'reminder' &&
          t.lead_id &&
          ['call', 'meeting'].includes(t.action_type ?? '') &&
          t.start_at &&
          Date.parse(t.start_at) >= now.getTime(),
      )
      .map((t) => t.lead_id),
  )
  const place = (action: NextAction) => {
    if (action.ownerId === member.id) mine.push(action)
    else if (!action.ownerId && manage) shared.push(action)
    else if (manage && action.ownerId) team.push(action)
  }

  for (const task of tasks) {
    const owners = taskOwners(task)
    const assignedToMe = owners.includes(member.id)
    const date = taskDate(task)
    const timed = task.kind === 'event' || task.kind === 'reminder'
    // Meetings and calendar events are commitments, not stale perpetual tasks.
    if (
      task.kind === 'event' &&
      date &&
      (!task.end_at ? date < day : Date.parse(task.end_at) < now.getTime())
    )
      continue
    if (
      timed &&
      assignedToMe &&
      task.start_at &&
      date &&
      date <= tomorrow &&
      (date >= day || (task.end_at && Date.parse(task.end_at) >= madridTime(day, 0).getTime()))
    ) {
      agenda.push({
        id: task.id,
        title: task.title,
        start: task.all_day ? date : task.start_at,
        end: task.all_day ? shiftDay(validBusinessDay(task.end_at) ?? date, 1) : task.end_at,
        allDay: Boolean(task.all_day),
        busy: task.kind === 'event' || ['call', 'meeting'].includes(task.action_type ?? ''),
        source: 'backoffice',
        href: '/tasks/' + task.id,
      })
    }
    const stale = daysSince(day, task.updated_at)
    const openLoop = ['in_progress', 'in_review'].includes(task.status)
    const unblocking = Boolean(task.blocked_reason) && task.blocker_owner_id === member.id
    const blocked = Boolean(task.blocked_reason) && !unblocking
    const overdue = Boolean(date && date < day && task.kind !== 'event')
    const today = date === day
    const score = Math.min(
      100,
      (overdue
        ? 82
        : today
          ? 74
          : task.priority === 'urgent'
            ? 77
            : task.priority === 'high'
              ? 60
              : openLoop
                ? 55
                : 35) +
        (openLoop && stale !== null && stale >= 3 ? 10 : 0) +
        (unblocking ? 10 : 0),
    )
    const reason = unblocking
      ? 'Otra tarea necesita que resuelvas un bloqueo.'
      : blocked
        ? 'Tarea bloqueada; comprobar dependencia antes de continuar.'
        : overdue
          ? 'Fecha de compromiso vencida.'
          : today
            ? 'Compromiso para hoy.'
            : openLoop && stale !== null && stale >= 3
              ? `Trabajo abierto sin actualización desde hace ${stale} días.`
              : task.status === 'in_review'
                ? 'Pendiente de revisión.'
                : openLoop
                  ? 'Trabajo iniciado y no cerrado.'
                  : 'Tarea abierta.'
    const action: NextAction = {
      id: task.id,
      kind: 'task',
      title: task.title,
      reason,
      nextStep: unblocking
        ? 'Resolver o actualizar el bloqueo'
        : blocked
          ? 'Revisar dependencia'
          : task.kind === 'reminder'
            ? 'Revisar recordatorio y cumplir seguimiento'
            : task.status === 'in_review'
              ? 'Validar y cerrar si procede'
              : 'Continuar tarea',
      score,
      date,
      href: '/tasks/' + task.id,
      ownerId: unblocking || assignedToMe ? member.id : (task.assignee_id ?? owners[0] ?? null),
      projectId: task.project_id,
      leadId: task.lead_id,
      updatedAt: task.updated_at,
      estimatedMinutes:
        !timed &&
        !blocked &&
        !unblocking &&
        task.status === 'todo' &&
        Number(task.estimated_hours) > 0
          ? Math.ceil(Number(task.estimated_hours) * 60)
          : null,
      blocked,
    }
    if (assignedToMe || unblocking) {
      if (date === tomorrow) tomorrowCommitments.push(action)
      if (!timed && (openLoop || blocked)) unfinished.push(action)
    }
    if (
      task.kind !== 'event' &&
      (!date || date <= shiftDay(day, 7) || openLoop || unblocking || task.priority === 'urgent')
    )
      place(action)
  }
  for (const lead of contactLeads) {
    const signal = contact.get(lead.id)
    const stale = daysSince(day, signal?.at ?? lead.updated_at)
    const hoursOpen = Math.floor((now.getTime() - Date.parse(lead.created_at)) / 3_600_000)
    const incoming = signal?.direction === 'incoming'
    const active = lead.status !== 'won'
    if (!active && (!signal || stale === null || stale > 30)) continue
    const firstContact =
      active &&
      !lead.first_contacted_at &&
      !signal &&
      (lead.status === 'new' || lead.status === 'qualifying')
    const waitingOnClient = signal?.direction === 'outgoing'
    const threshold = STAGE_ROT_DAYS[lead.status as LeadStatus] ?? 3
    if (
      !incoming &&
      !waitingOnClient &&
      !firstContact &&
      (!active || stale === null || stale < threshold)
    )
      continue
    const action: NextAction = {
      id: lead.id,
      kind: 'lead',
      title: lead.company || lead.name,
      ownerId: lead.assigned_to,
      date: validBusinessDay(signal?.at ?? lead.updated_at),
      reason: incoming
        ? 'Último correo conocido entrante; posible respuesta nuestra pendiente.'
        : waitingOnClient
          ? 'Último correo conocido saliente; verificar respuesta por otros canales.'
          : firstContact
            ? 'Lead sin primer contacto registrado.'
            : `Lead abierto sin actividad visible reciente (${stale} días); verificar historial.`,
      nextStep: incoming
        ? 'Revisar el hilo y responder si corresponde'
        : waitingOnClient
          ? 'Comprobar respuesta y acordar seguimiento'
          : firstContact
            ? 'Contactar y acordar siguiente paso'
            : 'Revisar historial y preparar seguimiento',
      score: incoming
        ? stale !== null && stale >= 1
          ? 93
          : 81
        : firstContact
          ? hoursOpen >= 4
            ? 85
            : 72
          : Math.min(80, 58 + (stale ?? 0)),
      href: '/leads/' + lead.id,
      estimatedMinutes: null,
      blocked: false,
      leadId: lead.id,
      ...(signal ? { evidence: { source: signal.source, at: signal.at } } : {}),
    }
    if (incoming && lead.assigned_to === member.id) waitingForUs.push(action)
    else if (waitingOnClient && lead.assigned_to === member.id) waitingForClient.push(action)
    if (manage && incoming) companyWaitingForUs.push(action)
    if (manage && waitingOnClient) companyWaitingForClient.push(action)
    // Keep the explicit scheduled action instead of generating duplicate reminders.
    if (reminderLeads.has(lead.id) || futureContact.has(lead.id)) continue
    if (waitingOnClient && (!active || stale === null || stale < threshold)) continue
    place(action)
  }
  for (const proposal of proposals) {
    const stale = daysSince(day, proposal.sent_at)
    const expired = Boolean(proposal.valid_until && proposal.valid_until <= tomorrow)
    if (!expired && (stale === null || stale < 3)) continue
    place({
      id: proposal.id,
      kind: 'proposal',
      title: proposal.title,
      ownerId:
        one(proposal.leads)?.assigned_to ?? one(one(proposal.clients)?.leads)?.assigned_to ?? null,
      date: proposal.valid_until,
      reason: expired
        ? 'Validez de la propuesta vencida o próxima a vencer.'
        : 'Propuesta enviada sin respuesta registrada.',
      nextStep: 'Verificar último contacto y acordar seguimiento',
      score: expired
        ? 86
        : Math.min(84, 62 + (stale ?? 0) + (finance && Number(proposal.total) >= 3000 ? 6 : 0)),
      ...(finance && Number(proposal.total) > 0
        ? {
            amount: Number(proposal.total),
            currency: 'EUR',
            amountBasis: 'proposal_total' as const,
          }
        : {}),
      href: '/proposals/' + proposal.id,
      estimatedMinutes: null,
      blocked: false,
    })
  }
  for (const invoice of invoices) {
    const draft = invoice.status === 'draft'
    if (invoice.due_date && invoice.due_date > day) continue
    if (draft && invoice.subscription_period_start && invoice.subscription_period_start > day)
      continue
    if (!draft && !invoice.due_date) continue
    shared.push({
      id: invoice.id,
      kind: 'invoice',
      title: [invoice.full_number || 'Borrador', invoice.client_name].filter(Boolean).join(' · '),
      ownerId: null,
      date: invoice.due_date,
      score: draft ? 68 : 88,
      reason: draft
        ? invoice.due_date
          ? 'Borrador con fecha de pago alcanzada; validar si corresponde emitir.'
          : 'Borrador sin fecha; no consta si el hito está cumplido.'
        : 'Factura con vencimiento alcanzado; verificar el saldo real.',
      nextStep: draft
        ? 'Revisar hito, datos y borrador antes de emitir'
        : 'Comprobar cobro y preparar seguimiento',
      href: '/invoices/' + invoice.id,
      projectId: invoice.project_id,
      estimatedMinutes: null,
      blocked: false,
      amount: Number(invoice.total),
      currency: invoice.currency,
    })
  }
  // Only suggest proposal billing when linked invoices, payments and one-time items are known.
  if (proposalLinks.state === 'ok' && paidMilestones.state === 'ok' && oneTimeItems.state === 'ok')
    for (const proposal of accepted) {
      const existing = proposalLinks.items.filter((link) => link.proposal_id === proposal.id)
      const paidIds = new Set(
        paidMilestones.items
          .filter((link) => link.proposal_id === proposal.id)
          .map((link) => link.proposal_payment_plan_item_id),
      )
      if (existing.some((link) => !link.proposal_payment_plan_item_id)) continue // legacy invoice; human review
      const billableItems = oneTimeItems.items
        .filter((item) => item.proposal_id === proposal.id)
        .map((item) => ({
          description: null,
          quantity: Number(item.quantity ?? 0),
          unit_price: Number(item.unit_price ?? 0),
          vat_rate: Number(item.vat_rate ?? 0),
        }))
      if (!billableItems.length) continue
      const configured = parsePaymentPlan(proposal.payment_plan)
      const plan = effectivePaymentPlan(proposal.payment_plan, proposal.payment_schedule)
      // The fallback 'full' plan does not prove a custom/per-module commitment is due.
      for (const [index, item] of plan.entries()) {
        if (
          paidIds.has(item.id) ||
          existing.some((link) => link.proposal_payment_plan_item_id === item.id)
        )
          continue
        const explicitDue = item.due_date && item.due_date <= day
        const standardAcceptance =
          ['upfront', 'half_half', '30_40_30'].includes(String(proposal.payment_schedule)) &&
          item.id === 'acceptance' &&
          Boolean(proposal.responded_at)
        const delivered = item.id === 'delivery' && Boolean(proposal.delivered_at)
        if (!explicitDue && !standardAcceptance && !delivered) continue
        if (item.due_date && item.due_date > day) continue
        if (!configured.length && !standardAcceptance && !delivered) continue
        if (!splitItemsForPaymentPlan(billableItems, plan, index).length) continue
        shared.push({
          id: proposal.id + ':' + item.id,
          kind: 'proposal',
          purpose: 'billing',
          title: proposal.title + ' · ' + item.title,
          ownerId: null,
          date:
            item.due_date ??
            validBusinessDay(delivered ? proposal.delivered_at : proposal.responded_at),
          score: 83,
          reason: `Propuesta aceptada; plazo del ${item.percentage}% con señal de vencimiento/entrega y sin factura vinculada ni pago confirmado visible. Validar condiciones.`,
          nextStep: 'Revisar plazo y preparar borrador si procede',
          href: '/proposals/' + proposal.id,
          estimatedMinutes: null,
          blocked: false,
          projectId: proposal.project_id,
        })
      }
    }
  if (subscriptionLinks.state === 'ok')
    for (const subscription of subscriptions) {
      const period = subscription.next_invoice_date
      const linked = subscriptionLinks.items.some(
        (link) =>
          link.subscription_id === subscription.id && link.subscription_period_start === period,
      )
      if (!linked && period <= day && (!subscription.end_date || period <= subscription.end_date)) {
        shared.push({
          id: subscription.id,
          kind: 'subscription',
          purpose: 'billing',
          title: subscription.name,
          ownerId: null,
          date: period,
          score: 82,
          reason:
            'Periodo de mantenimiento alcanzado sin factura vinculada visible; verificar generación.',
          nextStep: 'Revisar suscripción y preparar borrador',
          href: `/subscriptions/${subscription.id}`,
          estimatedMinutes: null,
          blocked: false,
          projectId: subscription.project_id,
        })
      }
      if (subscription.end_date && subscription.end_date <= shiftDay(day, 30)) {
        shared.push({
          id: subscription.id + ':renewal',
          kind: 'subscription',
          purpose: 'commercial',
          title: subscription.name,
          ownerId: null,
          date: subscription.end_date,
          score: subscription.end_date <= day ? 82 : 65,
          reason:
            'Fin previsto de un mantenimiento activo en los próximos 30 días; comprobar renovación.',
          nextStep: 'Confirmar continuidad con el cliente',
          href: `/subscriptions/${subscription.id}`,
          estimatedMinutes: null,
          blocked: false,
          projectId: subscription.project_id,
        })
      }
    }
  for (const project of projects) {
    const open = tasks.filter((t) => t.project_id === project.id && t.kind === 'task')
    const late = project.ends_at && project.ends_at < day
    const overdue = open.filter((t) => t.due_date && t.due_date < day).length
    const blockers = open.filter((t) => t.blocked_reason).length
    const noNext = sources.tasks === 'ok' && open.length === 0 && project.status === 'active'
    const dueSoon = Boolean(
      project.ends_at &&
      project.ends_at >= day &&
      project.ends_at <= shiftDay(day, 7) &&
      open.length,
    )
    const staleReview = open.filter(
      (t) => t.status === 'in_review' && (daysSince(day, t.updated_at) ?? 0) >= 3,
    ).length
    const unassigned = open.filter((t) => taskOwners(t).length === 0).length
    if (!late && !overdue && !blockers && !noNext && !dueSoon && !staleReview && !unassigned)
      continue
    shared.push({
      id: project.id,
      kind: 'project',
      title: project.name,
      ownerId: null,
      date: project.ends_at,
      score: late || blockers ? 83 : dueSoon || overdue ? 75 : staleReview ? 68 : 56,
      reason: [
        late && 'Fecha de cierre superada',
        overdue && `${overdue} tareas vencidas visibles`,
        blockers && `${blockers} tareas bloqueadas visibles`,
        noNext && 'Sin tareas abiertas visibles',
        dueSoon && 'Entrega próxima con trabajo abierto',
        staleReview && `${staleReview} revisiones sin actualización reciente`,
        unassigned && `${unassigned} pendientes sin responsable visible`,
      ]
        .filter(Boolean)
        .join(' · '),
      nextStep: 'Revisar pendientes, responsables y previsión de entrega',
      href: '/projects/' + project.id,
      estimatedMinutes: null,
      blocked: false,
    })
  }
  const limit = input.limit ?? 8
  const personal = rankActions(mine)
  const company = rankActions(shared)
  const teamActions = rankActions(team)
  const delegation =
    manage && sources.tasks === 'ok' && sources.members === 'ok'
      ? tasks
          .filter(
            (t) =>
              taskOwners(t).includes(member.id) &&
              t.project_id &&
              t.kind === 'task' &&
              t.status === 'todo' &&
              !t.blocked_reason &&
              t.priority !== 'urgent',
          )
          .map((t) => ({
            taskId: t.id,
            title: t.title,
            href: '/tasks/' + t.id,
            estimatedHours: t.estimated_hours,
            candidates: members
              .filter(
                (m) =>
                  !taskOwners(t).includes(m.id) &&
                  can(m.role, 'tasks.write') &&
                  (!input.delegateTo ||
                    m.name.toLowerCase().includes(input.delegateTo.toLowerCase())) &&
                  tasks.some(
                    (other) =>
                      other.project_id === t.project_id && taskOwners(other).includes(m.id),
                  ),
              )
              .map((m) => ({
                id: m.id,
                name: m.name,
                openTasks: tasks.filter((other) => taskOwners(other).includes(m.id)).length,
              }))
              .sort((a, b) => a.openTasks - b.openTasks)
              .slice(0, 3),
          }))
          .filter((t) => t.candidates.length > 0)
          .slice(0, limit)
      : []

  const combinedAgenda = mergeAgenda(agenda, workspace.calendar.items)
  const availability = suggestedFreeSlots(combinedAgenda, day, now)
  const reliableAvailability =
    workspace.calendar.state === 'ok' &&
    sources.tasks === 'ok' &&
    sources.events === 'ok' &&
    !availability.incomplete
  const nextSlot = reliableAvailability ? availability.slots[0] : undefined
  const budget = input.availableMinutes ?? (nextSlot ? Math.min(nextSlot.minutes, 120) : undefined)
  return {
    member: { id: member.id, name: member.name, role: member.role },
    date: day,
    tomorrow,
    generatedAt: now.toISOString(),
    sources,
    recordBaseUrl: 'https://app.doscientos.es',
    focus: personal.slice(0, limit),
    morePersonal: personal.length > limit,
    moreShared: company.length > limit,
    inProgress: rankActions(unfinished).slice(0, limit),
    unfinishedThisWeek: rankActions(
      unfinished.filter((action) => {
        const task = tasks.find((t) => t.id === action.id)
        return [task?.started_at, task?.updated_at].some((value) => {
          const date = validBusinessDay(value)
          return date && date >= weekStart(day) && date <= day
        })
      }),
    ).slice(0, limit),
    waitingForUs: rankActions(waitingForUs).slice(0, limit),
    waitingForClient: rankActions(waitingForClient).slice(0, limit),
    companyWaitingForUs: rankActions(companyWaitingForUs).slice(0, limit),
    companyWaitingForClient: rankActions(companyWaitingForClient).slice(0, limit),
    agendaToday: combinedAgenda.filter((event) => agendaOnDay(event, day)).slice(0, limit),
    upcomingAgendaToday: combinedAgenda
      .filter(
        (event) =>
          agendaOnDay(event, day) &&
          (event.allDay || Date.parse(event.end ?? event.start) >= now.getTime()),
      )
      .slice(0, limit),
    agendaTomorrow: combinedAgenda.filter((event) => agendaOnDay(event, tomorrow)).slice(0, limit),
    availability: {
      ...availability,
      slots: reliableAvailability ? availability.slots : [],
      reliable: reliableAvailability,
      scope: 'primary_calendar_and_visible_backoffice_commitments',
    },
    tomorrowCommitments: rankActions(tomorrowCommitments).slice(0, limit),
    commercial: personal
      .filter(
        (a) =>
          a.purpose !== 'billing' &&
          (a.kind === 'lead' || a.kind === 'proposal' || a.leadId || a.purpose === 'commercial'),
      )
      .slice(0, limit),
    companyCommercial: rankActions(
      [...personal, ...company, ...teamActions].filter(
        (a) =>
          a.purpose !== 'billing' &&
          (a.kind === 'lead' || a.kind === 'proposal' || a.leadId || a.purpose === 'commercial'),
      ),
    ).slice(0, limit),
    forgotten: rankActions(
      [...personal, ...company].filter((action) => action.score >= 75 || action.blocked),
    ).slice(0, limit),
    billingReview: company
      .filter((a) => a.kind === 'invoice' || a.purpose === 'billing')
      .slice(0, limit),
    projectRisks: company.filter((a) => a.kind === 'project').slice(0, limit),
    shared: company.slice(0, limit),
    team: teamActions.slice(0, limit),
    delegation,
    ...(budget !== undefined && {
      timePlan: {
        ...fitTime(
          personal.filter((a) => a.kind === 'task'),
          budget,
        ),
        budgetMinutes: budget,
        source: input.availableMinutes !== undefined ? 'provided_by_user' : 'next_calendar_slot',
      },
    }),
    notes: [
      'Gmail usa metadatos de los últimos 14 días de hasta 40 contactos propios no ambiguos y el historial CRM visible, no el contenido de correos ni todos los buzones.',
      'Un correo entrante/saliente es una señal, no prueba de espera ni ausencia de respuesta por otros canales. Las citas de Calendar son solo del calendario principal propio; no se consultan agendas de compañeros.',
      'La disponibilidad usa una ventana orientativa 09:00–18:00 Madrid; no es un horario laboral confirmado ni incluye calendarios secundarios o compromisos no registrados.',
      'Si una fecha de fin de un evento o una fuente está incompleta no se afirman huecos reales.',
      'Fecha de actualización no equivale a último contacto ni trabajo realizado.',
      'Las estimaciones son totales de tarea, no tiempo restante ni disponibilidad real; valida antes de delegar.',
      'Borradores, plazos y suscripciones son candidatos para revisión, nunca autorización de emisión, importes acumulables ni saldo confirmado. El importe de una factura es el total del documento.',
      'Si una fuente es unavailable o truncated, el resultado es parcial y no deben inferirse ausencias.',
    ],
  }
}
