import { ChevronDown, Hourglass, TrendingDown, TrendingUp } from 'lucide-react'

import { StatCard } from '@/components/layout/stat-card'
import { formatAmount } from '@/lib/finance/list-totals'
import { getFinanceKpis } from '@/lib/finance/queries'
import { formatEUR } from '@/lib/utils'

type Props = { since: string; until: string; rangeLabel: string }

export async function FinanceKpis({ since, until, rangeLabel }: Props) {
  const {
    revenueMonth,
    expenseMonth,
    otherExpenses,
    netMonth,
    margin,
    cashCollected,
    pendingCollection,
  } = await getFinanceKpis(since, until)

  return (
    <div className="space-y-2.5">
      <div className="grid min-w-0 gap-2.5 sm:grid-cols-3">
        <StatCard
          label="Facturado (con IVA)"
          value={formatEUR(revenueMonth)}
          icon={TrendingUp}
          href="/invoices"
          hint={rangeLabel}
        />
        <StatCard
          label="Gastos (con IVA)"
          value={formatEUR(expenseMonth)}
          icon={TrendingDown}
          href="/finance/expenses"
          hint="Sin gastos cancelados"
        />
        <StatCard
          label="Pendiente de cobro"
          value={formatEUR(pendingCollection)}
          icon={Hourglass}
          tone={pendingCollection > 0 ? 'warning' : 'info'}
          hint="Saldo actual · todas las facturas abiertas"
        />
      </div>
      {otherExpenses.length ? (
        <p className="text-xs text-muted-foreground">
          Gastos fuera del resumen en euros ·{' '}
          {otherExpenses.map(({ key, total }) => formatAmount(total, key)).join(' · ')}
        </p>
      ) : null}
      <details className="group rounded-lg border border-border bg-card">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 text-sm font-medium hover:bg-muted/40 [&::-webkit-details-marker]:hidden">
          Más cifras del periodo
          <ChevronDown className="size-4 text-muted-foreground group-open:rotate-180" aria-hidden />
        </summary>
        <dl className="grid gap-3 border-t border-border px-4 py-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Cobrado vía pasarela</dt>
            <dd className="font-semibold tabular-nums">{formatEUR(cashCollected)}</dd>
            <dd className="text-xs text-muted-foreground">Pagos confirmados del periodo</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Facturado menos gastos</dt>
            <dd className="font-semibold tabular-nums">{formatEUR(netMonth)}</dd>
            <dd className="text-xs text-muted-foreground">Importes con impuestos</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Margen sobre lo facturado</dt>
            <dd className="font-semibold tabular-nums">
              {margin == null
                ? '—'
                : `${margin.toLocaleString('es-ES', { maximumFractionDigits: 1 })} %`}
            </dd>
          </div>
        </dl>
      </details>
    </div>
  )
}
