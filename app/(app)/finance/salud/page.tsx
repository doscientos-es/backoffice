import type { Metadata } from 'next'
import Link from 'next/link'

import { PageHeader } from '@/components/layout/page-header'
import { StatCard } from '@/components/layout/stat-card'
import { requirePagePermission } from '@/lib/auth'
import { getFinancialHealth, resolveFinancialHealthInput } from '@/lib/finance/health-query'
import { financeRangeToDates, parseFinanceRange } from '@/lib/finance/range'
import { createServerClient } from '@/lib/supabase/server'
import { formatEUR } from '@/lib/utils'

import { FinanceNav } from '../_components/finance-nav'
import { FinanceRangeSelector } from '../_components/finance-range-selector'

export const metadata: Metadata = { title: 'Salud del negocio · doscientos' }
export const dynamic = 'force-dynamic'

const money = (value: number | null) => (value === null ? '—' : formatEUR(value))
const pct = (value: number | null) =>
  value === null ? '—' : `${value.toLocaleString('es-ES', { maximumFractionDigits: 1 })}%`
const monthLabel = (month: string) =>
  new Intl.DateTimeFormat('es-ES', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(month + '-01T00:00:00Z'),
  )

export default async function BusinessHealthPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>
}) {
  await requirePagePermission('finance.read')
  const range = parseFinanceRange((await searchParams).range)
  const { since, until, label } = financeRangeToDates(range)
  const db = await createServerClient()
  const report = await getFinancialHealth(
    db,
    resolveFinancialHealthInput({ from: since, to: until }),
  )
  const { profit, cash, recurring, quarter, quality } = report

  return (
    <div className="mx-auto flex w-full max-w-[96rem] flex-col gap-6">
      <PageHeader title="Salud del negocio" />
      <FinanceNav current="health" range={range} />
      <section aria-labelledby="profit-title" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="profit-title" className="text-lg font-semibold">
            Resultados sin IVA
          </h2>
          <FinanceRangeSelector current={range} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Facturación neta"
            value={money(profit.invoicedNet)}
            hint={label}
            href="/invoices"
          />
          <StatCard
            label="Gastos registrados"
            value={money(profit.recordedExpensesNet)}
            hint="Base imponible · incluye nóminas registradas"
            href="/finance/expenses"
          />
          <StatCard
            label="Resultado operativo estimado"
            value={money(profit.operatingProxy)}
            hint="Aproximación al EBITDA, no contable"
            tone={profit.operatingProxy < 0 ? 'danger' : 'success'}
          />
          <StatCard
            label="Margen operativo estimado"
            value={pct(profit.operatingProxyMarginPct)}
            hint="Sobre la facturación neta"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard
            density="compact"
            label="Resultado tras todos los gastos registrados"
            value={money(profit.recordedBalanceNet)}
          />
          <StatCard
            density="compact"
            label="Nóminas y colaboradores registrados"
            value={money(profit.salaryExpenseNet)}
          />
          <StatCard
            density="compact"
            label="Peso del mayor cliente"
            value={pct(profit.topClientSharePct)}
            hint={`${profit.activeClients} clientes facturados`}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          {profit.recordedHours ?? 0} h registradas · {money(profit.netRevenuePerRecordedHour)}/h
          facturada (estimación, no tarifa). El resultado operativo excluye hardware, impuestos y
          otros gastos por clasificar ({money(profit.excludedUnclassifiedNet)} en{' '}
          {profit.unclassifiedCount} registros). No es un cierre contable ni incluye el coste
          teórico de horas.{' '}
          <Link
            href="/finance/portfolio"
            className="text-primary underline-offset-4 hover:underline"
          >
            Consultar rentabilidad por proyecto
          </Link>
          .
        </p>
      </section>
      <section aria-labelledby="cash-title" className="space-y-3">
        <h2 id="cash-title" className="text-lg font-semibold">
          Tesorería registrada
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Cobros del periodo"
            value={money(cash.collectedGross)}
            hint="Pasarela y saldo marcado como pagado"
          />
          <StatCard
            label="Pagos de empresa registrados"
            value={money(cash.paidGross)}
            hint="No incluye anticipos de socios"
          />
          <StatCard
            label="Pendiente de cobro"
            value={money(cash.pendingCollection)}
            hint={`${money(cash.overdueCollection)} vencidos`}
            tone={cash.overdueCollection > 0 ? 'warning' : 'default'}
          />
          <StatCard
            label="Pendiente de pago"
            value={money(cash.pendingPayables)}
            hint={`${money(cash.overduePayables)} vencidos`}
            tone={cash.overduePayables > 0 ? 'warning' : 'default'}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          Flujo neto registrado: {money(cash.recordedNetFlow)}. Sin conciliación bancaria; los
          saldos pendientes son a fecha de hoy. Sin vencimiento: {money(cash.undatedCollection)} por
          cobrar y {money(cash.undatedPayables)} por pagar.
        </p>
      </section>
      <section aria-labelledby="payroll-title" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="payroll-title" className="text-lg font-semibold">
            Nóminas y previsión de personal
          </h2>
          <Link href="/settings/team" className="text-sm text-primary hover:underline">
            Administrar equipo
          </Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Bruto mensual previsto"
            value={money(recurring.payroll.grossMonthly)}
            hint={`${recurring.payroll.plannedCount} sueldos activos`}
          />
          <StatCard
            label="Neto mensual previsto"
            value={money(recurring.payroll.netMonthly)}
            hint="Importe previsto de abono a personas"
          />
          <StatCard
            label="Coste empresarial mínimo"
            value={money(recurring.payroll.costMonthlyFloor)}
            hint={`${recurring.payroll.unknownEmployerCostCount} costes completos por confirmar`}
          />
          <StatCard
            label="Nómina aún no registrada"
            value={money(recurring.payroll.costNotYetRecorded)}
            hint="Compromiso previsto, no gasto pagado"
          />
        </div>
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full min-w-[35rem] text-sm tabular-nums">
            <caption className="px-4 py-3 text-left font-medium">
              Previsión mensual de costes y resultados
            </caption>
            <thead className="border-y bg-muted/40 text-xs text-muted-foreground">
              <tr>
                {[
                  'Mes',
                  'Coste nóminas mínimo',
                  'Nómina aún no registrada',
                  'Pagos pendientes + nómina estimada',
                  'Estructura operativa mínima',
                  'Resultado escenario máximo',
                ].map((label, i) => (
                  <th
                    key={label}
                    scope="col"
                    className={`px-3 py-2 ${i ? 'text-right' : 'text-left'}`}
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {recurring.monthly.map((row) => (
                <tr key={row.month} className="border-b last:border-b-0">
                  <th scope="row" className="px-3 py-3 text-left capitalize">
                    {monthLabel(row.month)}
                  </th>
                  {[
                    ['payroll', row.payrollCostFloor],
                    ['unrecorded', row.payrollCostNotYetRecorded],
                    ['outgoing', row.pendingPayablesPlusPayrollFloor],
                    ['overhead', row.operatingCostScenarioFloor],
                    ['result', row.operatingResultScenarioUpperBound],
                  ].map(([key, value]) => (
                    <td key={String(key)} className="px-3 py-3 text-right whitespace-nowrap">
                      {money(value as number | null)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-4 py-3 text-xs text-muted-foreground">
            {recurring.payroll.note} La estructura usa los últimos tres meses de gastos sin proyecto
            y sustituye las nóminas contabilizadas por el coste proyectado. El resultado máximo del
            escenario no incluye gastos por clasificar ni futuros gastos variables.
          </p>
        </div>
      </section>
      <section aria-labelledby="recurring-title" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="recurring-title" className="text-lg font-semibold">
            Ingresos recurrentes y previsiones
          </h2>
          <Link
            href="/subscriptions"
            className="text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            Ver suscripciones
          </Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="MRR · equivalente mensual"
            value={money(recurring.mrr)}
            hint={`${recurring.activeCount} suscripciones activas`}
          />
          <StatCard
            label="ARR · equivalente anual"
            value={money(recurring.arr)}
            hint="Ritmo actual sin IVA; no garantía de ingreso"
          />
          <StatCard
            label="Periodos anteriores sin emitir"
            value={money(recurring.backlogNet)}
            hint="Borradores o periodos no generados, sin IVA"
            tone={recurring.backlogNet > 0 ? 'warning' : 'default'}
          />
          <StatCard
            label="Cobertura de estructura"
            value={pct(recurring.overheadCoveragePct)}
            hint={`Estructura mínima prevista: ${money(recurring.projectedMonthlyOverheadFloor)}/mes`}
          />
        </div>
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full min-w-[54rem] text-sm tabular-nums">
            <caption className="px-4 py-3 text-left font-medium">
              Calendario de facturación y vencimientos · próximos seis meses
            </caption>
            <thead className="border-y border-border bg-muted/40 text-xs text-muted-foreground">
              <tr>
                {[
                  'Mes',
                  'Suscripciones emitidas',
                  'Borradores',
                  'Por generar',
                  'Total recurrente sin IVA',
                  'Total con IVA',
                  'Cobro recurrente potencial¹',
                  'Cobros pendientes²',
                  'Pagos pendientes²',
                  'Escenario ingresos³',
                ].map((heading, i) => (
                  <th
                    key={heading}
                    scope="col"
                    className={`px-3 py-2 font-medium ${i ? 'text-right' : 'text-left'}`}
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {recurring.monthly.map((row) => (
                <tr key={row.month} className="border-b border-border last:border-b-0">
                  <th
                    scope="row"
                    className="px-3 py-3 text-left font-medium whitespace-nowrap capitalize"
                  >
                    {monthLabel(row.month)}
                  </th>
                  {[
                    row.issuedNet,
                    row.draftNet,
                    row.scheduledNet,
                    row.recurringNet,
                    row.recurringGross,
                    row.recurringPotentialCollectionGross,
                    row.openReceiptsGross,
                    row.pendingPayablesGross,
                    row.revenueScenarioNet,
                  ].map((amount, i) => (
                    <td
                      key={i}
                      className={`px-3 py-3 text-right whitespace-nowrap ${i === 3 ? 'font-semibold' : ''}`}
                    >
                      {money(amount)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="space-y-1 px-4 py-3 text-xs text-muted-foreground">
            <p>
              ¹ Cobros de suscripciones con vencimiento registrado + borradores y periodos por
              generar en su mes de facturación. No incluye atrasos; no es una fecha de cobro
              garantizada.
            </p>
            <p>
              ² Facturas y gastos existentes por vencimiento, con IVA. No incluye los vencidos, sin
              fecha o futuros periodos aún no emitidos.
            </p>
            <p>
              ³ Escenario orientativo: suscripciones del mes + media de facturación no recurrente de
              los tres meses cerrados anteriores (
              {money(recurring.historicalNonRecurringMonthlyNet)}/mes). No estima cuándo se cobrará
              ni garantiza ventas futuras.
            </p>
          </div>
        </div>
      </section>
      <section aria-labelledby="goal-title" className="space-y-3">
        <h2 id="goal-title" className="text-lg font-semibold">
          Objetivo del trimestre actual
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Meta automática orientativa"
            value={money(quarter.target)}
            hint={`Trimestre anterior + ${quarter.growthPct}%`}
          />
          <StatCard
            label="Facturado este trimestre"
            value={money(quarter.actual)}
            hint={`Avance: ${pct(quarter.progressPct)}`}
          />
          <StatCard
            label="Proyección al cierre"
            value={money(quarter.projected)}
            hint="Proyección lineal por días transcurridos"
          />
          <StatCard
            label="Pendiente para alcanzar la meta"
            value={money(quarter.remaining)}
            hint={`${money(quarter.neededPerWeek)} por semana restante`}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          Base anterior: {money(quarter.baselineRevenue)} ({quarter.baselineMonths}/3 meses con
          facturas). La meta se calcula automáticamente si hay datos de los tres meses; no modifica
          los objetivos manuales.
        </p>
      </section>
      <section
        aria-labelledby="quality-title"
        className="rounded-lg border border-border bg-card p-4 text-sm"
      >
        <h2 id="quality-title" className="font-semibold">
          Calidad de los datos
        </h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
          {quality.noSalaryExpenses ? (
            <li>
              No hay gastos de nómina o colaboradores registrados en el periodo; el resultado podría
              sobreestimarse.
            </li>
          ) : null}
          <li>
            {quality.excludedCurrencyCount} registros en otras monedas, fuera de los indicadores en
            euros.
          </li>
          <li>
            {quality.paidWithoutDate} facturas y {quality.expensesPaidWithoutDate} gastos pagados
            sin fecha de pago registrada.
          </li>
          <li>
            {quality.cashRectificationsExcluded} documentos rectificativos u originales rectificados
            fuera del cálculo de tesorería; requieren conciliación.
          </li>
          {quality.scheduleTruncated > 0 ? (
            <li>
              {quality.scheduleTruncated} calendarios demasiado antiguos para proyectar completos.
            </li>
          ) : null}
          <li>
            Solo suscripciones vinculadas al backoffice; ingresos recurrentes de plataformas
            externas sin contrato asociado no se proyectan.
          </li>
        </ul>
      </section>
    </div>
  )
}
