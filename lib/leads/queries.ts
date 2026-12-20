import type { Database } from '@/lib/database.types'
import { type LeadNextAction, statusFilterValues } from '@/lib/leads/pipeline'
import { scopedLogger } from '@/lib/logger'
import type { LeadStatus } from '@/lib/status'
import { notDeleted } from '@/lib/supabase/filters'
import { createServerClient } from '@/lib/supabase/server'

import { suggestedCallDurationMinutes } from './meeting-duration'
import { parseLeadSaleProduct } from './sale-products'
import { buildLeadSearchFilters } from './search'
import {
  LEAD_BOARD_LIMIT,
  LEAD_LIST_PAGE_SIZE,
  LEAD_RELATED_LIMIT,
  type LeadConvertResult,
  type LeadDetailInteraction,
  type LeadDiscoveryQuestion,
  type LeadDetailResult,
  type EntityAuditTimelineEvent,
  type LeadInteraction,
  type LeadListItem,
  type LeadListParams,
  type LeadListResult,
  type LeadMemberRef,
  type LeadRelatedAttachment,
  RECENT_INTERACTIONS_PER_LEAD,
} from './types'

/** Embed of the lead owner. Disambiguated via the `assigned_to` FK column. */
const ASSIGNEE_EMBED = 'assignee:assigned_to(id, name, avatar_url, github_handle)'

/** Embed of an interaction's author, via the `performed_by` FK column. */
const PERFORMER_EMBED = 'performer:performed_by(id, name, avatar_url, github_handle)'

const QUALIFICATION_COLUMNS =
  'company_size, solution_type, urgency, first_contacted_at, landing_path, landing_ref, landing_subject, calculator_cost, calculator_hours, event_id, conversion_step, utm_campaign, utm_content, first_landing_path, first_referrer, first_utm_source, first_utm_medium, first_utm_campaign, first_utm_term, first_utm_content, last_landing_path, last_referrer, last_utm_source, last_utm_medium, last_utm_campaign, last_utm_term, last_utm_content'

/** Keep detail-only calculator and attribution fields out of the 500-card board query. */
const LIST_QUALIFICATION_COLUMNS =
  'company_size, solution_type, urgency, first_contacted_at, landing_path, landing_ref, landing_subject, conversion_step, utm_campaign, first_landing_path, last_utm_source, last_utm_campaign'

/** Mom Test qualification checklist — only needed on the lead detail view. */
const MOM_TEST_COLUMNS =
  'mom_test_real_problem, mom_test_aware_problem, mom_test_tried_solutions, mom_test_decision_power_or_budget, mom_test_accessible, mom_test_comparing_other_companies'

const COMPANY_RESEARCH_COLUMNS = 'company_research, company_researched_at'

const LIST_COLUMNS = `id, version, name, alias, company, logo_url, email, phone, source, language, notes, status, won_product, created_at, updated_at, estimated_value, score, temperature, engagement_score, last_engaged_at, ${LIST_QUALIFICATION_COLUMNS}, ai_summary, ai_updated_at, lost_reason, lost_at, assigned_to, ${ASSIGNEE_EMBED}`

const DETAIL_COLUMNS = `id, version, name, alias, logo_url, email, phone, company, source, language, status, won_product, notes, estimated_value, score, ${QUALIFICATION_COLUMNS}, ${MOM_TEST_COLUMNS}, created_at, updated_at, ai_summary, ai_suggested_next_step, ai_suggested_next_step_at, ai_temperature, ai_confidence, ai_updated_at, ai_tags, lost_reason, lost_at, assigned_to, ${ASSIGNEE_EMBED}`

const log = scopedLogger('leads.queries')

type CompanyResearchLoad = Pick<
  LeadDetailResult['lead'],
  'company_research' | 'company_researched_at'
> & {
  available: boolean
}

