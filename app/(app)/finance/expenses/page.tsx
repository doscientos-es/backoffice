import { Building2, Plus } from 'lucide-react'
import Link from 'next/link'

import { ListPage } from '@/components/layout/list-page'
import { Button } from '@/components/ui/button'
import { MemberLabel } from '@/components/ui/member-avatar'
import { StatusBadge } from '@/components/ui/status-badge'
import { requirePagePermission } from '@/lib/auth'
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_STATUS_LABELS,
  EXPENSE_STATUSES,
} from '@/lib/finance'
import { formatAmount } from '@/lib/finance/list-totals'
import {
  getExpensesPage,
  getExpenseTeamMembers,
  parseExpenseListSearchParams,
} from '@/lib/finance/queries'
import { EXPENSE_LIST_PAGE_SIZE } from '@/lib/finance/types'
import { can } from '@/lib/permissions'
import { EXPENSE_STATUS } from '@/lib/status'
import { formatDate } from '@/lib/utils'

import { ExpenseListActions } from './_components/expense-list-actions'

export const metadata = { title: 'Gastos · doscientos' }
export const dynamic = 'force-dynamic'

const CATEGORY_FILTER_OPTIONS = EXPENSE_CATEGORIES.map((c) => ({
  value: c,
  label: EXPENSE_CATEGORY_LABELS[c],
}))
const STATUS_FILTER_OPTIONS = EXPENSE_STATUSES.map((s) => ({
  value: s,
  label: EXPENSE_STATUS_LABELS[s],
}))

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [sp, user] = await Promise.all([searchParams, requirePagePermission('finance.read')])
  const params = parseExpenseListSearchParams(sp)
  const [{ expenses, count, totals, years, error }, teamMembers] = await Promise.all([
    getExpensesPage(params),
    getExpenseTeamMembers(),
  ])
  const members = new Map(teamMembers.map((member) => [member.id, member]))
  const canEdit = can(user.role, 'finance.write')
  const canDelete = user.role === 'owner' || user.role === 'admin'
  const createAction = canEdit ? (
    <Button asChild size="sm">
      <Link href="/finance/expenses/new">
        <Plus className="size-4" aria-hidden /> Nuevo gasto
      </Link>
    </Button>
  ) : null

  return (
    <ListPage
      title="Gastos"
      description="Consulta los gastos por proveedor, categoría y estado de pago."
      breadcrumbs={[{ label: 'Finanzas', href: '/finance' }, { label: 'Gastos' }]}
      actions={createAction}
      empty="Aún no hay gastos."
      emptyDescription="Al registrar un gasto verás aquí su base, impuestos e importe final."
      emptyAction={createAction}
      error={error ?? undefined}
      searchKey="q"
      searchPlaceholder="Buscar por proveedor…"
      filters={[
        { key: 'year', label: 'Año', options: years.map((y) => ({ value: y, label: y })) },
        { key: 'category', label: 'Categoría', options: CATEGORY_FILTER_OPTIONS },
        { key: 'status', label: 'Estado', options: STATUS_FILTER_OPTIONS },
      ]}
      pagination={{ page: params.page, pageSize: EXPENSE_LIST_PAGE_SIZE, total: count }}
      sortState={{ sort: params.sort, dir: params.dir }}
      columns={[
        { key: 'proveedor', label: 'Proveedor', sortKey: 'vendor' },
        { key: 'fecha', label: 'Fecha', sortKey: 'expense_date' },
        { key: 'categoria', label: 'Categoría', sortKey: 'category' },
        { key: 'estado', label: 'Estado', sortKey: 'status' },
        { key: 'pagado_por', label: 'Pagado por' },
        { key: 'base', label: 'Base', align: 'right', sortKey: 'subtotal' },
        { key: 'impuestos', label: 'Impuestos', align: 'right', sortKey: 'tax_amount' },
        { key: 'total', label: 'Total', align: 'right', sortKey: 'total' },
      ]}
      totals={
        totals?.map(({ currency, subtotal, tax, total }) => ({
          label: totals.length > 1 ? `Total filtrado · ${currency}` : 'Total filtrado',
          values: {
            base: formatAmount(subtotal, currency),
            impuestos: formatAmount(tax, currency),
            total: formatAmount(total, currency),
          },
        })) ?? [{ label: 'Total filtrado', values: { total: 'No disponible' } }]
      }
      rows={expenses.map((e) => {
        const payer = e.paid_by_member_id ? members.get(e.paid_by_member_id) : null
        return {
          id: e.id,
          href: `/finance/expenses/${e.id}`,
          cells: {
            proveedor: { content: e.vendor },
            fecha: { content: formatDate(e.expense_date) },
            categoria: { content: EXPENSE_CATEGORY_LABELS[e.category] ?? e.category },
            estado: { content: <StatusBadge key={e.id} meta={EXPENSE_STATUS} value={e.status} /> },
            pagado_por: {
              content:
                e.payment_source === 'member' ? (
                  payer ? (
                    <MemberLabel key={e.id} member={payer} size="sm" />
                  ) : (
                    'Miembro del equipo'
                  )
                ) : (
                  <span
                    key={e.id}
                    className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
                  >
                    <Building2 className="size-3.5" aria-hidden /> Empresa
                  </span>
                ),
            },
            base: { content: formatAmount(e.subtotal, e.currency) },
            impuestos: { content: formatAmount(e.tax_amount, e.currency) },
            total: {
              content: (
                <span key={e.id} className="font-medium text-foreground">
                  {formatAmount(e.total, e.currency)}
                </span>
              ),
            },
          },
          rowActions: canEdit ? (
            <ExpenseListActions id={e.id} vendor={e.vendor} canDelete={canDelete} />
          ) : null,
        }
      })}
    />
  )
}
