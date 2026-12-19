import { Plus } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'

import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { SectionBoundary } from '@/components/ui/error-boundary'
import { Skeleton } from '@/components/ui/skeleton'
import { requirePagePermission } from '@/lib/auth'
import { financeRangeToDates, parseFinanceRange } from '@/lib/finance/range'
import { can } from '@/lib/permissions'

import { CommandCenter } from './_components/command-center'
import { FinanceDetails } from './_components/finance-details'
import { FinanceKpis } from './_components/finance-kpis'
import { FinanceOverviewChart } from './_components/finance-overview-chart'
import { FinanceRangeSelector } from './_components/finance-range-selector'
import { ChartSkeleton, DetailsSkeleton, KpisSkeleton } from './_components/finance-skeletons'
import { QuarterlyHandoff } from './_components/quarterly-handoff'
import { QuarterlyVatForecast } from './_components/quarterly-vat-forecast'

export const metadata: Metadata = { title: 'Finanzas · doscientos' }
export const dynamic = 'force-dynamic'

type SearchParams = Promise<{ range?: string }>

export default async function FinancePage({ searchParams }: { searchParams: SearchParams }) {
  const [user, sp] = await Promise.all([requirePagePermission('finance.read'), searchParams])
  const range = parseFinanceRange(sp.range)
  const { since, until, label: rangeLabel } = financeRangeToDates(range)

  return (
    <div className="mx-auto flex w-full max-w-[96rem] flex-col gap-6">
      <PageHeader
        title="Finanzas"
        actions={
          <>
            <Button asChild size="sm" variant="outline">
              <Link href="/finance/expenses">Gastos</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href="/finance/received-invoices">Facturas recibidas</Link>
            </Button>
            {can(user.role, 'finance.write') ? (
              <Button asChild size="sm">
                <Link href="/finance/expenses/new" prefetch={false}>
                  <Plus aria-hidden className="size-4" />
                  Nuevo gasto
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      <section aria-labelledby="finance-summary" className="grid min-w-0 grid-cols-1 gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="finance-summary" className="text-lg font-semibold tracking-tight">
            Resumen
          </h2>
          <FinanceRangeSelector current={range} />
        </div>
        <SectionBoundary
          key={`kpis-${since}-${until}`}
          pending={<KpisSkeleton />}
          label="No se pudo cargar el resumen"
        >
          <FinanceKpis since={since} until={until} rangeLabel={rangeLabel} />
        </SectionBoundary>
        <SectionBoundary
          key={`metrics-${since}-${until}`}
          pending={<Skeleton className="h-44 rounded-xl" />}
          label="No se pudo calcular la rentabilidad"
        >
          <CommandCenter since={since} until={until} />
        </SectionBoundary>
      </section>

      <SectionBoundary pending={null} label="No se pudo cargar el cierre trimestral">
        <QuarterlyHandoff />
      </SectionBoundary>
      <SectionBoundary pending={null} label="No se pudo calcular la previsión de IVA">
        <QuarterlyVatForecast />
      </SectionBoundary>

      <SectionBoundary pending={<ChartSkeleton />} label="No se pudo cargar el gráfico">
        <FinanceOverviewChart />
      </SectionBoundary>

      <SectionBoundary
        key={`details-${since}-${until}`}
        pending={<DetailsSkeleton />}
        label="No se pudieron cargar los detalles"
      >
        <FinanceDetails since={since} until={until} rangeLabel={rangeLabel} />
      </SectionBoundary>
    </div>
  )
}
