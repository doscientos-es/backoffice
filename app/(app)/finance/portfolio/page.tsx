import type { Metadata } from 'next'
import Link from 'next/link'

import { PageHeader } from '@/components/layout/page-header'
import { RecordTable } from '@/components/layout/record-table'
import { Badge } from '@/components/ui/badge'
import { SectionBoundary } from '@/components/ui/error-boundary'
import { requirePagePermission } from '@/lib/auth'
import { getProjectPortfolio } from '@/lib/finance/portfolio'
import { cn, formatEUR } from '@/lib/utils'

export const metadata: Metadata = { title: 'Portfolio · doscientos' }
export const dynamic = 'force-dynamic'

function MarginBadge({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="text-muted-foreground">—</span>
  const positive = pct >= 0
  return (
    <Badge variant={pct >= 30 ? 'success' : pct >= 0 ? 'warning' : 'destructive'}>
      {positive ? '+' : ''}
      {pct.toFixed(1)}%
    </Badge>
  )
}

async function PortfolioTable() {
  const rows = await getProjectPortfolio()

  // Sort: by margin descending (negative margins last)
  const sorted = [...rows].sort((a, b) => b.margin - a.margin)

  return (
    <RecordTable
      title="Rentabilidad por proyecto"
      view="project-portfolio"
      placeholder="Buscar por proyecto o cliente…"
      empty="Aún no hay proyectos con datos económicos."
      columns={[
        { key: 'project', label: 'Proyecto', minWidth: '11rem' },
        { key: 'client', label: 'Cliente', filter: true },
        { key: 'revenue', label: 'Facturado', format: 'money', total: 'sum' },
        { key: 'hours', label: 'Horas', format: 'hours', total: 'sum' },
        { key: 'cost', label: 'Coste total', format: 'money', total: 'sum' },
        { key: 'margin', label: 'Margen', format: 'money', total: 'sum' },
        {
          key: 'percentage',
          label: 'Margen %',
          format: 'percent',
          total: { numerator: 'margin', denominator: 'revenue', scale: 100 },
        },
      ]}
      rows={sorted.map((row) => ({
        id: row.id,
        cells: {
          project: {
            value: row.name,
            content: (
              <Link
                key={row.id}
                href={`/projects/${row.id}`}
                prefetch={false}
                className="hover:underline"
              >
                {row.name}
              </Link>
            ),
          },
          client: {
            value: row.clientName,
            content: row.clientId ? (
              <Link
                key={row.clientId}
                href={`/clients/${row.clientId}`}
                prefetch={false}
                className="hover:underline"
              >
                {row.clientName ?? '—'}
              </Link>
            ) : (
              row.clientName
            ),
          },
          revenue: row.revenue,
          hours: row.hours,
          cost: row.totalCost,
          margin: {
            value: row.margin,
            content: (
              <span
                key="margin"
                className={cn(
                  'font-medium',
                  row.margin >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-destructive',
                )}
              >
                {formatEUR(row.margin)}
              </span>
            ),
          },
          percentage: {
            value: row.marginPct,
            content: <MarginBadge key="rate" pct={row.marginPct} />,
          },
        },
      }))}
    />
  )
}

function TableSkeleton() {
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="divide-y divide-border">
        {Array.from({ length: 6 }).map((_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: skeleton
          <div key={i} className="flex gap-4 px-4 py-3">
            <div className="h-4 w-40 animate-pulse rounded bg-muted" />
            <div className="h-4 w-24 animate-pulse rounded bg-muted" />
            <div className="ml-auto h-4 w-16 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </div>
    </div>
  )
}

export default async function PortfolioPage() {
  await requirePagePermission('finance.read')

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={[{ label: 'Finanzas', href: '/finance' }, { label: 'Rentabilidad' }]}
        title="Rentabilidad por proyecto"
        description="El margen descuenta el coste de las horas y los gastos directos de la facturación."
      />
      <SectionBoundary pending={<TableSkeleton />} label="No se pudo cargar el portfolio">
        <PortfolioTable />
      </SectionBoundary>
    </div>
  )
}
