import { Ellipsis, ExternalLink } from 'lucide-react'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { DetailGrid, DetailRow } from '@/components/layout/detail-grid'
import { PageHeader } from '@/components/layout/page-header'
import { TablePopover } from '@/components/layout/table-settings'
import { ClientPortalCard } from '@/components/portal/client-portal-card'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { CopyButton } from '@/components/ui/copy-button'
import { CopySummaryButton } from '@/components/ui/copy-summary-button'
import { SectionBoundary } from '@/components/ui/error-boundary'
import { LeadClientAttachmentsSection } from '@/components/ui/lead-client-attachments-section'
import { MemberLabel } from '@/components/ui/member-avatar'
import { StatusBadge } from '@/components/ui/status-badge'
import { requireUser } from '@/lib/auth'
import { getClientBillingDetail } from '@/lib/clients/queries'
import { CONVERSION_STEP_LABEL } from '@/lib/conversion-events/labels'
import { isAIEnabled, serverEnv } from '@/lib/env'
import { formatLeadBriefingForAI } from '@/lib/leads/ai-context'
import { requiresCyaProspectSoftwareCommission } from '@/lib/leads/attribution'
import { suggestedCallDurationMinutes } from '@/lib/leads/meeting-duration'
import { buildLeadNextActions } from '@/lib/leads/next-actions'
import { suggestLeadOwner } from '@/lib/leads/owner-suggestion'
import { getLeadDetail } from '@/lib/leads/queries'
import { leadSaleProductLabel } from '@/lib/leads/sale-products'
import type { LeadCompanyResearch as LeadCompanyResearchData } from '@/lib/leads/types'
import { leadDisplayName } from '@/lib/leads/utils'
import { listActiveMembers } from '@/lib/members/queries'
import { reportPageDataTiming } from '@/lib/page-timing'
import { can } from '@/lib/permissions'
import { LEAD_STATUS } from '@/lib/status'
import { formatDate, formatEUR } from '@/lib/utils'

import { buildAdsManagerUrl } from '../../marketing/_components/marketing-format'
import { AdPreviewDialog } from '../../marketing/ad-preview-dialog'
import { LeadAvatar } from '../lead-avatar'
import { LeadActivityFeed, countActivityEvents } from './lead-activity-feed'
import { LeadAiPanel } from './lead-ai-panel'
import { LeadAssistant } from './lead-assistant'
import { LeadBillingPanel } from './lead-billing-panel'
import { LeadCommercial } from './lead-commercial'
import { LeadCompanyResearch } from './lead-company-research'
import { LeadDeleteDangerZone } from './lead-delete-danger-zone'
import {
  LeadConversionJourneySection,
  LeadDiagnosticsSection,
  LeadQuickActionsSection,
} from './lead-detail-async-sections'
import { LeadDetailTabs, LeadTabPanel } from './lead-detail-tabs'
import { LeadDiscoveryQuestionsPanel } from './lead-discovery-questions-panel'
import { LeadEditDialog } from './lead-edit-dialog'
import { LeadLanguageSelect } from './lead-language-select'
import { NextActionsCard } from './lead-next-actions-card'
import { LeadNotesDialog } from './lead-notes-dialog'
import { LeadOwnerSuggestionCard } from './lead-owner-suggestion'
import { LeadPriceSuggestion } from './lead-price-suggestion'
import { LeadRecentInteractions } from './lead-recent-interactions'
import { LeadRelatedContacts } from './lead-related-contacts'
import { MomTestChecklist } from './mom-test-checklist'
import { PhoneQuickActions } from './phone-actions'
import { LeadStatusSelect } from './status-select'

export const dynamic = 'force-dynamic'

function hasValue(value: unknown): boolean {
  if (value == null) return false
  return typeof value === 'string' ? value.trim().length > 0 : true
}

function compactParts(parts: Array<string | null | undefined>): string | null {
  const value = parts.filter(hasValue).join(' · ')
  return value || null
}