function sourceFilterValues(source: string): string[] {
  const aliases: Record<string, string[]> = {
    Landing: ['Landing', 'landing', 'landing_form'],
    'Cal.com': ['Cal.com', 'cal.com', 'cal'],
    'Anuncios Meta': ['Anuncios Meta', 'meta', 'meta_lead_ads'],
  }
  return aliases[source] ?? [source]
}

/**
 * Normalises an embedded `team_members` relation into a `LeadMemberRef`.
 * Supabase may surface a to-one embed as either an object or a single-element
 * array, so we handle both and fall back to `null` when unassigned.
 */
function mapMemberRef(value: unknown): LeadMemberRef | null {
  const row = Array.isArray(value) ? value[0] : value
  if (!row || typeof row !== 'object') return null
  const m = row as Record<string, unknown>
  if (typeof m.id !== 'string') return null
  return {
    id: m.id,
    name: (m.name as string | null) ?? '',
    avatar_url: (m.avatar_url as string | null) ?? null,
    github_handle: (m.github_handle as string | null) ?? null,
  }
}

/** Resolves the Meta campaign IDs stored on leads to their synced campaign names. */
async function loadMarketingCampaignNames(
  campaignIds: Array<string | null>,
): Promise<Map<string, string>> {
  const ids = [...new Set(campaignIds.filter((id): id is string => Boolean(id?.trim())))]
  if (ids.length === 0) return new Map()

  const supabase = await createServerClient()
  const { data, error } = await supabase
    .from('marketing_campaigns')
    .select('id, name')
    .in('id', ids)
  if (error) {
    log.error({ err: error.message }, 'marketing_campaigns_query_failed')
    return new Map()
  }
  return new Map((data ?? []).map((campaign) => [campaign.id, campaign.name]))
}

/** Resolves the Meta ad ID attached to an instant-form lead to its synced name. */
async function loadMarketingAdName(adId: string | null): Promise<string | null> {
  if (!adId?.trim()) return null

  const supabase = await createServerClient()
  const { data, error } = await supabase
    .from('marketing_ads')
    .select('name')
    .eq('id', adId)
    .maybeSingle()
  if (error) {
    log.error({ err: error.message, adId }, 'marketing_ad_query_failed')
    return null
  }
  return typeof data?.name === 'string' ? data.name : null
}

/**
 * Company research is an optional enhancement. It must not make an existing
 * lead inaccessible while a deployment is waiting for its schema migration.
 */
async function loadCompanyResearch(
  supabase: Awaited<ReturnType<typeof createServerClient>>,
  id: string,
): Promise<CompanyResearchLoad> {
  const { data, error } = await notDeleted(
    supabase.from('leads').select(COMPANY_RESEARCH_COLUMNS).eq('id', id),
  ).maybeSingle()

  if (error) {
    log.warn({ leadId: id, err: error.message }, 'company_research_query_failed')
    return { available: false, company_research: null, company_researched_at: null }
  }

  return {
    available: true,
    company_research:
      (data?.company_research as LeadDetailResult['lead']['company_research']) ?? null,
    company_researched_at: (data?.company_researched_at as string | null) ?? null,
  }
}

