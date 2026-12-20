import Link from 'next/link'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { getFinanceMonthlySeries } from '@/lib/finance/queries'

import { FinanceChartLazy } from '../finance-charts-lazy'

export async function FinanceOverviewChart() {
  const series = await getFinanceMonthlySeries()

  return (
    <Card className="gap-3 rounded-lg shadow-none">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <div>
            <CardTitle>Evolución de ingresos y gastos</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">Últimos 6 meses</p>
          </div>
          <Link href="/finance/expenses" className="text-xs text-muted-foreground hover:underline">
            Ver todos los gastos →
          </Link>
        </div>
      </CardHeader>
      <CardContent>
        <FinanceChartLazy data={series} />
      </CardContent>
    </Card>
  )
}
