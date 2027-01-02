import { TriangleAlert as AlertTriangle, CircleCheck as CheckCircle2, Clock } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { z } from 'zod'

import { StatCard } from '@/components/layout/stat-card'
import { StatusBadge } from '@/components/ui/status-badge'
import { requireUser } from '@/lib/auth'
import { invoiceProgress } from '@/lib/invoices/progress'
import { listInvoiceClientOptions, listInvoices } from '@/lib/invoices/queries'
import {
  INVOICE_BILLING_SOURCE_LABELS,
  INVOICE_LIST_PAGE_SIZE,
  INVOICE_SORT_COLUMNS,
  parseInvoiceBillingSource,
} from '@/lib/invoices/types'
import { can } from '@/lib/permissions'
import { INVOICE_STATUS } from '@/lib/status'
import { formatDate, formatEUR } from '@/lib/utils'
import { parsePage, parseSortParam, parseStringParam } from '@/lib/utils/search-params'

import { InvoiceListRowActions } from './invoice-list-row-actions'
import { InvoicesList } from './invoices-list'
import { InvoiceRegisterExport } from './monthly-register-export'
import { NewInvoiceDraftButton } from './new-invoice-draft-button'

export const metadata: Metadata = { title: 'Facturas · doscientos' }
export const dynamic = 'force-dynamic'

const STATUS_FILTER_OPTIONS = [
  { value: 'draft', label: 'Borrador' },
  { value: 'issued', label: 'Emitida' },
  { value: 'paid', label: 'Pagada' },
  { value: 'overdue', label: 'Vencida' },
  { value: 'cancelled', label: 'Anulada' },
]

const VERIFACTU_FILTER_OPTIONS = [
  { value: 'pending', label: 'Pendiente' },
  { value: 'submitted', label: 'Enviada' },
  { value: 'accepted', label: 'Aceptada' },
  { value: 'error', label: 'Error técnico' },
  { value: 'rejected', label: 'Rechazada' },
  { value: 'excluded', label: 'Excluida' },
]

