import { Eye, Plus } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'

import { ListPage } from '@/components/layout/list-page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ClientAvatar } from '@/components/ui/client-avatar'
import { StatusBadge } from '@/components/ui/status-badge'
import { requirePagePermission } from '@/lib/auth'
import { sumMoney } from '@/lib/finance/list-totals'
import { can } from '@/lib/permissions'
import { proposalFollowUp } from '@/lib/proposals/follow-up'
import { getProposalViewStats, proposalHeat } from '@/lib/proposals/view-stats'
import { PROPOSAL_STATUS, type ProposalStatus } from '@/lib/status'
import { matchingRows } from '@/lib/supabase/read-list'
import { createServerClient } from '@/lib/supabase/server'
import { formatDate, formatEUR, relativeTime } from '@/lib/utils'
import { escapeIlike, parsePage, parseSortParam, parseStringParam } from '@/lib/utils/search-params'

import { ProposalCallChip } from './proposal-call-chip'

export const metadata: Metadata = { title: 'Propuestas · doscientos' }
export const dynamic = 'force-dynamic'

const PAGE_SIZE = 25

const PROPOSAL_SORT_COLUMNS = [
  'number',
  'title',
  'status',
  'total',
  'valid_until',
  'sent_at',
] as const

const STATUS_FILTER_OPTIONS = (Object.keys(PROPOSAL_STATUS) as ProposalStatus[]).map((value) => ({
  value,
  label: PROPOSAL_STATUS[value].label,
}))

const ARCHIVE_FILTER_OPTIONS = [
  { value: 'archived', label: 'Archivadas' },
  { value: 'all', label: 'Todas' },
]

const EXPIRY_FILTER_OPTIONS = [
  { value: 'expiring_7', label: 'Próximos 7 días' },
  { value: 'expiring_30', label: 'Próximos 30 días' },
  { value: 'expired', label: 'Vencidas' },
]

