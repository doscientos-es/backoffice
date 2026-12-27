import { CircleCheck as CheckCircle2, XCircle } from 'lucide-react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PortalPasswordGate } from '@/components/portal/password-gate'
import { TimelineChart } from '@/components/proposals/timeline-chart'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Markdown } from '@/components/ui/markdown'
import { formatAddress } from '@/lib/address'
import { getCurrentUser } from '@/lib/auth'
import { externalAppUrl } from '@/lib/email/app-url'
import { publicEnv } from '@/lib/env'
import { computeLineSubtotal, computeProposalTotals, type DiscountType } from '@/lib/finance'
import { scopedLogger } from '@/lib/logger'
import { isPortalUnlocked } from '@/lib/portal/access'
import { formatPortalDate, formatPortalEUR, resolvePortalLanguage } from '@/lib/portal/language'
import {
  COUNTERSIGNATURE_SELECT,
  providerIssueDate,
  readAcceptanceDrawings,
  readProviderCountersignature,
} from '@/lib/proposals/acceptance-signatures'
import { parseKeyPoints } from '@/lib/proposals/key-points'
import { parseMaintenanceOffer } from '@/lib/proposals/maintenance'
import { effectiveProposalTerms } from '@/lib/proposals/proposal-acceptance'
import { ensureCalendarYearProration, recurringPaymentTerms } from '@/lib/proposals/recurring'
import {
  effectivePaymentPlan,
  type PaymentSchedule,
  parseScopeModules,
  paymentInitialPercentage,
} from '@/lib/proposals/scope'
import { parseTimeline } from '@/lib/proposals/timeline'
import type { ProposalStatus } from '@/lib/status'
import { createAdminClient } from '@/lib/supabase/admin'

import type { AcceptedSignaturesData } from './_components/accepted-signatures'
import { DecisionBrief } from './_components/decision-brief'
import { DecisionSummary } from './_components/decision-summary'
import { DemoLink } from './_components/demo-link'
import { DocumentHeader, RecipientBlock } from './_components/document-header'
import { LineItems } from './_components/line-items'
import { NextSteps } from './_components/next-steps'
import { PresentationCard } from './_components/presentation-card'
import { PricingSummary } from './_components/pricing-summary'
import { PROPOSAL_SURFACE_CLASS } from './_components/primitives'
import { EngagementTracker, type NavItem, SectionNav } from './_components/respond-controls'
import { ResponseArea } from './_components/response-area'
import { DevelopmentApproachSection, ScopeSection } from './_components/scope-section'
import { TeamSection } from './_components/team-section'
import { NotesSection, SpecsSection, TermsSection } from './_components/terms-section'
import { VisibleProposalOpen } from './_components/visible-proposal-open'
import { ProposalWhatsAppWidget } from './_components/whatsapp-widget'
import { getPortalCopy, getStatusLabel, makeTr } from './_lib/i18n'
import { loadProposalData } from './_lib/load-proposal-data'
import { resolveRecipientLogo } from './_lib/recipient-logo'
import { daysUntilExpiry } from './_lib/summary'
import { trackProposalView } from './_lib/track-view'
import type { ProposalItem, ProposalSpec } from './_lib/types'
import { unlockProposalPortal } from './actions'
import { PortalKeyPointsList, PortalNarrativeBlock } from './narrative'
import { ProposalActions } from './proposal-actions'
import { ProposalMaintenanceOptions } from './proposal-maintenance-options'

const log = scopedLogger('portal.proposal')

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Propuesta · doscientos',
  robots: { index: false, follow: false },
}

