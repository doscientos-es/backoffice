import Link from 'next/link'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { requireUser } from '@/lib/auth'
import { EXPENSE_CATEGORY_LABELS } from '@/lib/finance'
import { formatAmount } from '@/lib/finance/list-totals'
import { getFinanceDetails } from '@/lib/finance/queries'
import { can } from '@/lib/permissions'
import { formatDate, formatEUR } from '@/lib/utils'

import { ExpenseListActions } from '../expenses/_components/expense-list-actions'
import { FinanceCategoryChartLazy } from '../finance-charts-lazy'

type Props = { since: string; until: string; rangeLabel: string }

export async function FinanceDetails({ since, until, rangeLabel }: Props) {
  const user = await requireUser()
  const { topCategories, recentExpenses, recentInvoices, memberContributions } =
    await getFinanceDetails(since, until)
  const canEdit = can(user.role, 'finance.write')
  const canDelete = user.role === 'owner' || user.role === 'admin'

  const categorySlices = topCategories.map(([cat, total]) => ({
    name: EXPENSE_CATEGORY_LABELS[cat] ?? cat,
    value: total,
  }))
  const memberBars = [...memberContributions].sort(
    (a, b) => a.currency.localeCompare(b.currency) || b.total - a.total,
  )

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Gasto por categoría · {rangeLabel.toLowerCase()}</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            {categorySlices.length === 0 ? (
              <p className="px-6 py-2 text-sm text-muted-foreground">Sin gastos en este periodo.</p>
            ) : (
              <FinanceCategoryChartLazy data={categorySlices} />
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>Últimas facturas emitidas</CardTitle>
              <Link href="/invoices" className="text-xs font-medium text-primary hover:underline">
                Ver todas →
              </Link>
            </div>
          </CardHeader>
          <CardContent className="px-0">
            {recentInvoices.length === 0 ? (
              <p className="px-6 py-2 text-sm text-muted-foreground">Sin facturas recientes.</p>
            ) : (
              <ul className="divide-y divide-border">
                {recentInvoices.map((inv) => (
                  <li
                    key={inv.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-6"
                  >
                    <Link
                      prefetch={false}
                      href={`/invoices/${inv.id}`}
                      className="min-w-0 truncate font-medium hover:underline"
                    >
                      {inv.full_number ?? '—'}
                      {inv.client_name ? (
                        <span className="ml-2 text-muted-foreground">· {inv.client_name}</span>
                      ) : null}
                    </Link>
                    <span className="shrink-0 tabular-nums">{formatEUR(inv.total)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Últimos gastos</CardTitle>
            <Link
              href="/finance/expenses"
              className="text-xs text-muted-foreground hover:underline"
            >
              Ver todos →
            </Link>
          </div>
        </CardHeader>
        <CardContent className="px-0">
          {recentExpenses.length === 0 ? (
            <p className="px-6 py-2 text-sm text-muted-foreground">Sin gastos aún.</p>
          ) : (
            <ul className="divide-y divide-border">
              {recentExpenses.map((e) => (
                <li
                  key={e.id}
                  className="group flex items-center justify-between gap-2 px-4 py-2.5 text-sm sm:px-6"
                >
                  <Link
                    prefetch={false}
                    href={`/finance/expenses/${e.id}`}
                    className="min-w-0 truncate font-medium hover:underline"
                  >
                    {e.vendor}
                    <span className="block truncate text-xs text-muted-foreground sm:ml-2 sm:inline">
                      {EXPENSE_CATEGORY_LABELS[e.category] ?? e.category} ·{' '}
                      {formatDate(e.expense_date)}
                    </span>
                  </Link>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-medium tabular-nums">
                      {formatAmount(e.total, e.currency)}
                    </span>
                    {canEdit ? (
                      <ExpenseListActions id={e.id} vendor={e.vendor} canDelete={canDelete} />
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {memberContributions.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Aportaciones de socios · histórico</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            <ul className="divide-y divide-border">
              {memberBars.map((m) => (
                <li
                  key={`${m.memberId}-${m.currency}`}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-6"
                >
                  <span className="truncate font-medium">{m.memberName}</span>
                  <span className="shrink-0 tabular-nums">{formatAmount(m.total, m.currency)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