export async function listLeads(params: LeadListParams): Promise<LeadListResult> {
  const supabase = await createServerClient()

  const isList = params.view === 'list'
  let query = notDeleted(
    supabase.from('leads').select(LIST_COLUMNS, isList ? { count: 'exact' } : undefined),
  )

  if (params.ids?.length) query = query.in('id', params.ids)
  for (const filter of buildLeadSearchFilters(params.q)) {
    query = query.or(filter)
  }
  if (params.status) query = query.in('status', statusFilterValues(params.status))
  if (params.source) query = query.in('source', sourceFilterValues(params.source))
  if (params.solutionType) query = query.eq('solution_type', params.solutionType)
  if (params.wonProduct) query = query.eq('won_product', params.wonProduct)
  if (params.assignee) query = query.eq('assigned_to', params.assignee)
  if (params.attention === 'unassigned') query = query.is('assigned_to', null)
  if (params.attention === 'urgent') query = query.eq('urgency', 'Inmediata')
  if (params.attention === 'stale') {
    const staleBefore = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString()
    query = query
      .lt('updated_at', staleBefore)
      .not('status', 'in', '(won,lost,not_interested,archived)')
  }

  const from = (params.page - 1) * LEAD_LIST_PAGE_SIZE
  const to = from + LEAD_LIST_PAGE_SIZE - 1

  const sortCol = params.sort ?? 'created_at'
  const ascending = params.sort ? params.dir !== 'desc' : false
  const { data, error, count } = await (isList
    ? query.order(sortCol, { ascending, nullsFirst: false }).range(from, to)
    : query
        .order('created_at', { ascending: false })
        .order('id')
        .limit(LEAD_BOARD_LIMIT + 1))

  if (error) return { leads: [], count: 0, error: error.message }

  const boardCapped = !isList && (data?.length ?? 0) > LEAD_BOARD_LIMIT
  const rows = isList ? (data ?? []) : (data ?? []).slice(0, LEAD_BOARD_LIMIT)
  const leadIds = rows.map((r) => r.id as string)
  const [interactionsByLead, remindersByLead, durationsByLead, campaignNames] = await Promise.all([
    isList ? loadRecentInteractions(leadIds) : new Map<string, LeadInteraction[]>(),
    loadLeadReminders(leadIds),
    isList ? loadScheduledMeetingDurations(leadIds) : new Map<string, number>(),
    loadMarketingCampaignNames(rows.map((lead) => (lead.utm_campaign as string | null) ?? null)),
  ])

  const leads: LeadListItem[] = rows.map((l) => ({
    id: l.id as string,
    version: Number(l.version),
    name: l.name as string,
    alias: (l.alias as string | null) ?? null,
    company: (l.company as string | null) ?? null,
    logo_url: (l.logo_url as string | null) ?? null,
    email: (l.email as string | null) ?? null,
    phone: (l.phone as string | null) ?? null,
    source: (l.source as string | null) ?? null,
    language: (l.language as 'es' | 'ca' | 'en' | null) ?? null,
    notes: (l.notes as string | null) ?? null,
    status: l.status as LeadStatus,
    won_product: parseLeadSaleProduct(l.won_product),
    created_at: l.created_at as string,
    updated_at: (l.updated_at as string | null) ?? (l.created_at as string),
    estimated_value: l.estimated_value == null ? null : Number(l.estimated_value),
    score: l.score == null ? null : Number(l.score),
    temperature: (l.temperature as 'hot' | 'warm' | 'cold' | null) ?? null,
    engagement_score: l.engagement_score == null ? null : Number(l.engagement_score),
    last_engaged_at: (l.last_engaged_at as string | null) ?? null,
    company_size: (l.company_size as string | null) ?? null,
    solution_type: (l.solution_type as string | null) ?? null,
    urgency: (l.urgency as string | null) ?? null,
    first_contacted_at: (l.first_contacted_at as string | null) ?? null,
    landing_path: (l.landing_path as string | null) ?? null,
    landing_ref: (l.landing_ref as string | null) ?? null,
    landing_subject: (l.landing_subject as string | null) ?? null,
    conversion_step: (l.conversion_step as string | null) ?? null,
    first_landing_path: (l.first_landing_path as string | null) ?? null,
    utm_campaign: (l.utm_campaign as string | null) ?? null,
    marketing_campaign_name: campaignNames.get(l.utm_campaign as string) ?? null,
    last_utm_source: (l.last_utm_source as string | null) ?? null,
    last_utm_campaign: (l.last_utm_campaign as string | null) ?? null,
    ai_summary: (l.ai_summary as string | null) ?? null,
    ai_updated_at: (l.ai_updated_at as string | null) ?? null,
    lost_reason: (l.lost_reason as string | null) ?? null,
    lost_at: (l.lost_at as string | null) ?? null,
    assignee: mapMemberRef(l.assignee),
    recent_interactions: interactionsByLead.get(l.id as string) ?? [],
    activityDeferred: !isList,
    next_action: remindersByLead.nextActions.get(l.id as string) ?? null,
    scheduled_meeting_at: remindersByLead.scheduledMeetings.get(l.id as string) ?? null,
    scheduled_meeting_duration_minutes: durationsByLead.get(l.id as string) ?? null,
  }))

  return { leads, count: isList ? (count ?? 0) : rows.length, boardCapped, error: null }
}

