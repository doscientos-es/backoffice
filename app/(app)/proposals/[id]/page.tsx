import {
  CircleCheck as CheckCircle2,
  Clock,
  Eye,
  FileText,
  Pencil,
  Presentation,
  XCircle,
} from 'lucide-react'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { BackLink } from '@/components/layout/back-link'
import { DetailGrid, DetailRow } from '@/components/layout/detail-grid'
import { PageHeader } from '@/components/layout/page-header'
import type { AttachmentItem } from '@/components/ui/attachment-section'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { CopySummaryButton } from '@/components/ui/copy-summary-button'
import { SectionBoundary } from '@/components/ui/error-boundary'
import { StatusBadge } from '@/components/ui/status-badge'
import { requirePagePermission } from '@/lib/auth'
import { hasCompleteFiscalData } from '@/lib/crm/conversion'
import { isAIEnabled } from '@/lib/env'
import type { DiscountType } from '@/lib/finance'
import { scopedLogger } from '@/lib/logger'
import { can } from '@/lib/permissions'
import { isProposalEditable } from '@/lib/proposals/items'
import { parseKeyPoints, toEditableKeyPoints, zipKeyPoints } from '@/lib/proposals/key-points'
import { parseMaintenanceOffer, selectedMaintenancePlan } from '@/lib/proposals/maintenance'
import { recurringAmount } from '@/lib/proposals/recurring'
import {
  type PaymentSchedule,
  parsePaymentPlan,
  parseScopeModules,
  paymentPlanForSchedule,
  paymentScheduleInput,
} from '@/lib/proposals/scope'
import { parseTimeline } from '@/lib/proposals/timeline'
import {
  getProposalViewStats,
  proposalHeat,
  type ProposalViewStats,
} from '@/lib/proposals/view-stats'
import { PROPOSAL_STATUS, type ProposalStatus } from '@/lib/status'
import { createServerClient } from '@/lib/supabase/server'
import { formatDate, formatEUR, relativeTime } from '@/lib/utils'

import { updateProposalPortalAccess } from '../actions'
import { ProposalCallChip } from '../proposal-call-chip'
import { CreateSubscriptionFromProposalButton } from './create-subscription-from-proposal-button'
import { ProposalMoreActions } from './delete-proposal-button'
import { type DeliveryNote, DeliveryNoteCard } from './delivery-note-card'
import { GenerateInvoiceButton } from './generate-invoice-button'
import { LinkProjectButton } from './link-project-button'
import { MarkAcceptedButton } from './mark-accepted-button'
import { type EditableItem, ProposalEditor } from './proposal-editor'
import { ProposalFollowUpAssistant } from './proposal-follow-up-assistant'
import { ProposalOverview } from './proposal-overview'
import { ProposalPaymentPlan } from './proposal-payment-plan'
import { ProposalSharingCard } from './proposal-sharing-card'
import { type ProposalSpec, ProposalSpecs } from './proposal-specs'
import { ReopenProposalButton } from './reopen-proposal-button'

type Surface = 'portal' | 'deck'

type ProposalViewRow = {
  id: string
  viewer_type: 'team' | 'client'
  viewed_at: string
  surface: Surface
  team_members: { name: string } | null
}

