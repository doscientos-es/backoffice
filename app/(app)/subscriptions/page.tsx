import { FileText, Plus } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'

import { ListPage } from '@/components/layout/list-page'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import { requirePagePermission } from '@/lib/auth'
import { groupAmounts } from '@/lib/finance/list-totals'
import { can } from '@/lib/permissions'
import {
  SUBSCRIPTION_BILLING_CYCLE,
  SUBSCRIPTION_STATUS,
  type SubscriptionBillingCycle,
  type SubscriptionStatus,
} from '@/lib/status'
import { getDefaultSubscriptionInvoiceId } from '@/lib/subscriptions/invoice-history'
import { matchingRows } from '@/lib/supabase/read-list'
import { createServerClient } from '@/lib/supabase/server'
import { formatDate, formatEUR } from '@/lib/utils'
import {
  parseEnumParam,
  parsePage,
  parseSortParam,
  parseStringParam,
} from '@/lib/utils/search-params'

const SUBSCRIPTION_SORT_COLUMNS = ['name', 'status', 'amount', 'next_invoice_date'] as const

export const metadata: Metadata = { title: 'Suscripciones · doscientos' }
export const dynamic = 'force-dynamic'

const PAGE_SIZE = 25

const STATUS_OPTIONS = (Object.keys(SUBSCRIPTION_STATUS) as SubscriptionStatus[]).map((v) => ({
  value: v,
  label: SUBSCRIPTION_STATUS[v].label,
}))

const BILLING_OPTIONS = (Object.keys(SUBSCRIPTION_BILLING_CYCLE) as SubscriptionBillingCycle[]).map(
  (v) => ({ value: v, label: SUBSCRIPTION_BILLING_CYCLE[v] }),
)