/** Fetch full activity only for the lead whose history the user opened. */
export async function getLeadRecentActivity(id: string): Promise<LeadInteraction[] | null> {
  const supabase = await createServerClient()
  const { data: lead, error: leadError } = await notDeleted(
    supabase.from('leads').select('id').eq('id', id),
  ).maybeSingle()
  if (leadError) throw leadError
  if (!lead) return null

  return (await loadRecentInteractions([id], true)).get(id) ?? []
}

/**
 * Pending reminders per lead. The next action remains the soonest reminder,
 * while scheduled calls and meetings are tracked independently for the board.
 */
async function loadLeadReminders(leadIds: string[]): Promise<{
  nextActions: Map<string, LeadNextAction>
  scheduledMeetings: Map<string, string>
}> {
  const nextActions = new Map<string, LeadNextAction>()
  const scheduledMeetings = new Map<string, string>()
  if (leadIds.length === 0) return { nextActions, scheduledMeetings }

  const supabase = await createServerClient()
  const { data } = await supabase
    .from('tasks')
    .select('id, lead_id, title, start_at, action_type')
    .eq('kind', 'reminder')
    .in('status', ['todo', 'in_progress', 'in_review'])
    .in('lead_id', leadIds)
    .is('completed_at', null)
    .is('deleted_at', null)
    .order('start_at', { ascending: true })

  const now = Date.now()
  for (const r of data ?? []) {
    const leadId = r.lead_id as string
    const remindAt = r.start_at as string
    const actionType = (r.action_type as LeadNextAction['action_type'] | null) ?? 'follow_up'

    if (!nextActions.has(leadId)) {
      nextActions.set(leadId, {
        id: r.id as string,
        title: r.title as string,
        remind_at: remindAt,
        action_type: actionType,
      })
    }
    if (
      !scheduledMeetings.has(leadId) &&
      (actionType === 'call' || actionType === 'meeting') &&
      new Date(remindAt).getTime() >= now
    ) {
      scheduledMeetings.set(leadId, remindAt)
    }
  }
  return { nextActions, scheduledMeetings }
}

async function loadScheduledMeetingDurations(leadIds: string[]): Promise<Map<string, number>> {
  const durationsByLead = new Map<string, number>()
  if (leadIds.length === 0) return durationsByLead

  const supabase = await createServerClient()
  const { data } = await supabase
    .from('lead_interactions')
    .select('lead_id, type, payload')
    .in('lead_id', leadIds)
    .eq('type', 'meeting')

  const interactionsByLead = new Map<string, Array<{ type: string; payload: unknown }>>()
  for (const interaction of data ?? []) {
    const leadId = interaction.lead_id as string
    const interactions = interactionsByLead.get(leadId) ?? []
    interactions.push({ type: interaction.type as string, payload: interaction.payload })
    interactionsByLead.set(leadId, interactions)
  }
  for (const [leadId, interactions] of interactionsByLead) {
    const duration = suggestedCallDurationMinutes(interactions)
    if (duration !== null) durationsByLead.set(leadId, duration)
  }
  return durationsByLead
}