function ProposalSidebar({
  proposalId,
  leadId,
  leadPhone,
  clientId,
  aiEnabled,
  views,
  viewStats,
  awaitingReply,
}: {
  proposalId: string
  leadId: string | null
  /** Phone of the lead, used to turn the "call now" hint into a call action. */
  leadPhone: string | null
  clientId: string | null
  aiEnabled: boolean
  views: ProposalViewRow[]
  viewStats: ProposalViewStats
  awaitingReply: boolean
}) {
  // Only proposals still waiting for an answer deserve a call.
  const heat = awaitingReply ? proposalHeat(viewStats) : 'none'
  const callable = heat === 'hot' && leadId !== null && leadPhone !== null
  const viewsCardClass = `mx-4 mb-3 flex items-center gap-3 rounded-lg px-3 py-2.5 ${
    heat === 'hot'
      ? 'bg-warning/20 text-warning ring-1 ring-warning/50'
      : heat === 'warm'
        ? 'bg-warning/10 text-warning'
        : 'bg-muted/50 text-foreground'
  }`
  const viewsCardBody = (
    <>
      <Eye aria-hidden className="size-5 shrink-0" />
      <div className="min-w-0 text-sm">
        <p className="font-semibold">
          El cliente la ha abierto {viewStats.visits} {viewStats.visits === 1 ? 'vez' : 'veces'}
        </p>
        <p className="text-xs opacity-80">
          {callable
            ? 'Mucho interés: pulsa para llamar. '
            : heat === 'hot'
              ? 'Mucho interés: buen momento para llamar. '
              : null}
          {viewStats.lastViewAt ? `Última: ${relativeTime(viewStats.lastViewAt)}` : null}
        </p>
      </div>
    </>
  )

  return (
    <>
      {aiEnabled ? (
        <Card>
          <CardHeader>
            <CardTitle>Próximo paso comercial</CardTitle>
          </CardHeader>
          <CardContent>
            <ProposalFollowUpAssistant
              proposalId={proposalId}
              leadId={leadId}
              clientId={clientId}
            />
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Aperturas recientes</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {viewStats.visits > 0 ? (
            callable ? (
              <ProposalCallChip
                leadId={leadId}
                phone={leadPhone}
                title="Llamar al cliente"
                className={`${viewsCardClass} cursor-pointer transition-colors hover:bg-warning/30 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none`}
              >
                {viewsCardBody}
              </ProposalCallChip>
            ) : (
              <div className={viewsCardClass}>{viewsCardBody}</div>
            )
          ) : null}
          {views.length === 0 ? (
            <p className="px-6 py-4 text-sm text-muted-foreground">Aún no se ha abierto.</p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {views.map((view) => (
                <li
                  key={view.id}
                  className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <Badge variant={view.viewer_type === 'client' ? 'info' : 'neutral'}>
                      {view.viewer_type === 'client' ? 'Cliente' : 'Equipo'}
                    </Badge>
                    <Badge variant="outline">
                      {view.surface === 'deck' ? (
                        <>
                          <Presentation aria-hidden /> Presentación
                        </>
                      ) : (
                        <>
                          <FileText aria-hidden /> Propuesta
                        </>
                      )}
                    </Badge>
                    <span className="truncate text-muted-foreground">
                      {view.viewer_type === 'team'
                        ? (view.team_members?.name ?? 'Miembro')
                        : 'Apertura externa'}
                    </span>
                  </div>
                  <time
                    dateTime={view.viewed_at}
                    className="shrink-0 text-xs text-muted-foreground tabular-nums"
                  >
                    {new Date(view.viewed_at).toLocaleString('es-ES', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      timeZone: 'Europe/Madrid',
                    })}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  )
}

export const dynamic = 'force-dynamic'

const log = scopedLogger('proposals.detail')

export default async function ProposalDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ ai_draft?: string; mode?: string }>
}) {
  const { id } = await params
  const { ai_draft, mode } = await searchParams
  const user = await requirePagePermission('proposals.read')
  const canSeePrices = can(user.role, 'proposals.prices')
  const canEditProposal = can(user.role, 'proposals.write')
  const supabase = await createServerClient()

  const { data: proposal, error: proposalError } = await supabase
    .from('proposals')
    .select(
      'id, number, title, client_capacity, status, delivered_at, client_id, lead_id, project_id, version, payment_plan, payment_schedule, valid_until, notes, demo_url, context_markdown, problems, solutions, terms, scope_modules, timeline, development_approach, deliverables, acceptance_criteria, change_management_terms, legal_terms, maintenance_selected_plan_id, portal_token, is_client_visible, portal_password_hash, sent_at, viewed_at, responded_at, created_at, clients(id, name, nif, billing_address_street, email, phone, contact_person), leads(id, name, company, email, phone), projects(id, name)',
    )
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle()

  if (proposalError) {
    log.error({ proposalId: id, err: proposalError }, 'could not load proposal')
    throw new Error('No se pudo cargar la propuesta', { cause: proposalError })
  }
  if (!proposal) notFound()

  const [{ data: priceSummary }, { data: items }] = await Promise.all([
    canSeePrices
      ? supabase
          .from('proposal_prices')
          .select(
            'subtotal, tax_amount, total, maintenance_options, payment_terms, discount_type, discount_value, discount_reason',
          )
          .eq('proposal_id', id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    canSeePrices
      ? supabase
          .from('proposal_items')
          .select(
            'id, position, description, quantity, unit_price, vat_rate, subtotal, billing_cycle, discount_percent, discount_reason',
          )
          .eq('proposal_id', id)
          .order('position')
      : Promise.resolve({ data: [] }),
  ])

  // Page-level opens (one row per visit). Slide-level rows are excluded.
  const { data: views } = await supabase
    .from('proposal_view_events')
    .select('id, viewer_type, viewed_at, surface, team_members(name)')
    .eq('proposal_id', id)
    .is('session_id', null)
    .order('viewed_at', { ascending: false })
    .limit(10)

  const clientViewStats = (await getProposalViewStats(supabase, [id])).get(id) ?? {
    visits: 0,
    lastViewAt: null,
  }

  // Latest CLIENT open per surface — drives the check + date on each share row.
  // Team previews never set this; they show up in the history list below.
  const [{ data: lastPortalView }, { data: lastDeckView }] = await Promise.all([
    supabase
      .from('proposal_view_events')
      .select('viewed_at')
      .eq('proposal_id', id)
      .eq('viewer_type', 'client')
      .eq('surface', 'portal')
      .is('session_id', null)
      .order('viewed_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('proposal_view_events')
      .select('viewed_at')
      .eq('proposal_id', id)
      .eq('viewer_type', 'client')
      .eq('surface', 'deck')
      .is('session_id', null)
      .order('viewed_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])

  const { data: specs } = await supabase
    .from('proposal_specs')
    .select('id, title, body_markdown, is_client_visible, portal_token, updated_at, version')
    .eq('proposal_id', id)
    .order('created_at', { ascending: true })

  const { data: attachments } = await supabase
    .from('attachments')
    .select('id, name, mime_type, size_bytes, created_at, source, drive_file_id, web_view_link')
    .eq('proposal_id', id)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
  const { data: latestAcceptance } =
    proposal.status === 'accepted' && proposal.responded_at
      ? await supabase
          .from('proposal_acceptances')
          .select('signer_name, signer_role, accepted_at, document_hash')
          .eq('proposal_id', id)
          .eq('accepted_at', proposal.responded_at as string)
          .limit(1)
          .maybeSingle()
      : { data: null }
  const { data: acceptanceHistory } =
    (user.role === 'owner' || user.role === 'admin') && canSeePrices
      ? await supabase
          .from('proposal_acceptances')
          .select('id, accepted_at, signer_name')
          .eq('proposal_id', id)
          .order('accepted_at', { ascending: false })
      : { data: [] }
  const { data: revisions } =
    (user.role === 'owner' || user.role === 'admin') && canSeePrices
      ? await supabase
          .from('proposal_revisions')
          .select('id, revision_number, archived_at')
          .eq('proposal_id', id)
          .order('revision_number', { ascending: false })
      : { data: [] }
  const { data: latestDeliveryNote } = await supabase
    .from('delivery_acceptances')
    .select(
      'id, version, status, portal_token, sent_at, first_viewed_at, accepted_at, accepted_by_name, accepted_by_role, document_hash',
    )
    .eq('proposal_id', id)
    .order('version', { ascending: false })
    .limit(1)
    .maybeSingle()
  const deliveryNote =
    latestDeliveryNote && latestDeliveryNote.status !== 'cancelled'
      ? (latestDeliveryNote as DeliveryNote)
      : null
  const deliveredAt = (proposal.delivered_at as string | null) ?? null

  const { data: availableProjects } = await supabase
    .from('projects')
    .select('id, name')
    .eq('lead_id', proposal.lead_id)
    .is('deleted_at', null)
    .order('name')

  const [{ data: teamMembers }, { data: proposalTeam }] = await Promise.all([
    supabase
      .from('team_members')
      .select('id, name, job_title, avatar_url, github_handle')
      .is('deleted_at', null)
      .order('name'),
    supabase
      .from('proposal_team_members')
      .select('member_id, position')
      .eq('proposal_id', id)
      .order('position'),
  ])

  // Deposit payments made from the proposal portal
  const { data: depositPayments } = await supabase
    .from('invoice_payments')
    .select('id, amount, status, confirmed_at, created_at, invoice_id')
    .eq('proposal_id', id)
    .order('created_at', { ascending: false })

  const { data: milestonePayments } = await supabase
    .from('invoice_payments')
    .select('proposal_payment_plan_item_id, amount, status')
    .eq('proposal_id', id)
    .not('proposal_payment_plan_item_id', 'is', null)

  const { data: paymentPlanInvoices } = await supabase
    .from('invoices')
    .select(
      'id, full_number, status, total, proposal_payment_plan_item_id, invoice_payments(amount,status)',
    )
    .eq('proposal_id', id)
    .is('deleted_at', null)
    .not('proposal_payment_plan_item_id', 'is', null)
    .order('created_at', { ascending: true })

  const client = (
    proposal as unknown as {
      clients: {
        id: string
        name: string
        nif: string | null
        billing_address_street: string | null
        email: string | null
        phone: string | null
        contact_person: string | null
      } | null
    }
  ).clients
  const lead = (
    proposal as unknown as {
      leads: {
        id: string
        name: string
        company: string | null
        email: string | null
        phone: string | null
      } | null
    }
  ).leads
  const project = (proposal as unknown as { projects: { id: string; name: string } | null })
    .projects
  const recipientEmail = client?.email ?? lead?.email ?? null

  const status = proposal.status as ProposalStatus
  const needsFiscal = !client || !hasCompleteFiscalData(client)
  const fiscalPrefill = client
    ? {
        name: client.name ?? '',
        nif: client.nif ?? '',
        billing_address: client.billing_address_street ?? '',
        contact_person: client.contact_person ?? '',
        email: client.email ?? '',
        phone: client.phone ?? '',
      }
    : {
        name: lead?.company ?? lead?.name ?? '',
        nif: '',
        billing_address: '',
        contact_person: lead?.name ?? '',
        email: lead?.email ?? '',
        phone: lead?.phone ?? '',
      }
  const locked = !isProposalEditable(status)
  const editing = canEditProposal && !locked && (mode === 'edit' || ai_draft === '1')
  const configuredPaymentPlan = parsePaymentPlan(proposal.payment_plan)
  const paymentSchedule = paymentScheduleInput.safeParse(proposal.payment_schedule)
  const paymentPlan =
    configuredPaymentPlan.length > 0
      ? configuredPaymentPlan
      : paymentSchedule.success
        ? paymentPlanForSchedule(paymentSchedule.data)
        : []
  // Drafts authored against a lead never receive a series number until the
  // first transition to `sent` (see `sendPreviewLink`). The header falls back
  // to a human label so the page never renders `null` in the title.
  const proposalNumber = (proposal.number as string | null) ?? 'Borrador'
  const recipientName = client?.name ?? lead?.name ?? 'Sin destinatario'

  const editableItems: EditableItem[] = ((items ?? []) as unknown as EditableItem[]).map((it) => ({
    id: it.id,
    description: it.description,
    quantity: Number(it.quantity) || 0,
    unit_price: Number(it.unit_price) || 0,
    vat_rate: Number(it.vat_rate) || 0,
    billing_cycle: it.billing_cycle ?? 'none',
    discount_percent: Number(it.discount_percent) || 0,
    discount_reason: it.discount_reason ?? null,
  }))

  const viewRows = (views ?? []) as unknown as ProposalViewRow[]

  const token = proposal.portal_token as string | null
  const portalViewedAt = (lastPortalView?.viewed_at as string | null) ?? null
  const deckViewedAt = (lastDeckView?.viewed_at as string | null) ?? null
  const selectedTeamIds = ((proposalTeam ?? []) as Array<{ member_id: string }>).map(
    (member) => member.member_id,
  )
  const visibleTeam = (
    (teamMembers ?? []) as Array<{
      id: string
      name: string
      job_title: string | null
    }>
  ).filter((member) => selectedTeamIds.includes(member.id))
  const proposalAttachments = (attachments ?? []) as AttachmentItem[]
  const maintenanceOffer = parseMaintenanceOffer(priceSummary?.maintenance_options)
  const selectedMaintenance = selectedMaintenancePlan(
    maintenanceOffer,
    (proposal.maintenance_selected_plan_id as string | null) ?? null,
  )
  const proposalTotal = Number(priceSummary?.total ?? 0)
  const { data: maintenanceSubscription } =
    status === 'accepted' && selectedMaintenance && proposal.client_id
      ? await supabase
          .from('subscriptions')
          .select('id')
          .eq('proposal_id', id)
          .is('deleted_at', null)
          .maybeSingle()
      : { data: null }

  return (
    <div className="flex min-w-0 flex-col gap-3 sm:gap-5">
      <PageHeader
        title={proposal.title as string}
        titleClassName="text-pretty"
        description={
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {client ? (
              <Link
                href={`/clients/${client.id}`}
                className="hover:text-foreground hover:underline"
              >
                {recipientName}
              </Link>
            ) : lead ? (
              <Link href={`/leads/${lead.id}`} className="hover:text-foreground hover:underline">
                {recipientName}
              </Link>
            ) : (
              recipientName
            )}
            <span aria-hidden>·</span>
            <span className="text-xs tabular-nums">{proposalNumber}</span>
            <StatusBadge meta={PROPOSAL_STATUS} value={status} />
            {deliveredAt ? <Badge variant="success">Terminada</Badge> : null}
          </div>
        }
        back={<BackLink href="/proposals" label="Volver a propuestas" />}
        actions={
          <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto sm:justify-end">
            <CopySummaryButton
              lines={(() => {
                const parts: string[] = []
                parts.push(`📋 ${proposalNumber} — ${proposal.title as string}`)
                parts.push(
                  [
                    client ? `Cliente: ${client.name}` : lead ? `Lead: ${lead.name}` : null,
                    `Estado: ${PROPOSAL_STATUS[status]?.label ?? status}`,
                    canSeePrices && proposalTotal > 0 && `Total: ${formatEUR(proposalTotal)}`,
                  ]
                    .filter(Boolean)
                    .join(' · '),
                )
                return parts
              })()}
              urlPath={`/proposals/${id}`}
              className="size-10 sm:size-9"
            />
            {!locked && canEditProposal ? (
              <Button variant="outline" size="sm" className="h-10 sm:h-9" asChild>
                <Link href={editing ? `/proposals/${id}` : `/proposals/${id}?mode=edit`}>
                  <Pencil aria-hidden />
                  {editing ? 'Ver' : 'Editar'}
                </Link>
              </Button>
            ) : null}
            {editing ? <div id="proposal-editor-actions" className="contents" /> : null}
            {!editing ? (
              <>
                {status === 'accepted' && canEditProposal ? (
                  needsFiscal ? (
                    <MarkAcceptedButton
                      proposalId={id}
                      needsFiscal={needsFiscal}
                      fiscalPrefill={fiscalPrefill}
                      alreadyAccepted
                    />
                  ) : (
                    <GenerateInvoiceButton
                      proposalId={id}
                      canGenerateInvoice={can(user.role, 'finance.write')}
                      paymentPlan={paymentPlan}
                    />
                  )
                ) : status !== 'rejected' && canEditProposal ? (
                  <MarkAcceptedButton
                    proposalId={id}
                    needsFiscal={needsFiscal}
                    fiscalPrefill={fiscalPrefill}
                  />
                ) : null}
                {status === 'accepted' && !deliveredAt && canEditProposal ? (
                  <ReopenProposalButton proposalId={id} />
                ) : null}
                {canEditProposal ? (
                  <ProposalMoreActions
                    proposalId={id}
                    canReject={['sent', 'viewed', 'expired'].includes(status)}
                  />
                ) : null}
              </>
            ) : null}
          </div>
        }
      />

      {editing ? (
        <SectionBoundary label="No se pudo cargar el editor de la propuesta">
          <ProposalEditor
            key={proposal.version as number}
            id={id}
            initialVersion={Number(proposal.version)}
            initialTitle={proposal.title as string}
            initialClientCapacity={proposal.client_capacity as 'business' | 'consumer' | null}
            initialValidUntil={(proposal.valid_until as string | null) ?? null}
            initialNotes={(proposal.notes as string | null) ?? null}
            initialDemoUrl={(proposal.demo_url as string | null) ?? null}
            initialContextMarkdown={(proposal.context_markdown as string | null) ?? null}
            initialProblems={toEditableKeyPoints(parseKeyPoints(proposal.problems))}
            initialSolutions={toEditableKeyPoints(parseKeyPoints(proposal.solutions))}
            initialTerms={(proposal.terms as string | null) ?? null}
            initialScopeModules={parseScopeModules(proposal.scope_modules)}
            initialTimeline={parseTimeline(proposal.timeline)}
            initialDevelopmentApproach={(proposal.development_approach as string | null) ?? null}
            initialDeliverables={(proposal.deliverables as string | null) ?? null}
            initialAcceptanceCriteria={(proposal.acceptance_criteria as string | null) ?? null}
            initialPaymentSchedule={(proposal.payment_schedule as PaymentSchedule | null) ?? null}
            initialPaymentPlan={paymentPlan}
            initialPaymentTerms={(priceSummary?.payment_terms as string | null) ?? null}
            initialChangeManagementTerms={
              (proposal.change_management_terms as string | null) ?? null
            }
            initialLegalTerms={(proposal.legal_terms as string | null) ?? null}
            initialMaintenanceOptions={parseMaintenanceOffer(priceSummary?.maintenance_options)}
            teamMembers={(teamMembers ?? []) as Parameters<typeof ProposalEditor>[0]['teamMembers']}
            initialTeamMemberIds={selectedTeamIds}
            initialItems={editableItems}
            initialDiscountType={
              (priceSummary?.discount_type as DiscountType | undefined) ?? 'none'
            }
            initialDiscountValue={Number(priceSummary?.discount_value ?? 0)}
            initialDiscountReason={(priceSummary?.discount_reason as string | null) ?? null}
            initialCreatedAt={(proposal.created_at as string | null) ?? null}
            initialAttachments={proposalAttachments}
            aiEnabled={isAIEnabled()}
            leadId={lead?.id ?? null}
            autoGenerateDraft={ai_draft === '1'}
            locked={locked}
          />
        </SectionBoundary>
      ) : (
        <ProposalOverview
          canSeePrices={canSeePrices}
          subtotal={Number(priceSummary?.subtotal ?? 0)}
          taxAmount={Number(priceSummary?.tax_amount ?? 0)}
          total={proposalTotal}
          discountType={(priceSummary?.discount_type as DiscountType | undefined) ?? 'none'}
          discountValue={Number(priceSummary?.discount_value ?? 0)}
          discountReason={(priceSummary?.discount_reason as string | null) ?? null}
          validUntil={(proposal.valid_until as string | null) ?? null}
          paymentPlan={paymentPlan}
          paymentTerms={(priceSummary?.payment_terms as string | null) ?? null}
          items={((items ?? []) as Parameters<typeof ProposalOverview>[0]['items']).map((item) => ({
            ...item,
            quantity: Number(item.quantity),
            unit_price: Number(item.unit_price),
            vat_rate: Number(item.vat_rate),
            subtotal: Number(item.subtotal),
          }))}
          scopeModules={parseScopeModules(proposal.scope_modules)}
          timelineData={{
            items: parseTimeline(proposal.timeline),
            proposalId: id,
            proposalTitle: proposal.title as string,
          }}
          developmentApproach={(proposal.development_approach as string | null) ?? null}
          contextMarkdown={(proposal.context_markdown as string | null) ?? null}
          problemSolutionPairs={zipKeyPoints(
            parseKeyPoints(proposal.problems),
            parseKeyPoints(proposal.solutions),
          )}
          deliverables={(proposal.deliverables as string | null) ?? null}
          acceptanceCriteria={(proposal.acceptance_criteria as string | null) ?? null}
          notes={(proposal.notes as string | null) ?? null}
          terms={(proposal.terms as string | null) ?? null}
          changeManagementTerms={(proposal.change_management_terms as string | null) ?? null}
          legalTerms={(proposal.legal_terms as string | null) ?? null}
          maintenanceOffer={canSeePrices && priceSummary ? maintenanceOffer : null}
          attachments={proposalAttachments}
          team={visibleTeam}
          mainContent={
            <>
              {status === 'accepted' ? (
                <>
                  <DeliveryNoteCard
                    proposalId={id}
                    note={deliveryNote}
                    hasMaintenance={Boolean(selectedMaintenance)}
                    canEdit={can(user.role, 'projects.write')}
                  />
                  {can(user.role, 'finance.write') &&
                  selectedMaintenance &&
                  !maintenanceSubscription ? (
                    <CreateSubscriptionFromProposalButton
                      proposalId={id}
                      planName={selectedMaintenance.name}
                      cycleLabel={
                        maintenanceOffer.billing_cycle === 'monthly'
                          ? 'mes'
                          : maintenanceOffer.billing_cycle === 'quarterly'
                            ? 'trimestre'
                            : 'año'
                      }
                      amount={recurringAmount(
                        selectedMaintenance.monthly_price,
                        maintenanceOffer.billing_cycle,
                      )}
                    />
                  ) : null}
                  {canSeePrices ? (
                    <ProposalPaymentPlan
                      proposalId={id}
                      initialPlan={paymentPlan}
                      initialVersion={Number(proposal.version)}
                      total={proposalTotal}
                      canEdit={can(user.role, 'finance.write')}
                      invoices={(
                        (paymentPlanInvoices ?? []) as Array<Record<string, unknown>>
                      ).flatMap((invoice) => {
                        const planItemId = invoice.proposal_payment_plan_item_id as string | null
                        if (!planItemId) return []
                        return [
                          {
                            id: invoice.id as string,
                            planItemId,
                            number: (invoice.full_number as string | null) ?? 'Borrador',
                            status: invoice.status as string,
                            total: Number(invoice.total ?? 0),
                            paid: (
                              (invoice.invoice_payments as Array<{
                                amount: number
                                status: string
                              }> | null) ?? []
                            )
                              .filter((payment) => payment.status === 'confirmed')
                              .reduce((sum, payment) => sum + Number(payment.amount ?? 0), 0),
                          },
                        ]
                      })}
                      externalPayments={(milestonePayments ?? [])
                        .filter(
                          (payment) =>
                            payment.status === 'confirmed' && payment.proposal_payment_plan_item_id,
                        )
                        .map((payment) => ({
                          planItemId: payment.proposal_payment_plan_item_id as string,
                          amount: Number(payment.amount ?? 0),
                        }))}
                    />
                  ) : null}
                </>
              ) : null}

              <SectionBoundary label="No se pudo cargar la documentación técnica">
                <Card>
                  <CardHeader>
                    <CardTitle>Documentación técnica</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ProposalSpecs
                      proposalId={id}
                      specs={((specs ?? []) as unknown as ProposalSpec[]).map((s) => ({
                        id: s.id,
                        title: s.title,
                        body_markdown: s.body_markdown,
                        is_client_visible: s.is_client_visible,
                        portal_token: s.portal_token,
                        updated_at: s.updated_at,
                        version: s.version,
                      }))}
                      aiEnabled={isAIEnabled()}
                      locked={locked}
                    />
                  </CardContent>
                </Card>
              </SectionBoundary>

              {depositPayments && depositPayments.length > 0 ? (
                <Card>
                  <CardHeader>
                    <CardTitle>Señal / Pagos de reserva</CardTitle>
                  </CardHeader>
                  <CardContent className="px-0">
                    <ul className="divide-y divide-border text-sm">
                      {depositPayments.map((p) => {
                        const pStatus = p.status as string
                        const icon =
                          pStatus === 'confirmed' ? (
                            <CheckCircle2 className="size-4 text-emerald-600" />
                          ) : pStatus === 'failed' ? (
                            <XCircle className="size-4 text-red-500" />
                          ) : (
                            <Clock className="size-4 text-amber-500" />
                          )
                        return (
                          <li
                            key={p.id as string}
                            className="flex items-center justify-between gap-3 px-6 py-3"
                          >
                            <div className="flex items-center gap-2">
                              {icon}
                              <span className="font-medium tabular-nums">
                                {formatEUR(Number(p.amount))}
                              </span>
                              <Badge
                                variant={
                                  pStatus === 'confirmed'
                                    ? 'success'
                                    : pStatus === 'failed'
                                      ? 'danger'
                                      : 'warning'
                                }
                              >
                                {pStatus === 'confirmed'
                                  ? 'Confirmado'
                                  : pStatus === 'failed'
                                    ? 'Fallido'
                                    : 'Pendiente'}
                              </Badge>
                              {p.confirmed_at && (
                                <span className="text-xs text-muted-foreground">
                                  {formatDate(p.confirmed_at as string)}
                                </span>
                              )}
                            </div>
                            {p.invoice_id && (
                              <Link
                                href={`/invoices/${p.invoice_id}`}
                                className="text-xs text-primary hover:underline"
                              >
                                Ver factura →
                              </Link>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  </CardContent>
                </Card>
              ) : null}
            </>
          }
          sidebarTop={
            <>
              <Card className="min-w-0">
                <CardHeader>
                  <CardTitle>Información</CardTitle>
                </CardHeader>
                <CardContent>
                  <DetailGrid>
                    <DetailRow label="Estado">
                      <StatusBadge meta={PROPOSAL_STATUS} value={status} />
                    </DetailRow>
                    <DetailRow label={client ? 'Cliente' : 'Lead'}>
                      {client ? (
                        <Link href={`/clients/${client.id}`} className="hover:underline">
                          {client.name}
                        </Link>
                      ) : lead ? (
                        <Link href={`/leads/${lead.id}`} className="hover:underline">
                          {lead.company ? `${lead.name} · ${lead.company}` : lead.name}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </DetailRow>
                    <DetailRow label="Proyecto">
                      <LinkProjectButton
                        proposalId={id}
                        currentProject={project}
                        availableProjects={
                          (availableProjects ?? []) as { id: string; name: string }[]
                        }
                      />
                    </DetailRow>
                    <DetailRow label="Enviada">
                      {formatDate(proposal.sent_at as string | null)}
                    </DetailRow>
                    <DetailRow label="Vista">
                      {formatDate(proposal.viewed_at as string | null)}
                    </DetailRow>
                    <DetailRow label="Respondida">
                      {formatDate(proposal.responded_at as string | null)}
                    </DetailRow>
                    {deliveredAt ? (
                      <DetailRow label="Entregada">{formatDate(deliveredAt)}</DetailRow>
                    ) : null}
                    {status === 'accepted' && latestAcceptance ? (
                      <>
                        <DetailRow label="Firmada por">
                          {`${latestAcceptance.signer_name as string}${latestAcceptance.signer_role ? ` · ${latestAcceptance.signer_role as string}` : ''}`}
                        </DetailRow>
                        <DetailRow label="Huella del documento">
                          <span className="font-mono text-xs">
                            {latestAcceptance.document_hash as string}
                          </span>
                        </DetailRow>
                      </>
                    ) : null}
                  </DetailGrid>
                </CardContent>
              </Card>
              {token && revisions && revisions.length > 0 ? (
                <Card className="min-w-0">
                  <CardHeader>
                    <CardTitle>Versiones de la propuesta</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="mb-3 text-sm">
                      Versión actual: {Number(revisions[0]?.revision_number ?? 0) + 1}
                    </p>
                    <ul className="space-y-3 text-sm">
                      {revisions.map((revision) => (
                        <li key={revision.id as string} className="flex flex-col gap-1">
                          <span>
                            Versión {revision.revision_number as number} ·{' '}
                            {formatDate(revision.archived_at as string)}
                          </span>
                          <a
                            className="text-primary hover:underline"
                            href={`/p/proposal/${token}/pdf?revision=${revision.id as string}`}
                          >
                            Consultar versión guardada
                          </a>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-3 text-xs text-muted-foreground">
                      PDF reconstruido con los datos guardados al reabrir, no una copia original.
                    </p>
                  </CardContent>
                </Card>
              ) : null}
              {token && acceptanceHistory && acceptanceHistory.length > 0 ? (
                <Card className="min-w-0">
                  <CardHeader>
                    <CardTitle>Aceptaciones electrónicas</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="mb-3 text-xs text-muted-foreground">
                      PDFs reconstruidos a partir de la evidencia guardada, no copias originales.
                    </p>
                    <ul className="space-y-3 text-sm">
                      {acceptanceHistory.map((acceptance) => (
                        <li key={acceptance.id as string} className="flex flex-col gap-1">
                          <span>
                            {acceptance.signer_name as string} ·{' '}
                            {formatDate(acceptance.accepted_at as string)}
                          </span>
                          <a
                            className="text-primary hover:underline"
                            href={`/p/proposal/${token}/pdf?acceptance=${acceptance.id as string}`}
                          >
                            Consultar aceptación guardada
                          </a>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              ) : null}
              <ProposalSharingCard
                id={id}
                title={proposal.title as string}
                token={token}
                portalViewedAt={portalViewedAt}
                deckViewedAt={deckViewedAt}
                status={status}
                validUntil={(proposal.valid_until as string | null) ?? null}
                isDraft={status === 'draft'}
                locked={status === 'accepted' || status === 'rejected'}
                visible={(proposal.is_client_visible as boolean | null) ?? true}
                hasPassword={Boolean(proposal.portal_password_hash)}
                recipientEmail={recipientEmail}
                alreadySent={Boolean(proposal.sent_at)}
                accessAction={updateProposalPortalAccess}
              />
            </>
          }
          sidebar={
            <ProposalSidebar
              proposalId={id}
              leadId={lead?.id ?? null}
              leadPhone={lead?.phone ?? null}
              clientId={client?.id ?? null}
              aiEnabled={isAIEnabled() && ['sent', 'viewed'].includes(status)}
              views={viewRows}
              viewStats={clientViewStats}
              awaitingReply={['sent', 'viewed'].includes(status)}
            />
          }
        />
      )}
    </div>
  )
}
