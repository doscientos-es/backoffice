import { ArrowUpRight } from 'lucide-react'
import Link from 'next/link'

import { getCommandCenterMetrics } from '@/lib/finance/command-center'
import { formatEUR } from '@/lib/utils'

export async function CommandCenter({ since, until }: { since: string; until: string }) {
  const metrics = await getCommandCenterMetrics(since, until)
  const gross = metrics.revenue - metrics.directCosts
  const lines = [
    { label: 'Margen bruto', value: gross, hint: 'Ingresos menos costes directos' },
    {
      label: 'Resultado tras costes fijos',
      value: gross - metrics.fixedCosts,
      hint: 'Antes de impuestos',
    },
    {
      label: 'Factura media',
      value: metrics.invoiceCount ? metrics.revenue / metrics.invoiceCount : null,
      hint: `${metrics.invoiceCount} ${metrics.invoiceCount === 1 ? 'factura' : 'facturas'}`,
    },
    {
      label: 'Coste publicitario por cliente',
      value: metrics.wonLeads ? metrics.adSpend / metrics.wonLeads : null,
      hint: `${metrics.wonLeads} ${metrics.wonLeads === 1 ? 'cliente ganado' : 'clientes ganados'}`,
    },
  ]
  return (
    <section
      className="min-w-0 rounded-xl border border-border bg-card shadow-xs"
      aria-labelledby="command-center-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 pt-3">
        <h3 id="command-center-title" className="text-base font-semibold">
          Rentabilidad sin IVA
        </h3>
        <Link
          href="/finance/portfolio"
          prefetch={false}
          className="inline-flex min-h-9 items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          Ver por proyecto <ArrowUpRight aria-hidden className="size-4" />
        </Link>
      </div>
      <dl className="grid grid-cols-1 gap-y-4 py-4 sm:grid-cols-2 xl:grid-cols-4">
        {lines.map(({ label, value, hint }) => (
          <div key={label} className="min-w-0 px-4 sm:even:border-l xl:not-first:border-l">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-xl font-semibold tracking-tight tabular-nums">
              {value == null ? '—' : formatEUR(value)}
            </dd>
            <dd className="mt-1 text-xs text-muted-foreground">{hint}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-x-6 gap-y-1 rounded-b-xl border-t border-border/70 bg-muted/40 px-4 py-3 text-xs text-muted-foreground tabular-nums">
        <span>Costes directos {formatEUR(metrics.directCosts)}</span>
        <span>Costes fijos {formatEUR(metrics.fixedCosts)}</span>
        <span>Publicidad {formatEUR(metrics.adSpend)}</span>
        <span>
          {metrics.hours.toLocaleString('es-ES', { maximumFractionDigits: 2 })} h registradas
        </span>
      </div>
    </section>
  )
}
