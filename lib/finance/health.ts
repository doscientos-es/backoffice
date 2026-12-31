import { deductibleExpenseVat } from './expense-tax'

/** Management reporting only. Amounts in EUR; no fiscal or banking mutations. */
export type InvoiceRecord = {
  id: string
  client_id: string | null
  status: string
  subtotal: number
  total: number
  currency: string
  issue_date: string | null
  due_date: string | null
  paid_at: string | null
  subscription_id: string | null
  subscription_period_start: string | null
  is_rectification: boolean | null
  billing_source: string | null
}
export type ExpenseRecord = {
  vat_deductible_percent?: number | null
  category: string
  status: string
  subtotal: number
  total: number
  currency: string
  expense_date: string
  due_date: string | null
  paid_at: string | null
  project_id: string | null
  payment_source: string | null
}
export type SubscriptionRecord = {
  id: string
  status: string
  amount: number
  vat_rate: number
  currency: string
  billing_cycle: string
  start_date: string
  end_date: string | null
  next_invoice_date: string
}
export type PayrollMonthRecord = {
  month: string
  planned_gross: number
  planned_net: number | null
  planned_cost_floor: number
  unknown_cost_count: number
  planned_count: number
  pending_cost_floor: number
  unaccounted_count: number
  recorded_cost: number
}
export type PaymentRecord = { invoice_id: string; amount: number; confirmed_at: string | null }

export const madridDate = (date: Date) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid', dateStyle: 'short' }).format(date)
const dayMs = 86_400_000
const time = (date: string) => Date.parse(date + 'T00:00:00Z')
const iso = (date: Date) => date.toISOString().slice(0, 10)
const shiftMonth = (month: string, offset: number) => {
  const [year = 0, m = 1] = month.split('-').map(Number)
  return iso(new Date(Date.UTC(year, m - 1 + offset, 1))).slice(0, 7)
}
const days = (from: string, to: string) => (time(to) - time(from)) / dayMs
const cents = (value: number) => {
  if (value == null || !Number.isFinite(Number(value))) throw new Error('Importe incompleto')
  return Math.round(Number(value) * 100)
}
const euros = (value: number) => value / 100
const ratio = (value: number, base: number) =>
  base > 0 ? Math.round((value / base) * 1000) / 10 : null
const sum = <T>(rows: readonly T[], get: (row: T) => number) =>
  rows.reduce((acc, row) => acc + get(row), 0)
const eur = (row: { currency: string }) => row.currency?.toUpperCase() === 'EUR'
const issued = (row: InvoiceRecord) =>
  ['issued', 'overdue', 'paid', 'rectified'].includes(row.status)
const open = (row: InvoiceRecord) => ['issued', 'overdue'].includes(row.status)
const inRange = (date: string | null, from: string, to: string) =>
  !!date && date >= from && date <= to
const paymentDate = (value: string | null) => (value ? madridDate(new Date(value)) : null)
const monthsPerCycle: Record<string, number> = { monthly: 1, quarterly: 3, yearly: 12 }

function nextPeriod(date: string, cycle: string) {
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number)
  if (cycle === 'yearly') return `${y + 1}-01-01`
  const first = new Date(Date.UTC(y, m - 1 + (monthsPerCycle[cycle] ?? 1), 1))
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  first.setUTCDate(Math.min(d, last))
  return iso(first)
}

/** Mirrors the subscription generator: annual partial periods end on January 1. */
function scheduledAmounts(subscription: SubscriptionRecord, period: string) {
  const annualStart = period.slice(0, 4) + '-01-01'
  const nextYear = nextPeriod(annualStart, 'yearly')
  const base = cents(subscription.amount)
  const net =
    subscription.billing_cycle === 'yearly'
      ? Math.round((base * days(period, nextYear)) / days(annualStart, nextYear))
      : base
  return { net, gross: net + Math.round((net * Number(subscription.vat_rate)) / 100) }
}