async function loadRecentInteractions(
  leadIds: string[],
  failOnError = false,
): Promise<Map<string, LeadInteraction[]>> {
  const byLead = new Map<string, LeadInteraction[]>()
  if (leadIds.length === 0) return byLead

  const supabase = await createServerClient()
  const { data, error } = await supabase
    .from('lead_interactions')
    .select(`id, lead_id, type, subject, body, created_at, ${PERFORMER_EMBED}`)
    .in('lead_id', leadIds)
    .order('created_at', { ascending: false })
    .limit(leadIds.length * RECENT_INTERACTIONS_PER_LEAD)

  if (error && failOnError) throw error
  for (const i of data ?? []) {
    const leadId = i.lead_id as string
    const list = byLead.get(leadId) ?? []
    if (list.length < RECENT_INTERACTIONS_PER_LEAD) {
      list.push({
        id: i.id as string,
        type: i.type as string,
        subject: (i.subject as string | null) ?? null,
        body: (i.body as string | null) ?? null,
        created_at: i.created_at as string,
        performer: mapMemberRef(i.performer),
      })
      byLead.set(leadId, list)
    }
  }
  return byLead
}

export async function getLeadDetail(
  id: string,
  { includeProposalPrices = false }: { includeProposalPrices?: boolean } = {},
): Promise<LeadDetailResult | null> {
  const supabase = await createServerClient()

  const [
    { data: lead, error: leadErr },
    companyResearch,
    { data: interactions },
    { data: discoveryQuestionRows, error: discoveryQuestionsError },
    { data: linkedClients, error: linkedClientError },
    { data: tasks },
    { data: reminders },
    { data: attachments },
    { data: contactRows, error: contactsError },
    { data: dismissedMeetContactRows, error: dismissedMeetContactError },
    { data: auditRows, error: auditTimelineError },
  ] = await Promise.all([
    notDeleted(supabase.from('leads').select(DETAIL_COLUMNS).eq('id', id)).maybeSingle(),
    loadCompanyResearch(supabase, id),
    supabase
      .from('lead_interactions')
      .select(
        `id, type, subject, body, created_at, payload, resend_email_id, performed_by, ${PERFORMER_EMBED}`,
      )
      .eq('lead_id', id)
      .order('created_at', { ascending: false })
      .limit(50),
    supabase
      .from('lead_discovery_questions')
      .select('*')
      .eq('lead_id', id)
      .order('priority', { ascending: true })
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    supabase.from('clients').select('id, name').eq('lead_id', id).is('deleted_at', null),
    notDeleted(
      supabase
        .from('tasks')
        .select(
          'id, title, status, due_date, description, priority, kind, action_type, start_at, completed_at, lead_project:projects!tasks_project_id_fkey()',
        )
        .eq('kind', 'task')
        .in('status', ['todo', 'in_progress', 'in_review'])
        .is('completed_at', null)
        .eq('lead_project.lead_id', id)
        .is('lead_project.deleted_at', null)
        .or(`lead_id.eq.${JSON.stringify(id)},lead_project.not.is.null`),
    )
      .order('created_at', { ascending: false })
      .limit(LEAD_RELATED_LIMIT),
    supabase
      .from('tasks')
      .select('id, title, start_at')
      .eq('kind', 'reminder')
      .in('status', ['todo', 'in_progress', 'in_review'])
      .eq('lead_id', id)
      .is('completed_at', null)
      .is('deleted_at', null)
      .order('start_at', { ascending: true })
      .limit(LEAD_RELATED_LIMIT),
    supabase
      .from('attachments')
      .select(
        'name, mime_type, lead_project:projects!attachments_project_id_fkey(), lead_proposal:proposals!attachments_proposal_id_fkey()',
      )
      .eq('lead_project.lead_id', id)
      .is('lead_project.deleted_at', null)
      .eq('lead_proposal.lead_id', id)
      .is('lead_proposal.deleted_at', null)
      .or(`lead_id.eq.${JSON.stringify(id)},lead_project.not.is.null,lead_proposal.not.is.null`)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(LEAD_RELATED_LIMIT),
    supabase
      .from('lead_contacts')
      .select(
        'id, name, email, phone, role, company, notes, source, source_interaction_id, version, created_at',
      )
      .eq('lead_id', id)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(LEAD_RELATED_LIMIT),
    supabase.from('lead_contact_suggestion_dismissals').select('suggestion_key').eq('lead_id', id),
    supabase.rpc('list_entity_audit_timeline', {
      p_entity_type: 'leads',
      p_entity_id: id,
      p_limit: 50,
    }),
  ])

  if (leadErr) {
    log.error({ leadId: id, err: leadErr.message }, 'lead_query_failed')
    throw new Error('No se pudo cargar el lead.')
  }
  if (!lead) return null

  if (linkedClientError) {
    log.error({ leadId: id, err: linkedClientError.message }, 'lead_linked_client_query_failed')
    throw new Error('No se pudieron cargar los datos de facturación vinculados.')
  }

  if (discoveryQuestionsError) {
    log.warn(
      { leadId: id, err: discoveryQuestionsError.message },
      'lead_discovery_questions_query_failed',
    )
  }

  if (auditTimelineError) {
    log.warn({ leadId: id, err: auditTimelineError.message }, 'lead_audit_timeline_query_failed')
  }
  if (contactsError) {
    log.error({ leadId: id, err: contactsError.message }, 'lead_contacts_query_failed')
    throw new Error('No se pudieron cargar los contactos relacionados.')
  }
  if (dismissedMeetContactError) {
    log.error(
      { leadId: id, err: dismissedMeetContactError.message },
      'lead_meet_contact_dismissals_query_failed',
    )
    throw new Error('No se pudieron cargar las sugerencias descartadas de Meet.')
  }

  const [campaignNames, marketingAdName] = await Promise.all([
    loadMarketingCampaignNames([(lead.utm_campaign as string | null) ?? null]),
    loadMarketingAdName((lead.utm_content as string | null) ?? null),
  ])
  const marketingCampaignName = campaignNames.get(lead.utm_campaign as string) ?? null

  const linkedClient = linkedClients?.[0]
  const linkedClientId = linkedClient?.id ?? null
  const linkedClientName = linkedClient?.name ?? null

  const [{ data: proposalRows }, { data: projectRows }, { data: invoiceRows }] = await Promise.all([
    notDeleted(
      supabase
        .from('proposals')
        .select('id, number, title, status, valid_until, sent_at, viewed_at, responded_at, notes')
        .eq('lead_id', id),
    )
      .order('created_at', { ascending: false })
      .limit(LEAD_RELATED_LIMIT),
    notDeleted(supabase.from('projects').select('id, name, status, description').eq('lead_id', id))
      .order('created_at', { ascending: false })
      .limit(LEAD_RELATED_LIMIT),
    notDeleted(
      supabase
        .from('invoices')
        .select('id, full_number, status, total, issue_date')
        .eq('lead_id', id),
    )
      .order('issue_date', { ascending: false })
      .limit(LEAD_RELATED_LIMIT),
  ])

  const proposalPriceById = new Map<string, number>()
  const proposalIds = (proposalRows ?? []).map((proposal) => proposal.id as string)
  if (includeProposalPrices && proposalIds.length > 0) {
    const { data: proposalPrices } = await supabase
      .from('proposal_prices')
      .select('proposal_id, total')
      .in('proposal_id', proposalIds)
    for (const price of proposalPrices ?? []) {
      proposalPriceById.set(price.proposal_id as string, Number(price.total) || 0)
    }
  }

  const detailInteractions: LeadDetailInteraction[] = (interactions ?? []).map((i) => ({
    id: i.id as string,
    type: i.type as string,
    subject: (i.subject as string | null) ?? null,
    body: (i.body as string | null) ?? null,
    created_at: i.created_at as string,
    performer: mapMemberRef((i as Record<string, unknown>).performer),
    performed_by: (i.performed_by as string | null) ?? null,
    payload: i.payload ?? null,
    resend_email_id: (i.resend_email_id as string | null) ?? null,
  }))
  const auditEvents: EntityAuditTimelineEvent[] = (
    (auditRows ?? []) as Database['public']['Functions']['list_entity_audit_timeline']['Returns']
  ).map((event) => ({
    id: event.id,
    entityType: 'leads',
    occurredAt: event.occurred_at,
    actorId: event.actor_id,
    actorName: event.actor_name,
    action: event.action,
    changedFields: event.changed_fields,
    origin: event.origin === 'system' ? 'system' : 'backoffice',
  }))

  return {
    lead: {
      ...lead,
      won_product: parseLeadSaleProduct(lead.won_product),
      company_research: companyResearch.company_research,
      company_researched_at: companyResearch.company_researched_at,
      marketing_campaign_name: marketingCampaignName,
      marketing_ad_name: marketingAdName,
    } as unknown as LeadDetailResult['lead'],
    companyResearchAvailable: companyResearch.available,
    interactions: detailInteractions,
    auditEvents,
    discoveryQuestions: (discoveryQuestionRows ?? []) as LeadDiscoveryQuestion[],
    linkedClientId,
    linkedClientName,
    proposals: (proposalRows ?? []).map((p) => ({
      id: p.id as string,
      number: (p.number as string | null) ?? null,
      title: (p.title as string | null) ?? null,
      status: (p.status as string | null) ?? null,
      total: proposalPriceById.get(p.id as string) ?? null,
      valid_until: (p.valid_until as string | null) ?? null,
      sent_at: (p.sent_at as string | null) ?? null,
      viewed_at: (p.viewed_at as string | null) ?? null,
      responded_at: (p.responded_at as string | null) ?? null,
      notes: (p.notes as string | null) ?? null,
    })),
    projects: (projectRows ?? []).map((p) => ({
      id: p.id as string,
      name: p.name as string,
      status: (p.status as string | null) ?? null,
      description: (p.description as string | null) ?? null,
    })),
    invoices: (invoiceRows ?? []).map((i) => ({
      id: i.id as string,
      full_number: (i.full_number as string | null) ?? null,
      status: (i.status as string | null) ?? null,
      total: i.total == null ? null : Number(i.total),
      issue_date: (i.issue_date as string | null) ?? null,
    })),
    contacts: (contactRows ?? []).map((contact) => ({
      id: contact.id as string,
      name: contact.name as string,
      email: (contact.email as string | null) ?? null,
      phone: (contact.phone as string | null) ?? null,
      role: (contact.role as string | null) ?? null,
      company: (contact.company as string | null) ?? null,
      notes: (contact.notes as string | null) ?? null,
      source: contact.source as 'manual' | 'meet',
      source_interaction_id: (contact.source_interaction_id as string | null) ?? null,
      version: Number(contact.version),
      created_at: contact.created_at as string,
    })),
    dismissedMeetContactSuggestionKeys: (dismissedMeetContactRows ?? []).map(
      (row) => row.suggestion_key as string,
    ),
    tasks: (tasks ?? []).map((t) => ({
      id: t.id as string,
      title: t.title as string,
      status: t.status as string,
      due_date: (t.due_date as string | null) ?? null,
      description: (t.description as string | null) ?? null,
      priority: (t.priority as string | null) ?? null,
      kind: (t.kind as string | null) ?? null,
      action_type: (t.action_type as string | null) ?? null,
      start_at: (t.start_at as string | null) ?? null,
      completed_at: (t.completed_at as string | null) ?? null,
    })),
    reminders: (reminders ?? []).map((r) => ({
      id: r.id as string,
      title: r.title as string,
      remind_at: r.start_at as string,
    })),
    attachments: (attachments ?? []) as LeadRelatedAttachment[],
  }
}

export async function getLeadForConvert(id: string): Promise<LeadConvertResult | null> {
  const supabase = await createServerClient()

  const [{ data: lead }, { data: existing }] = await Promise.all([
    notDeleted(
      supabase.from('leads').select('id, name, alias, email, phone, company, notes').eq('id', id),
    ).maybeSingle(),
    notDeleted(supabase.from('clients').select('id').eq('lead_id', id)).maybeSingle(),
  ])

  if (!lead) return null

  return {
    lead: lead as unknown as LeadConvertResult['lead'],
    existingClientId: (existing?.id as string | undefined) ?? null,
  }
}
