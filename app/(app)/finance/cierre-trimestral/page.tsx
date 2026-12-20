import type { Metadata } from 'next'

import { PageHeader } from '@/components/layout/page-header'
import { SectionBoundary } from '@/components/ui/error-boundary'
import { Skeleton } from '@/components/ui/skeleton'
import { requirePagePermission } from '@/lib/auth'
import { parseFinanceRange } from '@/lib/finance/range'

import { FinanceNav } from '../_components/finance-nav'
import { QuarterlyHandoff } from '../_components/quarterly-handoff'
import { QuarterlyVatForecast } from '../_components/quarterly-vat-forecast'

export const metadata: Metadata = { title: 'IVA y cierre trimestral · doscientos' }
export const dynamic = 'force-dynamic'

export default async function QuarterlyClosingPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string | string[] }>
}) {
  const [user, params] = await Promise.all([requirePagePermission('finance.read'), searchParams])

  return (
    <div className="mx-auto flex w-full max-w-[96rem] flex-col gap-5">
      <PageHeader title="Finanzas" />
      <FinanceNav current="tax" range={parseFinanceRange(params.range)} />
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <SectionBoundary
          pending={<Skeleton className="h-52 rounded-lg" />}
          label="No se pudo calcular la previsión de IVA"
        >
          <QuarterlyVatForecast />
        </SectionBoundary>
        <SectionBoundary
          pending={<Skeleton className="h-48 rounded-lg" />}
          label="No se pudo cargar el envío trimestral"
        >
          <QuarterlyHandoff canSend={user.role === 'owner' || user.role === 'admin'} />
        </SectionBoundary>
      </div>
    </div>
  )
}