export default async function PortalProposalPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{
    success?: string
    error?: string
    lang?: string
    view?: string
    preview?: string
    firma?: string
  }>
}) {
  const { token } = await params
  const { success, error, lang, view, preview, firma } = await searchParams
  const admin = createAdminClient()

  // Auth and proposal lookup are independent, so run them together. Auth decides
  // whether team members can preview drafts.
  const [auth, { data: proposal, error: proposalError }] = await Promise.all([
    getCurrentUser(),
    admin
      .from('proposals')
      .select(
        '*, clients(name, nif, billing_address_street, billing_address_zip, billing_address_city, billing_address_province, billing_address_country, email, phone, contact_person, logo_url, lead_id, leads(language)), leads(name, email, phone, company, language)',
      )
      .eq('portal_token', token)
      .is('deleted_at', null)
      .maybeSingle(),
  ])
  const isTeam = auth.ok

  // Drafts are only accessible to authenticated team members.
  if (proposalError) {
    log.error({ err: proposalError }, 'portal_proposal_lookup_failed')
    notFound()
  }
  if (!proposal) {
    log.error({ token }, 'portal_proposal_not_found — query returned null')
    notFound()
  }
  if (preview === '1' && !isTeam) notFound()
  if (proposal.status === 'draft' && !isTeam) {
    log.warn({ proposalId: proposal.id, status: proposal.status }, 'portal_draft_blocked_non_team')
    notFound()
  }

  const isDraft = proposal.status === 'draft'
  const portalLanguage = resolvePortalLanguage(
    (proposal.leads as { language?: string | null } | null)?.language ??
      (proposal.clients as { leads?: { language?: string | null } | null } | null)?.leads?.language,
    lang,
  )
  const copy = getPortalCopy(portalLanguage)
  const tr = makeTr(portalLanguage)

  // Client-facing access gate: hidden proposals 404 and password-protected
  // ones show the unlock form until the visitor presents a valid cookie. Team
  // members can preview, but the explicit signature handoff uses client access.
  if (!isTeam || firma === '1') {
    if ((proposal.is_client_visible as boolean | null) === false) {
      log.warn({ proposalId: proposal.id }, 'portal_proposal_hidden_from_client')
      notFound()
    }
    const unlocked = await isPortalUnlocked(
      token,
      (proposal.portal_password_hash as string | null) ?? null,
    )
    if (!unlocked) {
      return (
        <PortalPasswordGate token={token} action={unlockProposalPortal} language={portalLanguage} />
      )
    }
  }

  const {
    items,
    specs,
    settings,
    payments: proposalPayments,
    depositInvoice,
    contact,
    team,
  } = await loadProposalData(proposal)

  if (!isDraft && isTeam) {
    await trackProposalView({ proposal, isTeam, teamMemberId: auth.user.id })
  }
  const visibleOpen =
    !isDraft && !isTeam ? <VisibleProposalOpen token={token} surface="portal" /> : null

  const client = (
    proposal as unknown as {
      clients: {
        name: string
        nif: string | null
        billing_address_street: string | null
        billing_address_zip: string | null
        billing_address_city: string | null
        billing_address_province: string | null
        billing_address_country: string | null
        email: string | null
        phone: string | null
        contact_person: string | null
        logo_url: string | null
      } | null
    }
  ).clients
  const lead = (
    proposal as unknown as {
      leads: {
        name: string
        email: string | null
        phone: string | null
        company: string | null
      } | null
    }
  ).leads
  const recipientLogo = await resolveRecipientLogo(
    admin,
    client?.logo_url ?? null,
    client ? null : ((proposal.lead_id as string | null) ?? null),
  )
  const storedStatus = proposal.status as ProposalStatus
  const responded = storedStatus === 'accepted' || storedStatus === 'rejected'
  const validUntil = (proposal.valid_until as string | null) ?? null
  const daysLeft = daysUntilExpiry(validUntil)
  // The accept actions refuse a proposal past its date even if the stored status
  // has not been flipped to `expired` yet, so the page must not offer it either.
  const expired =
    !responded && storedStatus !== 'draft' && (storedStatus === 'expired' || (daysLeft ?? 0) < 0)
  const status: ProposalStatus = expired ? 'expired' : storedStatus
  const statusLabel = getStatusLabel(portalLanguage, status)

  // The lead branch always asks for fiscal data (no `clients` row exists yet).
  // The client branch only asks when the legal minimum (name + NIF + billing
  // address) is missing — typically a placeholder client created by the
  // back-office for prospects that never went through onboarding.
  const clientBillingAddress = client
    ? formatAddress({
        street: client.billing_address_street,
        zip: client.billing_address_zip,
        city: client.billing_address_city,
        province: client.billing_address_province,
        country: client.billing_address_country,
      })
    : ''
  const needsFiscal = !client?.nif?.trim() || !clientBillingAddress || !client.name?.trim()
  const fiscalPrefill = client
    ? {
        name: client.name ?? '',
        nif: client.nif ?? '',
        billing_address: clientBillingAddress,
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
  const recipientName = client?.name ?? lead?.company ?? lead?.name ?? '—'
  const proposalNumber = (proposal.number as string | null) ?? 'Borrador'
  const rawItems = (items ?? []) as unknown as ProposalItem[]
  const baseItems =
    proposal.status === 'accepted'
      ? rawItems
      : (ensureCalendarYearProration(
          rawItems,
          (proposal.created_at as string | null) ?? null,
        ) as ProposalItem[])
  const displayBaseItems = baseItems.map((item) => ({
    ...item,
    subtotal: computeLineSubtotal(item),
  }))
  const safeSpecs = (specs ?? []) as unknown as ProposalSpec[]
  const contextMarkdown = ((proposal.context_markdown as string | null) ?? '').trim()
  const problems = parseKeyPoints(proposal.problems)
  const solutions = parseKeyPoints(proposal.solutions)
  const terms = (proposal.terms as string | null) ?? null
  const legalTerms = (proposal.legal_terms as string | null) ?? null
  const contractualAnnex = effectiveProposalTerms(terms, legalTerms, portalLanguage)
  const scopeModules = parseScopeModules(proposal.scope_modules)
  const timeline = parseTimeline(proposal.timeline)
  const developmentApproach = ((proposal.development_approach as string | null) ?? '').trim()
  const deliverables = ((proposal.deliverables as string | null) ?? '').trim()
  const acceptanceCriteria = ((proposal.acceptance_criteria as string | null) ?? '').trim()
  const paymentSchedule = (proposal.payment_schedule as PaymentSchedule | null) ?? 'half_half'
  const paymentTerms =
    (proposal.payment_terms as string | null) ??
    recurringPaymentTerms(baseItems, (proposal.created_at as string | null) ?? null)
  const changeManagementTerms = (proposal.change_management_terms as string | null) ?? null
  const maintenanceOffer = parseMaintenanceOffer(proposal.maintenance_options)
  const safeItems: ProposalItem[] = displayBaseItems

  // Recompute totals on the fly so we can show separate buckets for one-time
  // and recurring lines. The stored `proposals.total` reflects the one-time
  // portion only — kept in sync by the proposal actions.
  const totals = computeProposalTotals(
    safeItems.map((it) => ({
      quantity: it.quantity,
      unit_price: it.unit_price,
      vat_rate: it.vat_rate,
      billing_cycle: it.billing_cycle ?? 'none',
      discount_percent: it.discount_percent ?? 0,
    })),
    {
      type: ((proposal.discount_type as string | null) ?? 'none') as DiscountType,
      value: Number(proposal.discount_value ?? 0),
    },
  )
  const globalDiscountReason = ((proposal.discount_reason as string | null) ?? '').trim() || null
  const recurringCharges = [
    { label: tr('Al mes', 'Al mes', 'Per month'), total: totals.monthly.total },
    { label: tr('Al trimestre', 'Al trimestre', 'Per quarter'), total: totals.quarterly.total },
    { label: tr('Al año', "A l'any", 'Per year'), total: totals.yearly.total },
  ]
    .filter(({ total }) => total > 0)
    .map(({ label, total }) => ({ label, amount: formatPortalEUR(total, portalLanguage) }))
  const hasRecurring = recurringCharges.length > 0
  const recurringOnlyCharge =
    totals.oneTime.total === 0 && recurringCharges.length === 1 ? recurringCharges[0] : undefined

  const confirmedPayments = proposalPayments ?? []
  const signalPaid = confirmedPayments.length > 0
  const initialPaymentPercentage = paymentInitialPercentage(paymentSchedule)
  const depositAmount =
    initialPaymentPercentage === null
      ? null
      : depositInvoice
        ? Number(depositInvoice.total)
        : Math.round(Number(proposal.total) * initialPaymentPercentage) / 100

  const canRespond = !isDraft && !responded && !expired
  const paymentPlan = effectivePaymentPlan(proposal.payment_plan, proposal.payment_schedule)
  if (view === 'summary') {
    return (
      <DecisionBrief
        token={token}
        language={portalLanguage}
        title={proposal.title as string}
        number={proposalNumber}
        recipient={recipientName}
        statusLabel={statusLabel}
        validUntil={validUntil}
        totals={totals}
        items={safeItems}
        scopeModules={scopeModules}
        solutions={solutions}
        maintenanceOffer={maintenanceOffer}
        canRespond={canRespond}
        isDraft={isDraft}
        trackPublicOpen={!isDraft && !isTeam}
      />
    )
  }
  let signatures: AcceptedSignaturesData | null = null
  const respondedAt = (proposal.responded_at as string | null) ?? null
  if (status === 'accepted' && respondedAt) {
    const { data: acceptance, error } = await admin
      .from('proposal_acceptances')
      .select(
        `signer_name, signer_role, accepted_at, document_snapshot, ${COUNTERSIGNATURE_SELECT}`,
      )
      .eq('proposal_id', proposal.id as string)
      .eq('accepted_at', respondedAt)
      .limit(1)
      .maybeSingle()
    if (error) log.error({ err: error, proposalId: proposal.id }, 'portal_acceptance_lookup_failed')
    if (acceptance) {
      const { document_snapshot: snapshot, accepted_at: acceptedAt } = acceptance
      const drawings = readAcceptanceDrawings(snapshot)
      const countersignature = drawings.provider
        ? null
        : readProviderCountersignature(acceptance.proposal_provider_countersignatures, acceptedAt)
      const provider = drawings.provider ?? countersignature?.signature
      signatures = {
        client: {
          name: acceptance.signer_name,
          role: acceptance.signer_role,
          date: acceptedAt,
          drawing: drawings.client,
        },
        provider: provider
          ? {
              name: provider.name,
              role: provider.job_title,
              date:
                countersignature?.signedAt ??
                providerIssueDate(snapshot, proposal.sent_at, acceptedAt),
              drawing: provider.drawing,
            }
          : null,
        countersigned: countersignature !== null,
      }
    }
  }
  const hasScope = scopeModules.length > 0 || Boolean(deliverables) || Boolean(acceptanceCriteria)
  const hasNarrative = Boolean(contextMarkdown) || problems.length > 0 || solutions.length > 0
  const navItems: NavItem[] = [
    hasNarrative && { id: 'contexto', label: tr('Contexto', 'Context', 'Context') },
    hasScope && { id: 'alcance', label: tr('Alcance', 'Abast', 'Scope') },
    Boolean(developmentApproach) && {
      id: 'desarrollo',
      label: tr('Cómo trabajaremos', 'Com treballarem', 'How we work'),
    },
    timeline.length > 0 && { id: 'plazos', label: tr('Plazos', 'Terminis', 'Timeline') },
    team.length > 0 && { id: 'equipo', label: tr('Equipo', 'Equip', 'Team') },
    { id: 'inversion', label: tr('Inversión', 'Inversió', 'Investment') },
    Boolean(paymentTerms || changeManagementTerms) && {
      id: 'condiciones',
      label: tr('Condiciones', 'Condicions', 'Terms'),
    },
    canRespond && {
      id: 'siguientes-pasos',
      label: tr('Al aceptar', 'En acceptar', 'On acceptance'),
    },
  ].filter((item): item is NavItem => item !== false)

  // The document stays in place while the client reviews and signs in one drawer.
  const actions = (
    <div
      data-proposal-response
      className={`${PROPOSAL_SURFACE_CLASS} mx-auto w-full max-w-xl scroll-mt-24`}
    >
      <ProposalActions
        token={token}
        documentRevision={proposal.document_revision as number}
        clientCapacity={proposal.client_capacity as 'business' | 'consumer' | null}
        language={portalLanguage}
        needsFiscal={needsFiscal}
        fiscalPrefill={fiscalPrefill}
        signerPrefill={client?.contact_person ?? lead?.name ?? ''}
        legalTerms={contractualAnnex}
        review={{
          title: proposal.title as string,
          number: proposalNumber,
          total: formatPortalEUR(totals.oneTime.total, portalLanguage),
          totalLabel: tr(
            'Importe inicial con IVA',
            'Import inicial amb IVA',
            'One-time amount incl. VAT',
          ),
          validUntil: validUntil ? formatPortalDate(validUntil, portalLanguage) : undefined,
          deposit:
            depositAmount !== null && depositAmount > 0
              ? formatPortalEUR(depositAmount, portalLanguage)
              : undefined,
          recurringCharges,
          hasPaymentObligation: totals.oneTime.total > 0 || hasRecurring,
          floatingTotal:
            recurringOnlyCharge?.amount ?? formatPortalEUR(totals.oneTime.subtotal, portalLanguage),
          floatingTotalLabel: recurringOnlyCharge
            ? `${recurringOnlyCharge.label} · ${tr('con IVA', 'amb IVA', 'incl. VAT')}`
            : hasRecurring
              ? tr('Inicial sin IVA', 'Inicial sense IVA', 'Up front excl. VAT')
              : tr('Inversión sin IVA', 'Inversió sense IVA', 'Investment excl. VAT'),
        }}
      />
    </div>
  )

  return (
    <div
      className={`mx-auto flex w-full max-w-4xl flex-col gap-8 px-4 pt-4 sm:px-6 ${canRespond ? 'pb-24 lg:pb-16' : 'pb-16'}`}
    >
      {visibleOpen}
      {isDraft && (
        <div className="flex items-center justify-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-800 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-300">
          <span className="tracking-wider uppercase">{copy.draft}</span>
          <span className="opacity-50">·</span>
          <span className="font-normal opacity-75">{copy.teamOnly}</span>
        </div>
      )}
      {success && (
        <Alert className="border-emerald-500 bg-emerald-50 dark:bg-emerald-950/20">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <AlertTitle className="text-emerald-800 dark:text-emerald-300">
            {copy.confirmed}
          </AlertTitle>
          <AlertDescription className="text-emerald-700 dark:text-emerald-400">
            {tr(
              'Hemos recibido el pago de la señal. El proyecto se pondrá en marcha en breve.',
              'Hem rebut el pagament de la bestreta. El projecte es posarà en marxa aviat.',
              'We received the deposit. The project will get underway shortly.',
            )}
          </AlertDescription>
        </Alert>
      )}
      {error && (
        <Alert variant="destructive">
          <XCircle className="h-4 w-4" />
          <AlertTitle>{copy.paymentError}</AlertTitle>
          <AlertDescription>
            {tr(
              'No se ha podido procesar el pago. Por favor, inténtalo de nuevo o contacta con nosotros.',
              'No s’ha pogut processar el pagament. Torna-ho a provar o contacta amb nosaltres.',
              'We could not process the payment. Please try again or contact us.',
            )}
          </AlertDescription>
        </Alert>
      )}
      {canRespond && !isTeam ? <EngagementTracker token={token} /> : null}
      <div className="min-w-0">
        <div className="flex min-w-0 flex-col gap-10">
          <article className="flex min-w-0 flex-col gap-6">
            <DocumentHeader
              token={token}
              language={portalLanguage}
              copy={copy}
              proposalNumber={proposalNumber}
              title={proposal.title as string}
              validUntil={validUntil}
              daysLeft={daysLeft}
              status={status}
              statusLabel={statusLabel}
            />
            <SectionNav items={navItems} />
            <div className={PROPOSAL_SURFACE_CLASS}>
              <RecipientBlock label={copy.recipient} name={recipientName} logoUrl={recipientLogo} />
              {!responded && !expired ? (
                <div className="mx-6 border-t border-zinc-100 sm:mx-8">
                  <DecisionSummary
                    language={portalLanguage}
                    tr={tr}
                    totals={totals}
                    canRespond={canRespond}
                  />
                </div>
              ) : null}
            </div>

            <DemoLink url={(proposal.demo_url as string | null) ?? null} tr={tr} />

            {/* Narrative: Context → Problems → Solutions (always before price) */}
            {hasNarrative ? (
              <div id="contexto" className="flex scroll-mt-20 flex-col gap-6">
                {contextMarkdown ? (
                  <PortalNarrativeBlock label={tr('Contexto', 'Context', 'Context')}>
                    <Markdown source={contextMarkdown} />
                  </PortalNarrativeBlock>
                ) : null}
                {problems.length > 0 ? (
                  <PortalNarrativeBlock
                    label={tr('Problemas detectados', 'Reptes detectats', 'Challenges identified')}
                  >
                    <PortalKeyPointsList items={problems} variant="problems" />
                  </PortalNarrativeBlock>
                ) : null}
                {solutions.length > 0 ? (
                  <PortalNarrativeBlock
                    label={tr('Cómo lo abordamos', 'Com ho abordem', 'Our approach')}
                  >
                    <PortalKeyPointsList items={solutions} variant="solutions" />
                  </PortalNarrativeBlock>
                ) : null}
              </div>
            ) : null}

            <div id="alcance" className="scroll-mt-16">
              <ScopeSection
                modules={scopeModules}
                deliverables={deliverables}
                acceptanceCriteria={acceptanceCriteria}
                tr={tr}
              />
            </div>
            <DevelopmentApproachSection source={developmentApproach} tr={tr} />
            {timeline.length > 0 ? (
              <section id="plazos" className={`${PROPOSAL_SURFACE_CLASS} scroll-mt-16 p-6 sm:p-8`}>
                <h2 className="mb-5 text-2xl font-bold text-zinc-900">
                  {tr('Plazos del proyecto', 'Terminis del projecte', 'Project timeline')}
                </h2>
                <TimelineChart
                  items={timeline}
                  proposalId={proposal.id as string}
                  proposalTitle={proposal.title as string}
                  language={portalLanguage}
                />
              </section>
            ) : null}
            <TeamSection team={team} tr={tr} />
            <div
              id="inversion"
              className={`${PROPOSAL_SURFACE_CLASS} scroll-mt-16 overflow-hidden`}
            >
              <LineItems
                items={safeItems}
                hasRecurring={hasRecurring}
                language={portalLanguage}
                tr={tr}
              />
              <PricingSummary
                totals={totals}
                paymentPlan={paymentPlan}
                globalDiscountReason={globalDiscountReason}
                language={portalLanguage}
                tr={tr}
              />
            </div>
            <div id="condiciones" className="scroll-mt-16">
              <TermsSection
                paymentTerms={paymentTerms}
                paymentSchedule={paymentSchedule}
                changeManagementTerms={changeManagementTerms}
                tr={tr}
              />
            </div>
            <NotesSection notes={(proposal.notes as string | null) ?? null} tr={tr} />
            <SpecsSection specs={safeSpecs} language={portalLanguage} tr={tr} />
            {canRespond ? (
              <NextSteps
                language={portalLanguage}
                tr={tr}
                needsFiscal={needsFiscal}
                depositAmount={depositAmount}
              />
            ) : null}
          </article>
          {maintenanceOffer.enabled ? (
            <div className={`${PROPOSAL_SURFACE_CLASS} overflow-hidden`}>
              <ProposalMaintenanceOptions offer={maintenanceOffer} language={portalLanguage} />
            </div>
          ) : null}
          {/* Response area — hidden for draft previews */}
          {!isDraft && (responded || expired) ? (
            <div className={`${PROPOSAL_SURFACE_CLASS} px-4 py-4`}>
              <ResponseArea
                token={token}
                language={portalLanguage}
                status={status}
                isTeam={isTeam}
                expired={expired}
                contactEmail={contact?.email ?? null}
                respondedAt={respondedAt}
                signatures={signatures}
                proposalId={proposal.id as string}
                proposalNumber={proposalNumber}
                signalPaid={signalPaid}
                firstPayment={confirmedPayments[0]}
                depositAmount={depositAmount}
                initialPaymentPercentage={initialPaymentPercentage}
                companyName={(settings?.company_name as string | null) ?? null}
                iban={(settings?.iban as string | null) ?? null}
              />
            </div>
          ) : canRespond ? (
            actions
          ) : null}
          <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
            <PresentationCard
              token={token}
              language={portalLanguage}
              className={PROPOSAL_SURFACE_CLASS}
            />
          </div>
        </div>
      </div>
      <ProposalWhatsAppWidget
        token={token}
        proposalNumber={proposalNumber}
        proposalUrl={`${externalAppUrl(publicEnv.NEXT_PUBLIC_APP_URL)}/p/proposal/${encodeURIComponent(token)}?lang=${portalLanguage}`}
        phone="34671171525"
        hasMobileCta={canRespond}
        tr={tr}
      />
    </div>
  )
}