const BILLING_SOURCE_OPTIONS = Object.entries(INVOICE_BILLING_SOURCE_LABELS).map(
  ([value, label]) => ({
    value,
    label,
  }),
)

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const user = await requireUser()
  const canReadLeads = can(user.role, 'leads.read')
  const sp = await searchParams
  const q = parseStringParam(sp, 'q')
  const status = parseStringParam(sp, 'status')
  const verifactu = parseStringParam(sp, 'verifactu')
  const leadId = parseStringParam(sp, 'lead')
  const clientId = z.guid().safeParse(parseStringParam(sp, 'client')).data
  const billingSource = parseInvoiceBillingSource(parseStringParam(sp, 'origin'))
  const page = parsePage(sp)
  const { sort, dir } = parseSortParam(sp, INVOICE_SORT_COLUMNS, 'created_at', 'desc')

  const [{ data, count, stats, filteredTotal, error }, clients] = await Promise.all([
    listInvoices({ q, status, verifactu, leadId, clientId, billingSource, page, sort, dir }),
    listInvoiceClientOptions(),
  ])

  const { pendingTotal, pendingCount, overdueTotal, overdueCount, paidMonthTotal } = stats

  const hasOtherFilters = Boolean(q || status || verifactu || leadId || billingSource)
  const filteredEmpty =
    clientId && !hasOtherFilters && page === 1 ? 'Este cliente aún no tiene facturas.' : undefined

  const now = new Date()
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10)

  return (
    <InvoicesList
      title="Facturas"
      summary={
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard
              label="Pendientes de cobro"
              value={formatEUR(pendingTotal)}
              density="inline"
              tone="info"
              icon={Clock}
              hint={`${pendingCount} ${pendingCount === 1 ? 'factura emitida' : 'facturas emitidas'}`}
              href="/invoices?status=issued"
            />
            <StatCard
              label="Vencidas"
              value={formatEUR(overdueTotal)}
              density="inline"
              tone="danger"
              icon={AlertTriangle}
              hint={`${overdueCount} ${overdueCount === 1 ? 'factura vencida' : 'facturas vencidas'}`}
              href="/invoices?status=overdue"
            />
            <StatCard
              label="Emitidas pagadas este mes"
              value={formatEUR(paidMonthTotal)}
              density="inline"
              tone="success"
              icon={CheckCircle2}
              hint={`Desde ${formatDate(monthStart)}`}
            />
          </div>
          {clients.unavailable ? (
            <p role="status" className="text-sm text-muted-foreground">
              No se pudo cargar el filtro de clientes. Puedes seguir usando la búsqueda.
            </p>
          ) : null}
        </div>
      }
      empty="Aún no hay facturas."
      emptyDescription="Aquí aparecerán los borradores y las facturas emitidas."
      filteredEmpty={filteredEmpty}
      error={error ?? undefined}
      searchKey="q"
      searchPlaceholder="Buscar por cliente, nombre o número…"
      actions={
        <>
          <InvoiceRegisterExport year={now.getFullYear()} />
          {user.role === 'owner' || user.role === 'admin' ? (
            <NewInvoiceDraftButton clients={clients.options} />
          ) : null}
        </>
      }
      filters={[
        {
          key: 'client',
          label: 'Cliente',
          searchable: true,
          toolbar: true,
          options: clients.options,
        },
        { key: 'status', label: 'Estado', options: STATUS_FILTER_OPTIONS },
        { key: 'verifactu', label: 'Verifactu', options: VERIFACTU_FILTER_OPTIONS },
        { key: 'origin', label: 'Origen', options: BILLING_SOURCE_OPTIONS },
      ]}
      sortState={{ sort, dir }}
      totals={[
        {
          label: 'Total filtrado',
          values: { importe: filteredTotal == null ? 'No disponible' : formatEUR(filteredTotal) },
        },
      ]}
      pagination={{ page, pageSize: INVOICE_LIST_PAGE_SIZE, total: count }}
      columns={[
        { key: 'n', label: 'Nº', sortKey: 'full_number', minWidth: '8rem' },
        { key: 'cliente', label: 'Cliente', sortKey: 'client_name', minWidth: '11rem' },
        { key: 'conceptos', label: 'Conceptos', minWidth: '15rem' },
        { key: 'estado', label: 'Estado', sortKey: 'status' },
        { key: 'flujo', label: 'Flujo' },
        { key: 'importe', label: 'Importe', align: 'right', sortKey: 'total' },
        { key: 'emision', label: 'Emisión', sortKey: 'issue_date', minWidth: '7rem' },
      ]}

      exportFilename="facturas"
      rows={data.map((i) => ({
        id: i.id,
        href: `/invoices/${i.id}`,
        cells: {
          n: {
            content: (
              <span key="number" className="block min-w-0">
                <span className="block font-semibold whitespace-nowrap tabular-nums">
                  {i.full_number ?? (i.status === 'draft' ? 'Borrador' : '—')}
                </span>
                {i.title ? (
                  <span
                    className="line-clamp-2 text-xs font-normal text-muted-foreground"
                    title={i.title}
                  >
                    {i.title}
                  </span>
                ) : null}
              </span>
            ),
            value: i.full_number ?? '',
          },
          cliente: {
            content: i.client_name ? (
              <Link
                key="client"
                href={canReadLeads && i.lead_id ? `/leads/${i.lead_id}` : `/clients/${i.client_id}`}
                className="block max-w-48 text-foreground transition-colors hover:text-primary hover:underline"
                title={`Abrir ficha de ${i.client_name}`}
              >
                <span className="line-clamp-2 text-sm leading-5 font-medium">{i.client_name}</span>
              </Link>
            ) : null,
            value: i.client_name ?? '',
          },
          conceptos: {
            content:
              i.concepts.length > 0 ? (
                <span
                  key="concepts"
                  className="line-clamp-2 max-w-80 text-sm leading-5 text-foreground/80"
                  title={i.concepts.join('\n')}
                >
                  {i.concepts.join(' · ')}
                </span>
              ) : null,
            value: i.concepts.join(' | '),
          },
          estado: {
            content: <StatusBadge key="status" meta={INVOICE_STATUS} value={i.status ?? ''} />,
            value: i.status ?? '',
          },
          flujo: {
            content: (
              <span className="text-sm font-medium whitespace-nowrap">
                {invoiceProgress(i.status, Boolean(i.sent)).label}
              </span>
            ),
            value: invoiceProgress(i.status, Boolean(i.sent)).label,
          },
          importe: {
            content: (
              <span
                key="total"
                className="font-medium whitespace-nowrap text-foreground tabular-nums"
              >
                {i.total == null ? '—' : formatEUR(i.total)}
              </span>
            ),
            value: i.total,
          },
          emision: {
            content: (
              <span key="issue-date" className="whitespace-nowrap tabular-nums">
                {i.status === 'draft' ? '—' : formatDate(i.issue_date)}
              </span>
            ),
            value: i.status === 'draft' ? '' : (i.issue_date ?? ''),
          },
        },

        rowActions: (
          <InvoiceListRowActions invoiceId={i.id} canSendToClient={i.status !== 'draft'} />
        ),
      }))}
    />
  )
}