export function calculateFinancialHealth(input: {
  from: string
  to: string
  today: string
  months: number
  growth: number
  invoices: readonly InvoiceRecord[]
  expenses: readonly ExpenseRecord[]
  subscriptions: readonly SubscriptionRecord[]
  payments: readonly PaymentRecord[]
  recordedHours?: number
  payrollMonths?: readonly PayrollMonthRecord[]
}) {
  const { from, to, today, months, growth } = input
  if (from > to || to > today || months < 1 || months > 12 || growth < 0 || growth > 1) {
    throw new Error('Periodo de informe inválido')
  }
  const invoices = input.invoices.filter(eur)
  const expenses = input.expenses.filter((row) => eur(row) && row.status !== 'cancelled')
  const recognized = invoices.filter((row) => issued(row) && inRange(row.issue_date, from, to))
  const costs = expenses.filter((row) => inRange(row.expense_date, from, to))
  const revenue = sum(recognized, (row) => cents(row.subtotal))
  const expenseCost = (row: ExpenseRecord) =>
    cents(row.total) -
    cents(
      deductibleExpenseVat(
        (cents(row.total) - cents(row.subtotal)) / 100,
        row.vat_deductible_percent ?? 100,
      ),
    )
  const operatingCosts = sum(
    costs.filter((row) => !['taxes', 'hardware', 'other'].includes(row.category)),
    expenseCost,
  )
  const unclassified = costs.filter((row) => ['taxes', 'hardware', 'other'].includes(row.category))
  const salary = sum(
    costs.filter((row) => row.category === 'salary'),
    expenseCost,
  )
  const result = revenue - operatingCosts
  const expenseNet = sum(costs, expenseCost)
  const month = today.slice(0, 7)
  const quarter = shiftMonth(month, -((Number(month.slice(5)) - 1) % 3))
  const payrollByMonth = new Map((input.payrollMonths ?? []).map((row) => [row.month, row]))
  const previous = shiftMonth(quarter, -3)
  const nextQuarter = shiftMonth(quarter, 3)
  const nextQuarterDate = nextQuarter + '-01'
  const previousRows = invoices.filter(
    (row) =>
      issued(row) &&
      row.issue_date &&
      row.issue_date >= previous + '-01' &&
      row.issue_date < quarter + '-01',
  )
  const previousRevenue = sum(previousRows, (row) => cents(row.subtotal))
  const baselineMonths = new Set(previousRows.map((row) => row.issue_date?.slice(0, 7))).size
  const target =
    baselineMonths === 3 && previousRevenue > 0 ? Math.round(previousRevenue * (1 + growth)) : null
  const quarterRevenue = sum(
    invoices.filter((row) => issued(row) && inRange(row.issue_date, quarter + '-01', today)),
    (row) => cents(row.subtotal),
  )
  const elapsed = days(quarter + '-01', today) + 1
  const totalDays = days(quarter + '-01', nextQuarterDate)
  const remaining = target === null ? null : Math.max(0, target - quarterRevenue)
  const forecast = new Map(
    Array.from({ length: months }, (_, i) => {
      const key = shiftMonth(month, i)
      return [
        key,
        {
          month: key,
          issuedNet: 0,
          draftNet: 0,
          scheduledNet: 0,
          gross: 0,
          unissuedGross: 0,
          openRecurringReceipts: 0,
          openReceipts: 0,
          scheduledPayables: 0,
        },
      ]
    }),
  )
  const active = input.subscriptions.filter(
    (row) =>
      eur(row) &&
      row.status === 'active' &&
      row.start_date <= today &&
      (!row.end_date || row.end_date >= today),
  )
  const mrr = sum(active, (row) => cents(row.amount) / (monthsPerCycle[row.billing_cycle] ?? 1))
  const activeClients = new Set(
    recognized.filter((row) => row.client_id).map((row) => row.client_id),
  ).size
  const customerTotals = new Map<string, number>()
  for (const invoice of recognized) {
    const client = invoice.client_id
    if (client)
      customerTotals.set(client, (customerTotals.get(client) ?? 0) + cents(invoice.subtotal))
  }
  const topClientShare = ratio(Math.max(0, ...customerTotals.values()), revenue)
  const paymentsByInvoice = new Map<string, PaymentRecord[]>()
  for (const payment of input.payments) {
    const confirmedDate = paymentDate(payment.confirmed_at)
    if (!confirmedDate || confirmedDate > today) continue
    const list = paymentsByInvoice.get(payment.invoice_id) ?? []
    list.push(payment)
    paymentsByInvoice.set(payment.invoice_id, list)
  }
  let collected = 0,
    pendingCollection = 0,
    overdueCollection = 0,
    undatedCollection = 0
  let paidWithoutDate = 0,
    cashRectificationsExcluded = 0
  let backlogNet = 0,
    backlogGross = 0,
    scheduleTruncated = 0
  const seenPeriods = new Set<string>()
  for (const invoice of invoices) {
    if (invoice.status === 'cancelled') continue
    if (invoice.subscription_id && invoice.subscription_period_start) {
      seenPeriods.add(invoice.subscription_id + ':' + invoice.subscription_period_start)
      const row = forecast.get(invoice.subscription_period_start.slice(0, 7))
      if (row && (issued(invoice) || invoice.status === 'draft')) {
        if (issued(invoice)) row.issuedNet += cents(invoice.subtotal)
        else {
          row.draftNet += cents(invoice.subtotal)
          row.unissuedGross += cents(invoice.total)
        }
        row.gross += cents(invoice.total)
      } else if (invoice.status === 'draft' && invoice.subscription_period_start < month + '-01') {
        backlogNet += cents(invoice.subtotal)
        backlogGross += cents(invoice.total)
      }
    }
    if (invoice.status === 'draft') {
      // Only real, confirmed cash movements count; never recognize draft amounts as issued revenue.
      collected += sum(
        (paymentsByInvoice.get(invoice.id) ?? []).filter((payment) =>
          inRange(paymentDate(payment.confirmed_at), from, to),
        ),
        (payment) => cents(payment.amount),
      )
    }
    if (!issued(invoice)) continue
    if (invoice.is_rectification || invoice.status === 'rectified' || cents(invoice.total) < 0) {
      cashRectificationsExcluded += 1
      continue
    }
    const payments = paymentsByInvoice.get(invoice.id) ?? []
    const confirmed = sum(payments, (payment) => cents(payment.amount))
    collected += sum(
      payments.filter((payment) => inRange(paymentDate(payment.confirmed_at), from, to)),
      (payment) => cents(payment.amount),
    )
    const balance = Math.max(0, cents(invoice.total) - confirmed)
    if (invoice.status === 'paid' && balance > 0) {
      const paid = paymentDate(invoice.paid_at)
      if (!paid) paidWithoutDate += 1
      else if (inRange(paid, from, to)) collected += balance
    } else if (open(invoice) && balance > 0) {
      pendingCollection += balance
      if (!invoice.due_date) undatedCollection += balance
      else if (invoice.due_date < today) overdueCollection += balance
      else {
        const row = forecast.get(invoice.due_date.slice(0, 7))
        if (row) {
          row.openReceipts += balance
          if (invoice.subscription_id) row.openRecurringReceipts += balance
        }
      }
    }
  }
  // Existing draft/issued periods already above; only forecast ungenerated periods.
  for (const subscription of input.subscriptions) {
    if (
      !eur(subscription) ||
      subscription.status !== 'active' ||
      !monthsPerCycle[subscription.billing_cycle]
    )
      continue
    let cursor = subscription.next_invoice_date
    let count = 0
    const limit = shiftMonth(month, months) + '-01'
    while (
      cursor &&
      cursor < limit &&
      (!subscription.end_date || cursor <= subscription.end_date) &&
      count < 600
    ) {
      if (cursor >= subscription.start_date && !seenPeriods.has(subscription.id + ':' + cursor)) {
        const amount = scheduledAmounts(subscription, cursor)
        const row = forecast.get(cursor.slice(0, 7))
        if (row) {
          row.scheduledNet += amount.net
          row.gross += amount.gross
          row.unissuedGross += amount.gross
        } else if (cursor < month + '-01') {
          backlogNet += amount.net
          backlogGross += amount.gross
        }
      }
      cursor = nextPeriod(cursor, subscription.billing_cycle)
      count += 1
    }
    if (
      count === 600 &&
      cursor < limit &&
      (!subscription.end_date || cursor <= subscription.end_date)
    )
      scheduleTruncated += 1
  }
  let cashPaid = 0,
    pendingPayables = 0,
    overduePayables = 0,
    undatedPayables = 0,
    expensesPaidWithoutDate = 0
  for (const expense of expenses) {
    if (expense.status === 'paid') {
      if (expense.payment_source === 'member') continue
      if (!expense.paid_at) expensesPaidWithoutDate += 1
      else if (inRange(expense.paid_at, from, to)) cashPaid += cents(expense.total)
    } else if (expense.status === 'pending') {
      const amount = cents(expense.total)
      pendingPayables += amount
      if (!expense.due_date) undatedPayables += amount
      else if (expense.due_date < today) overduePayables += amount
      else {
        const row = forecast.get(expense.due_date.slice(0, 7))
        if (row) row.scheduledPayables += amount
      }
    }
  }
  const historical = Array.from({ length: 3 }, (_, i) => shiftMonth(month, i - 3))
  const historicalOperatingExpenses = expenses.filter(
    (row) =>
      historical.includes(row.expense_date.slice(0, 7)) &&
      !row.project_id &&
      !['taxes', 'hardware', 'other'].includes(row.category),
  )
  const overheadMonths = new Set(
    historicalOperatingExpenses.map((row) => row.expense_date.slice(0, 7)),
  ).size
  const averageOverhead =
    overheadMonths === 3 ? sum(historicalOperatingExpenses, expenseCost) / 3 : null
  // Historical non-payroll overhead includes collaborators; only specifically
  // linked employee payroll is removed before adding the current salary plan.
  const historicalPayroll = sum(historical, (key) =>
    cents(payrollByMonth.get(key)?.recorded_cost ?? 0),
  )
  const averageNonPayrollOverhead =
    averageOverhead === null ? null : Math.max(0, averageOverhead - historicalPayroll / 3)
  const currentPayroll = payrollByMonth.get(month)
  const currentPayrollFloor =
    cents(currentPayroll?.pending_cost_floor ?? 0) + cents(currentPayroll?.recorded_cost ?? 0)
  const projectedOverhead =
    averageNonPayrollOverhead === null
      ? null
      : Math.round(averageNonPayrollOverhead + currentPayrollFloor)
  const historicalRows = invoices.filter(
    (row) =>
      issued(row) &&
      row.issue_date &&
      historical.includes(row.issue_date.slice(0, 7)) &&
      !row.subscription_id &&
      row.billing_source !== 'abaco_subscription',
  )
  const historicalMonths = new Set(historicalRows.map((row) => row.issue_date?.slice(0, 7))).size
  const nonRecurringBaseline =
    historicalMonths === 3
      ? Math.max(0, sum(historicalRows, (row) => cents(row.subtotal)) / 3)
      : null
  const excludedCurrencies = [...input.invoices, ...input.expenses, ...input.subscriptions].filter(
    (row) => !eur(row),
  )
  const monthly = [...forecast.values()].map((row) => {
    const payroll = payrollByMonth.get(row.month)
    const remainingPayroll = cents(payroll?.pending_cost_floor ?? 0)
    const payrollFloor = remainingPayroll + cents(payroll?.recorded_cost ?? 0)
    const operatingFloor =
      averageNonPayrollOverhead === null
        ? null
        : Math.round(averageNonPayrollOverhead + payrollFloor)
    const revenueScenario =
      row.month === month || nonRecurringBaseline === null
        ? null
        : Math.round(row.issuedNet + row.draftNet + row.scheduledNet + nonRecurringBaseline)
    return {
      month: row.month,
      issuedNet: euros(row.issuedNet),
      draftNet: euros(row.draftNet),
      scheduledNet: euros(row.scheduledNet),
      recurringNet: euros(row.issuedNet + row.draftNet + row.scheduledNet),
      recurringGross: euros(row.gross),
      recurringPotentialCollectionGross: euros(row.openRecurringReceipts + row.unissuedGross),
      openReceiptsGross: euros(row.openReceipts),
      pendingPayablesGross: euros(row.scheduledPayables),
      revenueScenarioNet: revenueScenario === null ? null : euros(revenueScenario),
      payrollGrossPlanned: euros(cents(payroll?.planned_gross ?? 0)),
      payrollNetPlanned:
        payroll?.planned_net === null ? null : euros(cents(payroll?.planned_net ?? 0)),
      payrollCostFloor: euros(payrollFloor),
      payrollCostNotYetRecorded: euros(remainingPayroll),
      payrollUnknownEmployerCostCount: Number(payroll?.unknown_cost_count ?? 0),
      payrollUnaccountedDocuments: Number(payroll?.unaccounted_count ?? 0),
      operatingCostScenarioFloor: operatingFloor === null ? null : euros(operatingFloor),
      operatingResultScenarioUpperBound:
        revenueScenario === null || operatingFloor === null
          ? null
          : euros(revenueScenario - operatingFloor),
      // Linked pending payroll expenses already run through scheduledPayables.
      // Unrecorded payroll is a commitment estimate, not a confirmed due date.
      pendingPayablesPlusPayrollFloor: euros(row.scheduledPayables + remainingPayroll),
    }
  })
  return {
    currency: 'EUR',
    from,
    to,
    asOf: today,
    profit: {
      invoicedNet: euros(revenue),
      recordedExpensesNet: euros(expenseNet),
      operatingExpensesNet: euros(operatingCosts),
      salaryExpenseNet: euros(salary),
      excludedUnclassifiedNet: euros(sum(unclassified, expenseCost)),
      unclassifiedCount: unclassified.length,
      recordedBalanceNet: euros(revenue - expenseNet),
      operatingProxy: euros(result),
      operatingProxyMarginPct: ratio(result, revenue),
      activeClients,
      recordedHours: input.recordedHours ?? null,
      netRevenuePerRecordedHour:
        input.recordedHours && input.recordedHours > 0
          ? euros(Math.round(revenue / input.recordedHours))
          : null,
      topClientSharePct: topClientShare,
    },
    cash: {
      collectedGross: euros(collected),
      paidGross: euros(cashPaid),
      recordedNetFlow: euros(collected - cashPaid),
      pendingCollection: euros(pendingCollection),
      overdueCollection: euros(overdueCollection),
      undatedCollection: euros(undatedCollection),
      pendingPayables: euros(pendingPayables),
      overduePayables: euros(overduePayables),
      undatedPayables: euros(undatedPayables),
    },
    recurring: {
      activeCount: active.length,
      monthlyOperatingOverheadNet:
        averageOverhead === null ? null : euros(Math.round(averageOverhead)),
      overheadCoveragePct: projectedOverhead === null ? null : ratio(mrr, projectedOverhead),
      projectedMonthlyOverheadFloor: projectedOverhead === null ? null : euros(projectedOverhead),
      monthlyNonPayrollOverheadNet:
        averageNonPayrollOverhead === null ? null : euros(Math.round(averageNonPayrollOverhead)),
      payroll: {
        plannedCount: Number(currentPayroll?.planned_count ?? 0),
        grossMonthly: euros(cents(currentPayroll?.planned_gross ?? 0)),
        netMonthly:
          currentPayroll?.planned_net === null
            ? null
            : euros(cents(currentPayroll?.planned_net ?? 0)),
        costMonthlyFloor: euros(currentPayrollFloor),
        costNotYetRecorded: euros(cents(currentPayroll?.pending_cost_floor ?? 0)),
        unknownEmployerCostCount: Number(currentPayroll?.unknown_cost_count ?? 0),
        unaccountedDocuments: Number(currentPayroll?.unaccounted_count ?? 0),
        note: 'Bruto como mínimo cuando falta coste empresarial. Solo nóminas contabilizadas forman parte del resultado registrado. Previsión mensual no equivale a transferencia ni fecha de liquidación.',
      },
      mrr: euros(Math.round(mrr)),
      arr: euros(Math.round(mrr * 12)),
      backlogNet: euros(backlogNet),
      backlogGross: euros(backlogGross),
      monthly,
      historicalNonRecurringMonthlyNet:
        nonRecurringBaseline === null ? null : euros(Math.round(nonRecurringBaseline)),
    },
    quarter: {
      start: quarter + '-01',
      endExclusive: nextQuarterDate,
      baselineStart: previous + '-01',
      baselineRevenue: euros(previousRevenue),
      baselineMonths,
      growthPct: growth * 100,
      target: target === null ? null : euros(target),
      actual: euros(quarterRevenue),
      progressPct: target === null ? null : ratio(quarterRevenue, target),
      remaining: remaining === null ? null : euros(remaining),
      projected: elapsed >= 14 ? euros(Math.round((quarterRevenue * totalDays) / elapsed)) : null,
      neededPerWeek:
        remaining !== null && totalDays > elapsed
          ? euros(Math.round((remaining * 7) / (totalDays - elapsed)))
          : null,
    },
    quality: {
      excludedCurrencyCount: excludedCurrencies.length,
      paidWithoutDate,
      expensesPaidWithoutDate,
      cashRectificationsExcluded,
      scheduleTruncated,
      noSalaryExpenses: !costs.some((row) => row.category === 'salary'),
      note: 'Resultado operativo provisional, no EBITDA contable: sin devengo, amortizaciones, intereses o clasificación fiscal completa. Hardware, impuestos y otros por revisar; las horas imputadas no son nómina. Cobros previstos no garantizados; sin saldo bancario ni conciliación completa.',
    },
  }
}
