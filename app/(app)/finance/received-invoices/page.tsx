import { Download, ExternalLink, FileText } from 'lucide-react'
import Link from 'next/link'

import { ListPage } from '@/components/layout/list-page'
import { Button } from '@/components/ui/button'
import { requirePagePermission } from '@/lib/auth'
import { formatAmount, groupAmounts } from '@/lib/finance/list-totals'
import { readList } from '@/lib/supabase/read-list'
import { createServerClient } from '@/lib/supabase/server'
import { formatDate } from '@/lib/utils'
import {
  parseEnumParam,
  parsePage,
  parseSortParam,
  parseStringParam,
} from '@/lib/utils/search-params'

export const metadata = { title: 'Facturas recibidas · doscientos' }
export const dynamic = 'force-dynamic'

type ReceivedInvoice = {
  id: string
  name: string
  created_at: string
  source: 'storage' | 'drive' | null
  web_view_link: string | null
  expenses: {
    id: string
    vendor: string
    invoice_reference: string | null
    expense_date: string
    total: number | null
    currency: string | null
  } | null
}

const PAGE_SIZE = 25

export default async function ReceivedInvoicesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [sp] = await Promise.all([searchParams, requirePagePermission('finance.read')])
  const supabase = await createServerClient()
  const { data, error } = await readList<ReceivedInvoice>((from, to) =>
    supabase
      .from('attachments')
      .select(
        'id, name, created_at, source, web_view_link, expenses!expense_id!inner(id, vendor, invoice_reference, expense_date, total, currency)',
        { count: 'exact' },
      )
      .not('expense_id', 'is', null)
      .is('deleted_at', null)
      .is('expenses.deleted_at', null)
      .order('created_at', { ascending: false })
      .order('id')
      .range(from, to)
      .overrideTypes<ReceivedInvoice[], { merge: false }>(),
  )
  const q = parseStringParam(sp, 'q').toLocaleLowerCase('es')
  const source = parseEnumParam(sp, 'source', ['storage', 'drive'])
  const { sort, dir } = parseSortParam(
    sp,
    ['name', 'vendor', 'date', 'total', 'created_at'],
    'created_at',
    'desc',
  )
  const page = parsePage(sp)
  const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' })
  const invoices = (data ?? [])
    .filter(
      ({ expenses, name, source: origin }) =>
        (!source || (origin ?? 'storage') === source) &&
        (!q ||
          [name, expenses?.invoice_reference, expenses?.vendor].some((v) =>
            v?.toLocaleLowerCase('es').includes(q),
          )),
    )
    .sort((a, b) => {
      let order = 0
      if (sort === 'total') order = Number(a.expenses?.total) - Number(b.expenses?.total)
      if (sort === 'name') order = collator.compare(a.name, b.name)
      if (sort === 'vendor')
        order = collator.compare(a.expenses?.vendor ?? '', b.expenses?.vendor ?? '')
      if (sort === 'date')
        order = collator.compare(a.expenses?.expense_date ?? '', b.expenses?.expense_date ?? '')
      if (sort === 'created_at') order = collator.compare(a.created_at, b.created_at)
      return dir === 'asc' ? order : -order
    })

  // A single expense may have both a receipt and its invoice attached.
  const expenses = new Map(
    invoices.flatMap((row) => (row.expenses ? [[row.expenses.id, row.expenses] as const] : [])),
  )
  const totals = groupAmounts(
    [...expenses.values()],
    (expense) => expense.currency ?? 'EUR',
    (expense) => expense.total,
  )
  return (
    <ListPage
      title="Facturas recibidas"
      description="Documentos adjuntos a gastos de proveedores."
      breadcrumbs={[{ label: 'Finanzas', href: '/finance' }, { label: 'Facturas recibidas' }]}
      empty="Aún no hay facturas ni justificantes adjuntos a gastos."
      error={error?.message}
      searchKey="q"
      searchPlaceholder="Archivo, proveedor o nº de factura…"
      filters={[
        {
          key: 'source',
          label: 'Origen',
          options: [
            { value: 'storage', label: 'Archivo subido' },
            { value: 'drive', label: 'Google Drive' },
          ],
        },
      ]}
      pagination={{ page, pageSize: PAGE_SIZE, total: invoices.length }}
      sortState={{ sort, dir }}
      totals={totals.map(({ key, total }) => ({
        label: totals.length > 1 ? `Gastos únicos · ${key}` : 'Total de gastos únicos',
        values: { total: formatAmount(total, key) },
      }))}
      columns={[
        { key: 'archivo', label: 'Archivo', sortKey: 'name' },
        { key: 'proveedor', label: 'Proveedor', sortKey: 'vendor' },
        { key: 'n_factura', label: 'Nº factura' },
        { key: 'fecha_gasto', label: 'Fecha gasto', sortKey: 'date' },
        { key: 'total', label: 'Total', align: 'right', sortKey: 'total' },
        { key: 'actions', label: '', align: 'right' },
      ]}

      rows={invoices.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((invoice) => {
        const expense = invoice.expenses
        return {
          id: invoice.id,
          href: expense ? `/finance/expenses/${expense.id}` : undefined,
          cells: {
            archivo: {
              content: (
                <span key="name" className="flex items-center gap-2 font-medium">
                  <FileText className="size-4 text-muted-foreground" aria-hidden />
                  <span className="max-w-72 truncate">{invoice.name}</span>
                </span>
              ),
            },
            proveedor: { content: expense?.vendor ?? '—' },
            n_factura: { content: expense?.invoice_reference ?? '—' },
            fecha_gasto: { content: expense ? formatDate(expense.expense_date) : '—' },
            total: {
              content: (
                <span key="total" className="tabular-nums">
                  {expense ? formatAmount(expense.total, expense.currency ?? 'EUR') : '—'}
                </span>
              ),
            },
            actions: {
              content:
                invoice.source === 'drive' && invoice.web_view_link ? (
                  <Button key="open" asChild variant="ghost" size="icon" className="size-7">
                    <a
                      href={invoice.web_view_link}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Abrir en Drive"
                    >
                      <ExternalLink className="size-3.5" />
                    </a>
                  </Button>
                ) : (
                  <Button key="download" asChild variant="ghost" size="icon" className="size-7">
                    <Link
                      prefetch={false}
                      href={`/api/documents/${invoice.id}/download`}
                      target="_blank"
                      aria-label="Descargar factura"
                    >
                      <Download className="size-3.5" />
                    </Link>
                  </Button>
                ),
            },
          },
        }
      })}
    />
  )
}