export default async function SubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const user = await requirePagePermission('finance.read')
  const canEdit = can(user.role, 'finance.write')
  const sp = await searchParams

  const q = parseStringParam(sp, 'q')
  const status = parseEnumParam(
    sp,
    'status',
    Object.keys(SUBSCRIPTION_STATUS) as SubscriptionStatus[],
  )
  const billingCycle = parseEnumParam(
    sp,
    'billing_cycle',
    Object.keys(SUBSCRIPTION_BILLING_CYCLE) as SubscriptionBillingCycle[],
  )
  const page = parsePage(sp)
  const { sort, dir } = parseSortParam(sp, SUBSCRIPTION_SORT_COLUMNS, 'next_invoice_date', 'asc')
  const from = (page - 1) * PAGE_SIZE
  const to = from + PAGE_SIZE - 1

  const supabase = await createServerClient()

  function filtered<T extends string>(fields: T) {
    let query = supabase
      .from('subscriptions')
      .select(fields, { count: 'exact' })
      .is('deleted_at', null)
    if (q) query = query.ilike('name', `%${q}%`)
    if (status) query = query.eq('status', status)
    if (billingCycle) query = query.eq('billing_cycle', billingCycle)
    return query
  }

  const result = await filtered(
    'id, name, status, billing_cycle, amount, vat_rate, next_invoice_date, leads(id, name), clients(id, name)',
  )
    .order(sort, { ascending: dir === 'asc', nullsFirst: false })
    .order('id')
    .range(from, to)
  const { data, error, count } = result
  const amountsPromise = matchingRows<{ amount: number; billing_cycle: string }>(
    result,
    (start, end) => filtered('amount, billing_cycle').order('id').range(start, end),
  )

  type Row = {
    id: string
    name: string
    status: string
    billing_cycle: string
    amount: number
    vat_rate: number
    next_invoice_date: string | null
    leads: { id: string; name: string } | null
    clients: { id: string; name: string } | null
  }

  type SubscriptionInvoice = {
    id: string
    subscription_id: string
    subscription_period_start: string | null
  }

  const subscriptions = (data as unknown as Row[]) ?? []
  const subscriptionIds = subscriptions.map((subscription) => subscription.id)
  let invoiceData: unknown[] = []
  let invoiceError: { message: string } | null = null
  if (subscriptionIds.length) {
    const result = await supabase
      .from('invoices')
      .select('id, subscription_id, subscription_period_start')
      .in('subscription_id', subscriptionIds)
      .is('deleted_at', null)
      .order('subscription_period_start', { ascending: false, nullsFirst: false })
    invoiceData = result.data ?? []
    invoiceError = result.error
  }

  const invoicesBySubscription = new Map<string, SubscriptionInvoice[]>()
  for (const invoice of invoiceData as SubscriptionInvoice[]) {
    invoicesBySubscription.set(invoice.subscription_id, [
      ...(invoicesBySubscription.get(invoice.subscription_id) ?? []),
      invoice,
    ])
  }

  const defaultInvoiceBySubscription = new Map<string, SubscriptionInvoice>()
  for (const [subscriptionId, invoices] of invoicesBySubscription) {
    const defaultInvoiceId = getDefaultSubscriptionInvoiceId(invoices)
    const defaultInvoice = invoices.find((invoice) => invoice.id === defaultInvoiceId)
    if (defaultInvoice) defaultInvoiceBySubscription.set(subscriptionId, defaultInvoice)
  }

  const amounts = await amountsPromise
  const rows = subscriptions.map((s) => ({
    id: s.id,
    href: `/subscriptions/${s.id}`,
    cells: {
      nombre: { content: s.name, value: s.name },
      cliente: {
        content: s.leads ? (
          <Link key="lead" href={`/leads/${s.leads.id}`} className="hover:underline">
            {s.leads.name}
          </Link>
        ) : s.clients ? (
          <Link key="client" href={`/clients/${s.clients.id}`} className="hover:underline">
            {s.clients.name}
          </Link>
        ) : null,
        value: s.leads?.name ?? s.clients?.name ?? '',
      },
      estado: {
        content: <StatusBadge key="status" meta={SUBSCRIPTION_STATUS} value={s.status} />,
        value: SUBSCRIPTION_STATUS[s.status as SubscriptionStatus]?.label ?? s.status,
      },
      ciclo: {
        content:
          SUBSCRIPTION_BILLING_CYCLE[s.billing_cycle as SubscriptionBillingCycle] ??
          s.billing_cycle,
        value:
          SUBSCRIPTION_BILLING_CYCLE[s.billing_cycle as SubscriptionBillingCycle] ??
          s.billing_cycle,
      },
      importe_base: { content: formatEUR(s.amount), value: s.amount },
      proxima_factura: {
        content: formatDate(s.next_invoice_date),
        value: s.next_invoice_date ?? '',
      },
    },

    rowActions: defaultInvoiceBySubscription.has(s.id) ? (
      <Button asChild size="sm" variant="outline">
        <Link href={`/invoices/${defaultInvoiceBySubscription.get(s.id)?.id}`}>
          <FileText className="size-3.5" />
          Ver factura
        </Link>
      </Button>
    ) : (
      <Button
        size="sm"
        variant="outline"
        disabled
        title="Aún no hay facturas automáticas generadas"
      >
        <FileText className="size-3.5" />
        Sin factura
      </Button>
    ),
  }))

  return (
    <ListPage
      title="Suscripciones"
      description="Servicios recurrentes con facturación periódica."
      columns={[
        { key: 'nombre', label: 'Nombre', sortKey: 'name' },
        { key: 'cliente', label: 'Cliente' },
        { key: 'estado', label: 'Estado', sortKey: 'status' },
        { key: 'ciclo', label: 'Ciclo' },
        { key: 'importe_base', label: 'Importe base', align: 'right', sortKey: 'amount' },
        { key: 'proxima_factura', label: 'Próxima factura', sortKey: 'next_invoice_date' },
      ]}

      rows={rows}
      sortState={{ sort, dir }}
      totals={
        amounts
          ? groupAmounts(
              amounts,
              (row) => row.billing_cycle,
              (row) => row.amount,
            ).map(({ key, total }) => ({
              label: `Total · ${SUBSCRIPTION_BILLING_CYCLE[key as SubscriptionBillingCycle] ?? key}`,
              values: { importe_base: total == null ? '—' : formatEUR(total) },
            }))
          : [{ label: 'Total filtrado', values: { importe_base: 'No disponible' } }]
      }
      empty={q || status || billingCycle ? 'Sin coincidencias.' : 'Aún no hay suscripciones.'}
      error={error?.message ?? invoiceError?.message}
      searchKey="q"
      searchPlaceholder="Buscar por nombre…"
      filters={[
        { key: 'status', label: 'Estado', options: STATUS_OPTIONS },
        { key: 'billing_cycle', label: 'Ciclo', options: BILLING_OPTIONS },
      ]}
      pagination={{ page, pageSize: PAGE_SIZE, total: count ?? 0 }}
      exportFilename="suscripciones"
      actions={
        canEdit ? (
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/subscriptions/from-proposal"
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm font-medium hover:bg-muted"
            >
              Crear desde propuesta
            </Link>
            <Link
              href="/subscriptions/new"
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground shadow-xs hover:bg-primary/90"
            >
              <Plus className="size-4" />
              Nueva suscripción
            </Link>
          </div>
        ) : undefined
      }
      addHref={canEdit ? '/subscriptions/new' : undefined}
      addLabel={canEdit ? 'Nueva suscripción' : undefined}
    />
  )
}