export default async function LeadDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams?: Promise<{
    feedback?: string
    tab?: string
    callSessionId?: string
    duration?: string
    outcome?: string
  }>
}) {
  const startedAt = performance.now()
  const { id } = await params
  const query = await searchParams
  const user = await requireUser()
  const authenticatedAt = performance.now()
  const canSeeProposalPrices = can(user.role, 'proposals.prices')
  const canEdit = user.role !== 'viewer'
  const canReadBilling =
    can(user.role, 'clients.read') &&
    (user.role === 'owner' || user.role === 'admin' || user.accessScope === 'all')
  const canEditBilling = canReadBilling && can(user.role, 'clients.write')

  const [result, members] = await Promise.all([
    getLeadDetail(id, { includeProposalPrices: canSeeProposalPrices }),
    canEdit ? listActiveMembers().catch(() => []) : Promise.resolve([]),
  ])
  if (!result) notFound()
  const {
    lead,
    companyResearchAvailable,
    interactions,
    auditEvents,
    linkedClientId,
    linkedClientName,
    proposals,
    projects,
    invoices,
    contacts,
    dismissedMeetContactSuggestionKeys,
    tasks,
    reminders,
    attachments,
    discoveryQuestions,
  } = result
  const billingClient =
    canReadBilling && linkedClientId ? await getClientBillingDetail(linkedClientId) : null

  const aiEnabled = isAIEnabled()
  const ownerSuggestion = canEdit
    ? suggestLeadOwner({
        interactions,
        members,
        currentAssigneeId: lead.assigned_to,
      })
    : null
  const nextActions = buildLeadNextActions({ tasks, reminders })

  const displayName = leadDisplayName(lead)
  const alias = (lead.alias as string | null)?.trim() || null
  const campaignName = lead.marketing_campaign_name
  const metaAdId = lead.source === 'Anuncios Meta' ? lead.utm_content : null
  const metaAdName = lead.marketing_ad_name ?? (metaAdId ? `Anuncio ${metaAdId}` : null)
  const adsManagerUrl = metaAdId
    ? buildAdsManagerUrl(metaAdId, serverEnv().META_AD_ACCOUNT_ID || null)
    : null
  const firstTouch = compactParts([
    lead.first_landing_path,
    lead.first_referrer,
    lead.first_utm_source,
    lead.first_utm_medium,
    lead.first_utm_campaign,
  ])
  const lastTouch = compactParts([
    lead.last_landing_path,
    lead.last_referrer,
    lead.last_utm_source,
    lead.last_utm_medium,
    lead.last_utm_campaign,
  ])
  const briefing = formatLeadBriefingForAI({
    lead,
    clientName: linkedClientName,
    interactions,
    proposals,
    projects,
    invoices,
    tasks,
    reminders,
    attachments,
    discoveryQuestions,
  })
  const defaultDurationMinutes = suggestedCallDurationMinutes(interactions)
  const sessionDuration = Number(query?.duration)
  const callSessionDuration =
    Number.isInteger(sessionDuration) && sessionDuration >= 0 && sessionDuration <= 600
      ? sessionDuration
      : null
  const callSessionOutcome =
    query?.outcome === 'connected' || query?.outcome === 'no_answer' ? query.outcome : undefined
  const callSessionIdPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
  const callSessionId =
    query?.callSessionId && callSessionIdPattern.test(query.callSessionId)
      ? query.callSessionId
      : undefined
  reportPageDataTiming('leads.detail', startedAt, authenticatedAt)
  return (
    <div className="flex min-w-0 flex-col gap-3 sm:gap-5">
      <PageHeader
        title={displayName}
        description={(lead.company as string | null) ?? undefined}
        icon={
          <LeadAvatar
            name={displayName}
            email={lead.email}
            company={lead.company}
            researchedDomain={lead.company_research?.domain}
            logoUrl={lead.logo_url}
            size="lg"
            className="max-sm:size-10"
          />
        }
        breadcrumbs={[{ label: 'Leads', href: '/leads' }, { label: displayName }]}
        actions={
          <>
            {canEdit && (
              <LeadStatusSelect
                leadId={lead.id as string}
                status={lead.status as string}
                leadName={displayName}
                wonProduct={lead.won_product}
              />
            )}
            {aiEnabled && can(user.role, 'leads.read') ? (
              <LeadAssistant key={id} leadId={id} leadName={displayName} />
            ) : null}
            {canEdit ? (
              <div className="flex items-center gap-2">
                <LeadEditDialog
                  members={members}
                  lead={{
                    id: lead.id as string,
                    name: lead.name as string,
                    alias: (lead.alias as string | null) ?? null,
                    logo_url: lead.logo_url ?? null,
                    company: (lead.company as string | null) ?? null,
                    email: (lead.email as string | null) ?? null,
                    phone: (lead.phone as string | null) ?? null,
                    source: (lead.source as string | null) ?? null,
                    language: (lead.language as 'es' | 'ca' | 'en' | null) ?? null,
                    notes: (lead.notes as string | null) ?? null,
                    estimated_value:
                      lead.estimated_value != null ? Number(lead.estimated_value) : null,
                    company_size: (lead.company_size as string | null) ?? null,
                    solution_type: (lead.solution_type as string | null) ?? null,
                    urgency: (lead.urgency as string | null) ?? null,
                    assigned_to: (lead.assigned_to as string | null) ?? null,
                    version: Number(lead.version),
                  }}
                />
              </div>
            ) : null}
            <TablePopover
              title="Opciones del lead"
              align="end"
              className="size-10 px-0 max-[359px]:w-9 sm:size-9"
              label={
                <>
                  <Ellipsis className="size-4" aria-hidden />
                  <span className="sr-only">Opciones del lead</span>
                </>
              }
            >
              <div className="grid gap-3">
                <CopySummaryButton
                  lines={(() => {
                    const parts: string[] = []
                    parts.push(
                      [`🎯 ${displayName}`, lead.company && `— ${lead.company}`]
                        .filter(Boolean)
                        .join(' '),
                    )
                    parts.push(
                      [
                        `Estado: ${LEAD_STATUS[lead.status]?.label ?? lead.status}`,
                        lead.estimated_value != null && `Valor: ${formatEUR(lead.estimated_value)}`,
                      ]
                        .filter(Boolean)
                        .join(' · '),
                    )
                    const contact = [
                      lead.email && `Email: ${lead.email}`,
                      lead.phone && `Tel: ${lead.phone}`,
                    ].filter(Boolean)
                    if (contact.length) parts.push(contact.join(' · '))
                    if (lead.assignee?.name) parts.push(`Responsable: ${lead.assignee.name}`)
                    return parts
                  })()}
                  urlPath={`/leads/${lead.id as string}`}
                  label="Compartir ficha"
                  className="h-10 w-full justify-start gap-2 border border-border px-3 text-sm text-foreground"
                />
                <div className="grid gap-1">
                  <span className="text-xs font-medium text-muted-foreground">
                    Idioma de contacto
                  </span>
                  <LeadLanguageSelect
                    leadId={lead.id as string}
                    leadName={lead.name as string}
                    version={Number(lead.version)}
                    language={(lead.language as string | null) ?? null}
                  />
                </div>
                {canEdit ? (
                  <Button asChild variant="outline" className="h-10 w-full justify-start">
                    <Link href={`/leads/${lead.id as string}/nda`}>
                      Acuerdo de confidencialidad (NDA)
                    </Link>
                  </Button>
                ) : null}
              </div>
            </TablePopover>
          </>
        }
      />

      <LeadDetailTabs
        leadId={id}
        counts={{
          actividad: interactions?.length ?? 0,
          comercial: proposals.length + projects.length + invoices.length + contacts.length,
        }}
      />

      <section className="grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-5">
        <div className="order-2 flex min-w-0 flex-col gap-4 lg:order-1">
          <LeadTabPanel tab="resumen">
            {canEdit || nextActions.length > 0 ? (
              <NextActionsCard
                canEdit={canEdit}
                leadId={id}
                members={members}
                currentUserId={user.id}
                actions={nextActions}
              />
            ) : null}
            <Card>
              <CardContent className="pt-5">
                <div className="grid gap-x-10 gap-y-8 md:grid-cols-2">
                  <section className="min-w-0">
                    <h3 className="mb-4 text-base font-semibold">Contacto</h3>
                    <DetailGrid className="grid-cols-[90px_minmax(0,1fr)] gap-x-3 gap-y-3 text-sm">
                      {alias && <DetailRow label="Alias">{alias}</DetailRow>}
                      <DetailRow label="Nombre">{lead.name}</DetailRow>
                      {(lead.status === 'lost' || lead.status === 'not_interested') &&
                        lead.lost_reason && (
                          <DetailRow
                            label={lead.status === 'lost' ? 'Motivo de pérdida' : 'Motivo'}
                          >
                            <span className="font-medium text-destructive">
                              {lead.lost_reason as string}
                            </span>
                          </DetailRow>
                        )}
                      {lead.email && (
                        <DetailRow label="Email">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <a
                              href={`mailto:${lead.email as string}`}
                              className="min-w-0 break-all text-primary underline-offset-2 hover:underline"
                            >
                              {lead.email as string}
                            </a>
                            <CopyButton
                              text={lead.email as string}
                              successMessage="Email copiado"
                              label="Copiar email"
                              className="shrink-0"
                            />
                          </div>
                        </DetailRow>
                      )}
                      {lead.phone && (
                        <DetailRow label="Teléfono">
                          <PhoneQuickActions
                            phone={lead.phone as string}
                            leadId={lead.id as string}
                            leadName={lead.name as string}
                            leadAlias={lead.alias as string | null}
                            leadCompany={lead.company as string | null}
                            leadEmail={(lead.email as string | null) ?? null}
                            leadLanguage={(lead.language as string | null) ?? null}
                            firstContactedAt={(lead.first_contacted_at as string | null) ?? null}
                            senderName={user.name}
                            aiEnabled={aiEnabled}
                          />
                        </DetailRow>
                      )}
                      {lead.company && <DetailRow label="Empresa">{lead.company}</DetailRow>}
                      <DetailRow label="Responsable">
                        <MemberLabel member={lead.assignee} />
                      </DetailRow>
                    </DetailGrid>
                    {ownerSuggestion ? (
                      <LeadOwnerSuggestionCard
                        leadId={lead.id}
                        currentOwnerName={lead.assignee?.name ?? null}
                        suggestion={ownerSuggestion}
                      />
                    ) : null}
                  </section>

                  <section className="min-w-0">
                    <h3 className="mb-4 text-base font-semibold">Oportunidad</h3>
                    <DetailGrid className="grid-cols-[100px_minmax(0,1fr)] gap-x-3 gap-y-3 text-sm">
                      <DetailRow label="Estado">
                        <StatusBadge meta={LEAD_STATUS} value={lead.status as string} />
                      </DetailRow>
                      {lead.won_product && (
                        <DetailRow label="Producto vendido">
                          {leadSaleProductLabel(lead.won_product)}
                        </DetailRow>
                      )}
                      {lead.score != null && (
                        <DetailRow label="Score">{`${Number(lead.score)}/100`}</DetailRow>
                      )}
                      {lead.estimated_value != null && (
                        <DetailRow label="Valor estimado">
                          <span className="font-semibold tabular-nums">
                            {formatEUR(Number(lead.estimated_value))}
                          </span>
                        </DetailRow>
                      )}
                      <DetailRow label="Creado">{formatDate(lead.created_at as string)}</DetailRow>
                      {lead.company_size && (
                        <DetailRow label="Tamaño">{lead.company_size}</DetailRow>
                      )}
                      {lead.urgency && <DetailRow label="Urgencia">{lead.urgency}</DetailRow>}
                      {lead.solution_type && (
                        <DetailRow label="Solución">{lead.solution_type}</DetailRow>
                      )}
                    </DetailGrid>
                  </section>
                </div>

                <div className="mt-8 grid gap-6 border-t border-border pt-6 md:grid-cols-2 xl:grid-cols-3">
                  <section className="min-w-0">
                    <h3 className="mb-4 text-sm font-semibold">Captación</h3>
                    <DetailGrid className="grid-cols-[90px_minmax(0,1fr)] gap-x-3 gap-y-3 text-sm">
                      {lead.source && <DetailRow label="Origen">{lead.source}</DetailRow>}
                      {campaignName && <DetailRow label="Campaña Meta">{campaignName}</DetailRow>}
                      {metaAdId && metaAdName && (
                        <DetailRow label="Anuncio Meta">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {adsManagerUrl ? (
                              <a
                                href={adsManagerUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-primary hover:underline"
                                title={`ID de anuncio: ${metaAdId}`}
                              >
                                {metaAdName}
                                <ExternalLink className="size-3.5" />
                              </a>
                            ) : (
                              <span title={`ID de anuncio: ${metaAdId}`}>{metaAdName}</span>
                            )}
                            <AdPreviewDialog
                              adId={metaAdId}
                              adName={metaAdName}
                              campaignName={campaignName ?? 'Sin campaña'}
                              adsManagerUrl={adsManagerUrl}
                            />
                          </div>
                        </DetailRow>
                      )}
                      {requiresCyaProspectSoftwareCommission(campaignName) && (
                        <DetailRow label="Comisión">
                          <span className="font-medium text-warning">CYA · 20 % de lo ganado</span>
                        </DetailRow>
                      )}
                      {lead.conversion_step && (
                        <DetailRow label="Conversión">
                          {CONVERSION_STEP_LABEL[lead.conversion_step as string] ??
                            lead.conversion_step}
                        </DetailRow>
                      )}
                      {lead.landing_path && (
                        <DetailRow label="Landing">{lead.landing_path}</DetailRow>
                      )}
                      {lead.landing_ref && <DetailRow label="Ref">{lead.landing_ref}</DetailRow>}
                      {[lead.calculator_cost, lead.calculator_hours].some(hasValue) && (
                        <DetailRow label="Calculadora">
                          {[lead.calculator_cost, lead.calculator_hours]
                            .filter(hasValue)
                            .join(' · ')}
                        </DetailRow>
                      )}
                    </DetailGrid>
                  </section>
                  {lead.landing_subject || firstTouch || lastTouch ? (
                    <section className="min-w-0">
                      <h3 className="mb-2 text-sm font-semibold">Recorrido</h3>
                      <div className="space-y-2 text-xs leading-5 text-muted-foreground">
                        {lead.landing_subject ? (
                          <p>
                            <span className="font-medium text-foreground">Asunto:</span>{' '}
                            {lead.landing_subject}
                          </p>
                        ) : null}
                        {firstTouch ? (
                          <p>
                            <span className="font-medium text-foreground">First touch:</span>{' '}
                            {firstTouch}
                          </p>
                        ) : null}
                        {lastTouch ? (
                          <p>
                            <span className="font-medium text-foreground">Last touch:</span>{' '}
                            {lastTouch}
                          </p>
                        ) : null}
                      </div>
                    </section>
                  ) : null}
                  {lead.notes ? (
                    <section className="min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold">Notas</h3>
                        <LeadNotesDialog notes={lead.notes as string} />
                      </div>
                      <p className="mt-2 line-clamp-5 text-sm leading-6 whitespace-pre-wrap">
                        {lead.notes as string}
                      </p>
                    </section>
                  ) : null}
                </div>
              </CardContent>
            </Card>
            <LeadCommercial
              leadId={lead.id as string}
              linkedClientId={linkedClientId}
              proposals={proposals}
              canSeeProposalPrices={canSeeProposalPrices}
              projects={projects}
              invoices={invoices}
            />
            {canReadBilling && linkedClientId ? (
              <SectionBoundary label="No se pudo cargar el área de cliente">
                <ClientPortalCard clientId={linkedClientId} canEdit={canEditBilling} />
              </SectionBoundary>
            ) : null}
            <LeadDiscoveryQuestionsPanel
              leadId={lead.id as string}
              initialQuestions={discoveryQuestions}
              aiEnabled={aiEnabled}
              canEdit={canEdit}
            />
            {aiEnabled ? (
              <LeadPriceSuggestion
                leadId={lead.id as string}
                leadLabel={(lead.company as string | null) || (lead.name as string)}
                canCreateProposal={
                  canEdit &&
                  can(user.role, 'proposals.write') &&
                  canSeeProposalPrices &&
                  proposals.length === 0
                }
                currentValue={lead.estimated_value == null ? null : Number(lead.estimated_value)}
                canEdit={canEdit}
              />
            ) : null}

            <LeadRecentInteractions
              leadId={lead.id as string}
              leadName={displayName}
              leadEmail={(lead.email as string | null) ?? null}
              leadPhone={(lead.phone as string | null) ?? null}
              leadLanguage={(lead.language as string | null) ?? null}
              senderName={user.name}
              canEdit={canEdit}
              aiEnabled={aiEnabled}
              defaultDurationMinutes={defaultDurationMinutes}
              interactions={interactions ?? []}
              totalActivityEvents={countActivityEvents({
                interactions: interactions ?? [],
                auditEvents,
                proposals,
                invoices,
                tasks,
              })}
            />
            <SectionBoundary label="No se pudieron cargar los adjuntos">
              <LeadClientAttachmentsSection
                leadId={lead.id}
                clientId={linkedClientId}
                entityType="lead"
                canEdit={canEdit}
              />
            </SectionBoundary>
          </LeadTabPanel>

          <LeadTabPanel tab="actividad">
            <LeadRelatedContacts
              leadId={lead.id as string}
              leadName={displayName}
              leadCompany={(lead.company as string | null) ?? null}
              interactions={interactions ?? []}
              contacts={contacts}
              dismissedSuggestionKeys={dismissedMeetContactSuggestionKeys}
              teamNames={members.map((member) => member.name)}
              canEdit={canEdit}
            />
            <LeadActivityFeed
              leadId={lead.id as string}
              leadEmail={(lead.email as string | null) ?? null}
              leadLanguage={(lead.language as string | null) ?? null}
              canEdit={canEdit}
              aiEnabled={aiEnabled}
              interactions={interactions ?? []}
              auditEvents={auditEvents}
              proposals={proposals}
              invoices={invoices}
              tasks={tasks}
            />
          </LeadTabPanel>

          <LeadTabPanel tab="comercial">
            <LeadRelatedContacts
              leadId={lead.id as string}
              leadName={displayName}
              leadCompany={(lead.company as string | null) ?? null}
              interactions={interactions ?? []}
              contacts={contacts}
              dismissedSuggestionKeys={dismissedMeetContactSuggestionKeys}
              teamNames={members.map((member) => member.name)}
              canEdit={canEdit}
            />
            <LeadCommercial
              leadId={lead.id as string}
              linkedClientId={linkedClientId}
              proposals={proposals}
              canSeeProposalPrices={canSeeProposalPrices}
              projects={projects}
              invoices={invoices}
            />

            <SectionBoundary label="No se pudo cargar el journey de conversión">
              <LeadConversionJourneySection leadId={lead.id} eventId={lead.event_id} />
            </SectionBoundary>
          </LeadTabPanel>

          <LeadTabPanel tab="facturacion">
            <LeadBillingPanel
              leadId={lead.id}
              linkedClientId={linkedClientId}
              client={billingClient}
              canEdit={canEditBilling}
              canRead={canReadBilling}
              defaults={{
                name: lead.company || lead.name,
                email: lead.email,
                phone: lead.phone,
              }}
            />
          </LeadTabPanel>

          <LeadTabPanel tab="inteligencia">
            <SectionBoundary label="No se pudo cargar la inteligencia de empresa">
              <Card>
                <CardContent className="pt-6">
                  <LeadCompanyResearch
                    leadId={lead.id as string}
                    email={(lead.email as string | null) ?? null}
                    canEdit={canEdit}
                    aiEnabled={aiEnabled}
                    available={companyResearchAvailable}
                    initialResearch={
                      (lead.company_research as LeadCompanyResearchData | null) ?? null
                    }
                    initialResearchedAt={(lead.company_researched_at as string | null) ?? null}
                  />
                </CardContent>
              </Card>
            </SectionBoundary>

            <SectionBoundary label="No se pudo cargar el análisis IA">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Análisis IA</CardTitle>
                  <p className="mt-1 text-sm font-normal text-muted-foreground">
                    Resumen, señales y siguiente mejor acción.
                  </p>
                </CardHeader>
                <CardContent>
                  <LeadAiPanel
                    leadId={lead.id as string}
                    aiEnabled={aiEnabled}
                    members={members}
                    briefing={briefing}
                    initialData={{
                      ai_summary: (lead.ai_summary as string | null) ?? null,
                      ai_suggested_next_step:
                        (lead.ai_suggested_next_step as string | null) ?? null,
                      ai_suggested_next_step_at:
                        (lead.ai_suggested_next_step_at as string | null) ?? null,
                      ai_temperature:
                        (lead.ai_temperature as 'hot' | 'warm' | 'cold' | null) ?? null,
                      ai_confidence: (lead.ai_confidence as number | null) ?? null,
                      ai_updated_at: (lead.ai_updated_at as string | null) ?? null,
                      ai_tags: (lead.ai_tags as string[] | null) ?? null,
                    }}
                  />
                </CardContent>
              </Card>
            </SectionBoundary>

            <SectionBoundary label="No se pudieron cargar los diagnósticos personalizados">
              <LeadDiagnosticsSection leadId={lead.id} />
            </SectionBoundary>
          </LeadTabPanel>
        </div>

        <aside className="contents lg:order-2 lg:block lg:min-w-0">
          <div className="contents lg:sticky lg:top-4 lg:flex lg:flex-col lg:gap-4">
            <div className="order-1 min-w-0">
              <SectionBoundary label="No se pudieron cargar las acciones rápidas">
                <LeadQuickActionsSection
                  lead={{
                    id: lead.id,
                    name: lead.name,
                    alias: lead.alias,
                    company: lead.company,
                    email: lead.email,
                    phone: lead.phone,
                    language: lead.language,
                    assigned_to: lead.assigned_to,
                  }}
                  senderName={user.name}
                  canEdit={canEdit}
                  openCallInitially={query?.feedback === 'call'}
                  openScheduleInitially={query?.feedback === 'schedule'}
                  defaultDurationMinutes={callSessionDuration ?? defaultDurationMinutes}
                  defaultCallOutcome={callSessionOutcome}
                  callSessionId={callSessionId}
                  aiEnabled={aiEnabled}
                  scheduleMembers={members}
                />
              </SectionBoundary>
            </div>

            <div className="order-3 min-w-0">
              <SectionBoundary label="No se pudo actualizar la calificación">
                <Card>
                  <CardHeader className="flex flex-wrap items-center justify-between gap-2 pb-3">
                    <CardTitle className="shrink-0 text-base">Calificación</CardTitle>
                    <div id="mom-test-score" className="max-w-full min-w-0" />
                  </CardHeader>
                  <CardContent className="pt-0">
                    <MomTestChecklist
                      leadId={lead.id as string}
                      canEdit={canEdit}
                      scoreSlotId="mom-test-score"
                      initialValues={{
                        real_problem: (lead.mom_test_real_problem as boolean | null) ?? null,
                        aware_problem: (lead.mom_test_aware_problem as boolean | null) ?? null,
                        tried_solutions: (lead.mom_test_tried_solutions as boolean | null) ?? null,
                        decision_power_or_budget:
                          (lead.mom_test_decision_power_or_budget as boolean | null) ?? null,
                        accessible: (lead.mom_test_accessible as boolean | null) ?? null,
                        comparing_other_companies:
                          (lead.mom_test_comparing_other_companies as boolean | null) ?? null,
                      }}
                    />
                  </CardContent>
                </Card>
              </SectionBoundary>
            </div>
          </div>
        </aside>
      </section>

      {user.role === 'owner' || user.role === 'admin' ? (
        <LeadDeleteDangerZone leadId={lead.id as string} leadName={displayName} />
      ) : null}
    </div>
  )
}
