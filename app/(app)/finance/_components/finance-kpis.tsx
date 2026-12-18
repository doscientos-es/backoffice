import { HandCoins, Hourglass, Percent, Receipt, TrendingDown, TrendingUp } from 'lucide-react'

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
    <div className="space-y-3">
      <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          label="Facturado"
          value={formatEUR(revenueMonth)}
          icon={TrendingUp}
          href="/invoices"
          hint={rangeLabel}
        />
        <StatCard
          label="Gastos"
          value={formatEUR(expenseMonth)}
          icon={TrendingDown}
          href="/finance/expenses"
          hint="Sin gastos cancelados"
        />
        <StatCard
          label="Facturado menos gastos"
          value={formatEUR(netMonth)}
          icon={Receipt}
          tone={netMonth < 0 ? 'danger' : 'success'}
          hint="Importes con impuestos"
        />
        <StatCard
          label="Cobrado"
          value={formatEUR(cashCollected)}
          icon={HandCoins}
          hint="Pagos confirmados del periodo"
        />
        <StatCard
          label="Pendiente de cobro"
          value={formatEUR(pendingCollection)}
          icon={Hourglass}
          tone={pendingCollection > 0 ? 'warning' : 'info'}
          hint="Todas las facturas abiertas"
        />
        <StatCard
          label="Margen sobre lo facturado"
          value={
            margin == null
              ? '—'
              : `${margin.toLocaleString('es-ES', { maximumFractionDigits: 1 })} %`
          }
          icon={Percent}
          hint="Diferencia sobre facturación"
        />
      </div>
      {otherExpenses.length ? (
        <p className="text-sm text-muted-foreground">
          Gastos en otras monedas fuera del resumen en euros ·{' '}
          {otherExpenses.map(({ key, total }) => formatAmount(total, key)).join(' · ')}
        </p>
      ) : null}
    </div>
  )
}