const FOLLOW_UP_FILTER_OPTIONS = [
  { value: 'pending', label: 'Todas las pendientes' },
  { value: 'waiting_72', label: 'Esperando +72 h' },
  { value: 'viewed', label: 'Vistas · sin respuesta' },
  { value: 'not_viewed', label: 'Sin apertura registrada' },
]
const FOLLOW_UP_CUTOFF_MS = 72 * 60 * 60 * 1000
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function ProposalsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const user = await requirePagePermission('proposals.read')
  const canSeePrices = can(user.role, 'proposals.prices')
  const canWriteProposals = can(user.role, 'proposals.write')
  const canReadLeads = can(user.role, 'leads.read')
  const sp = await searchParams
  const q = parseStringParam(sp, 'q')
  const status = parseStringParam(sp, 'status')
  const archive = parseStringParam(sp, 'archive')
  const clientId = parseStringParam(sp, 'client')
  const leadId = parseStringParam(sp, 'lead')
  const expiry = parseStringParam(sp, 'expiry')
  const followUp = parseStringParam(sp, 'followup')
  const page = parsePage(sp)
  const sortColumns = canSeePrices
    ? PROPOSAL_SORT_COLUMNS
    : PROPOSAL_SORT_COLUMNS.filter((column) => column !== 'total')
  const { sort, dir } = parseSortParam(
    sp,
    sortColumns,
    followUp ? 'sent_at' : 'created_at',
    followUp ? 'asc' : 'desc',
  )
  const from = (page - 1) * PAGE_SIZE
  const to = from + PAGE_SIZE - 1

  const supabase = await createServerClient()

  const recipientsQuery = supabase
    .from(canReadLeads ? 'leads' : 'clients')
    .select('id, name')
    .is('deleted_at', null)
    .order('name')
  const now = Date.now()
  function filtered<T extends string>(fields: T) {
    let query = supabase
      .from('proposal_list')
      .select(fields, { count: 'exact' })
      .is('deleted_at', null)

    if (archive !== 'all') query = query.eq('is_archived', archive === 'archived')

    if (q.length > 0) {
      const pattern = `%${escapeIlike(q)}%`
      query = query.or(`number.ilike.${pattern},title.ilike.${pattern}`)
    }
    if (status) query = query.eq('status', status)
    if (clientId) query = query.eq('client_id', clientId)
    if (leadId && UUID_PATTERN.test(leadId)) query = query.eq('lead_id', leadId)
    if (expiry === 'expired') {
      query = query.lt('valid_until', new Date(now).toISOString().slice(0, 10))
    } else if (expiry === 'expiring_7') {
      const today = new Date(now).toISOString().slice(0, 10)
      const in7 = new Date(now + 7 * 86400_000).toISOString().slice(0, 10)
      query = query.gte('valid_until', today).lte('valid_until', in7)
    } else if (expiry === 'expiring_30') {
      const today = new Date(now).toISOString().slice(0, 10)
      const in30 = new Date(now + 30 * 86400_000).toISOString().slice(0, 10)
      query = query.gte('valid_until', today).lte('valid_until', in30)
    }
    if (FOLLOW_UP_FILTER_OPTIONS.some((option) => option.value === followUp)) {
      query = query.in('status', ['sent', 'viewed']).is('responded_at', null)
    }
    if (followUp === 'viewed') query = query.eq('status', 'viewed')
    if (followUp === 'not_viewed') query = query.eq('status', 'sent').is('viewed_at', null)
    if (followUp === 'waiting_72') {
      query = query
        .in('status', ['sent', 'viewed'])
        .lt('sent_at', new Date(now - FOLLOW_UP_CUTOFF_MS).toISOString())
    }
    return query
  }

  const ascending = sort !== 'created_at' ? dir !== 'desc' : false
  const proposalsPromise = Promise.resolve(
    filtered(
      'id, number, title, status, delivered_at, valid_until, sent_at, viewed_at, client_id, clients(name, logo_url), lead_id, leads(name, phone), project_id, projects(name)',
    )
      .order(sort, { ascending, nullsFirst: false })
      .order('id')
      .range(from, to),
  )
  const detailsPromise = (async () => {
    const { data } = await proposalsPromise
    const proposalIds = (data ?? []).map((proposal) => proposal.id as string)
    const [pricesResult, viewStats] = await Promise.all([
      canSeePrices && proposalIds.length
        ? supabase
            .from('proposal_prices')
            .select('proposal_id, total')
            .in('proposal_id', proposalIds)
        : Promise.resolve({ data: [] }),
      getProposalViewStats(supabase, proposalIds),
    ])
    const pricesByProposal = new Map<string, number>()
    for (const price of pricesResult.data ?? []) {
      if (price.total != null)
        pricesByProposal.set(price.proposal_id as string, Number(price.total))
    }
    return { pricesByProposal, viewStats }
  })()
  const [{ data: recipients }, { data, error, count }, { pricesByProposal, viewStats }] =
    await Promise.all([recipientsQuery, proposalsPromise, detailsPromise])
  const amounts =
    canSeePrices && data?.length
      ? await matchingRows<{ total: number | null }>(
          {
            count: count ?? data.length,
            data: data.map((proposal) => ({ total: pricesByProposal.get(proposal.id) ?? null })),
            error,
          },
          (start, end) => filtered('total').order('id').range(start, end),
        )
      : null
  const totalAmount = sumMoney(amounts, (row) => row.total)
  const recipientOptions = (recipients ?? []).map((c) => ({
    value: c.id,
    label: c.name,
  }))

  const newAction = (
    <Button asChild size="sm">
      <Link href="/proposals/new">
        <Plus className="h-4 w-4" />
        Nueva propuesta
      </Link>
    </Button>
  )

  const priceColumn = {
    key: 'importe',
    label: 'Importe',
    align: 'right' as const,
    sortKey: 'total',
    minWidth: '7rem',
  }
  const actions = (
    <div className="flex flex-wrap items-center gap-2">
      <Button asChild size="sm" variant="outline">
        <Link href="/proposals?followup=waiting_72">Revisar seguimientos</Link>
      </Button>
      {canWriteProposals ? newAction : null}
    </div>
  )

  return (
    <ListPage
      title="Propuestas"
      empty="Aún no hay propuestas activas."
      emptyDescription={
        canWriteProposals
          ? 'Crea una propuesta para preparar el alcance y el presupuesto.'
          : undefined
      }
      error={error?.message}
      actions={actions}
      searchKey="q"
      searchPlaceholder="Buscar por número o título…"
      filters={[
        {
          key: 'archive',
          label: 'Archivo',
          emptyLabel: 'Activas',
          options: ARCHIVE_FILTER_OPTIONS,
        },
        { key: 'status', label: 'Estado', options: STATUS_FILTER_OPTIONS },
        {
          key: canReadLeads ? 'lead' : 'client',
          label: canReadLeads ? 'Lead' : 'Cliente',
          options: recipientOptions,
        },
        { key: 'expiry', label: 'Vencimiento', options: EXPIRY_FILTER_OPTIONS },
        {
          key: 'followup',
          label: 'Seguimiento',
          options: FOLLOW_UP_FILTER_OPTIONS,
        },
      ]}
      sortState={{ sort, dir: ascending ? 'asc' : 'desc' }}
      pagination={{ page, pageSize: PAGE_SIZE, total: count ?? 0 }}
      totals={
        canSeePrices
          ? [
              {
                label: 'Total filtrado',
                values: { importe: totalAmount == null ? 'No disponible' : formatEUR(totalAmount) },
              },
            ]
          : undefined
      }
      columns={[
        { key: 'titulo', label: 'Propuesta', sortKey: 'title', minWidth: '14rem' },
        {
          key: 'numero',
          label: 'Número',
          sortKey: 'number',
          minWidth: '8.5rem',
        },
        { key: 'cliente_lead', label: 'Cliente / Lead', minWidth: '13rem' },
        { key: 'proyecto', label: 'Proyecto', minWidth: '10rem' },
        {
          key: 'estado',
          label: 'Estado',
          sortKey: 'status',
          minWidth: '11rem',
        },
        {
          key: 'seguimiento',
          label: 'Siguiente paso',
          sortKey: 'sent_at',
          minWidth: '16rem',
        },
        ...(canSeePrices ? [priceColumn] : []),
        {
          key: 'valida_hasta',
          label: 'Válida hasta',
          sortKey: 'valid_until',
          minWidth: '7.5rem',
        },
      ]}
      exportFilename="propuestas"
      rows={
        data?.map((p) => {
          const clientRow = p.clients as unknown as {
            name: string
            logo_url: string | null
          } | null
          const leadRow = p.leads as unknown as { name: string; phone: string | null } | null
          const callLeadId = p.lead_id as string | null
          const callPhone = leadRow?.phone ?? null
          const clientName = leadRow?.name ?? clientRow?.name ?? '—'
          const projectName = (p.projects as unknown as { name: string } | null)?.name ?? '—'
          const recipientHref =
            canReadLeads && callLeadId
              ? `/leads/${callLeadId}`
              : p.client_id
                ? `/clients/${p.client_id}`
                : null
          const clientCell = (
            <span key="client" className="flex items-center gap-2">
              {clientRow ? (
                <ClientAvatar name={clientRow.name} logoUrl={clientRow.logo_url} size="xs" />
              ) : null}
              {recipientHref ? (
                <Link href={recipientHref} className="hover:underline">
                  {clientName}
                </Link>
              ) : (
                clientName
              )}
            </span>
          )
          const projectCell = p.project_id ? (
            <Link key="project" href={`/projects/${p.project_id}`} className="hover:underline">
              {projectName}
            </Link>
          ) : (
            projectName
          )
          const total = pricesByProposal.get(p.id as string)
          const followUpInfo = proposalFollowUp(p)
          const views = viewStats.get(p.id as string)
          // Only open proposals still waiting for an answer deserve a call.
          const heat =
            views && ['sent', 'viewed'].includes(p.status as string) ? proposalHeat(views) : 'none'
          const canCall = heat === 'hot' && callLeadId !== null && callPhone !== null
          const viewsTitle = `El cliente ha abierto la propuesta ${views?.visits ?? 0} ${views?.visits === 1 ? 'vez' : 'veces'}${views?.lastViewAt ? ` · última ${relativeTime(views.lastViewAt)}` : ''}`
          const viewsClass =
            heat === 'hot'
              ? 'inline-flex items-center gap-1 rounded-full bg-warning/20 px-2 py-0.5 text-xs font-semibold text-warning ring-1 ring-warning/50'
              : heat === 'warm'
                ? 'inline-flex items-center gap-1 rounded-full bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning'
                : 'inline-flex items-center gap-1 text-xs text-muted-foreground'
          const viewsBody = (
            <>
              <Eye aria-hidden="true" className="size-3.5" />
              {views?.visits}×{heat === 'hot' ? ' · Llámale' : ''}
            </>
          )
          const openedBy =
            views && views.visits > 0 ? (
              canCall ? (
                <ProposalCallChip
                  key="views"
                  leadId={callLeadId}
                  phone={callPhone}
                  title={`${viewsTitle} · Clic para llamar`}
                  className={`${viewsClass} cursor-pointer transition-colors hover:bg-warning/30 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none`}
                >
                  {viewsBody}
                </ProposalCallChip>
              ) : (
                <span key="views" title={viewsTitle} className={viewsClass}>
                  {viewsBody}
                </span>
              )
            ) : null
          return {
            id: p.id as string,
            href: `/proposals/${p.id}`,
            cells: {
              numero: {
                content: (p.number as string | null) ?? 'Borrador',
                value: (p.number as string | null) ?? 'Borrador',
              },
              titulo: { content: p.title as string, value: p.title as string },
              cliente_lead: { content: clientCell, value: clientName },
              proyecto: { content: projectCell, value: projectName },
              estado: {
                content: (
                  <span key="status" className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge meta={PROPOSAL_STATUS} value={p.status as string} />
                    {p.delivered_at ? <Badge variant="success">Terminada</Badge> : null}
                    {openedBy}
                  </span>
                ),
                value: `${p.delivered_at ? `${p.status as string} (terminada)` : (p.status as string)}${views?.visits ? ` · ${views.visits} aperturas` : ''}`,
              },
              seguimiento: {
                content: followUpInfo ? (
                  <span className="flex flex-col gap-1">
                    <span className={followUpInfo.overdue ? 'text-warning' : undefined}>
                      {followUpInfo.label}
                    </span>
                    <span className="text-xs text-muted-foreground">{followUpInfo.hint}</span>
                  </span>
                ) : p.sent_at ? (
                  relativeTime(p.sent_at as string)
                ) : (
                  'Sin enviar'
                ),
                value: followUpInfo
                  ? `${followUpInfo.label} · ${followUpInfo.hint}`
                  : ((p.sent_at as string | null) ?? ''),
              },
              ...(canSeePrices
                ? {
                    importe: {
                      content: total == null ? '—' : formatEUR(total),
                      value: total,
                    },
                  }
                : {}),
              valida_hasta: {
                content: formatDate(p.valid_until as string | null),
                value: (p.valid_until as string | null) ?? '',
              },
            },
          }
        }) ?? []
      }
    />
  )
}
