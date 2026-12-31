import { describe, expect, it } from 'vitest'

import { calculateFinancialHealth, type InvoiceRecord, type SubscriptionRecord } from './health'

const invoice = (values: Partial<InvoiceRecord> = {}): InvoiceRecord => ({
  id: '1',
  client_id: 'c1',
  status: 'issued',
  subtotal: 100,
  total: 121,
  currency: 'EUR',
  issue_date: '2026-12-01',
  due_date: '2027-01-01',
  paid_at: null,
  subscription_id: null,
  subscription_period_start: null,
  is_rectification: false,
  billing_source: 'backoffice',
  ...values,
})
const sub = (values: Partial<SubscriptionRecord> = {}): SubscriptionRecord => ({
  id: 's1',
  status: 'active',
  amount: 100,
  vat_rate: 21,
  currency: 'EUR',
  billing_cycle: 'monthly',
  start_date: '2026-12-01',
  end_date: null,
  next_invoice_date: '2027-01-01',
  ...values,
})
const base = {
  from: '2026-10-01',
  to: '2026-12-22',
  today: '2026-12-22',
  months: 3,
  growth: 0.15,
  invoices: [],
  expenses: [],
  subscriptions: [],
  payments: [],
}

describe('financial health', () => {
  it('reconciles signed invoices excluding VAT, drafts and non-EUR; distinguishes registered expenses from operating proxy', () => {
    const report = calculateFinancialHealth({
      ...base,
      invoices: [
        invoice({ status: 'rectified' }),
        invoice({ id: '2', subtotal: -20, total: -24.2, is_rectification: true }),
        invoice({ id: '3', status: 'draft' }),
        invoice({ id: '4', currency: 'USD' }),
      ],
      expenses: [
        {
          category: 'salary',
          status: 'paid',
          subtotal: 30,
          total: 30,
          currency: 'EUR',
          expense_date: '2026-12-01',
          due_date: null,
          paid_at: '2026-12-01',
          project_id: null,
          payment_source: 'company',
        },
        {
          category: 'hardware',
          status: 'paid',
          subtotal: 10,
          total: 12.1,
          currency: 'EUR',
          expense_date: '2026-12-01',
          due_date: null,
          paid_at: '2026-12-01',
          project_id: null,
          payment_source: 'member',
        },
      ],
    })
    expect(report.profit.invoicedNet).toBe(80)
    expect(report.profit.recordedBalanceNet).toBe(40)
    expect(report.profit.operatingProxy).toBe(50)
    expect(report.profit.excludedUnclassifiedNet).toBe(10)
    expect(report.cash.paidGross).toBe(30)
    expect(report.quality.excludedCurrencyCount).toBe(1)
    expect(report.quality.cashRectificationsExcluded).toBe(2)
  })

  it('counts payments once, keeps overdue and undated balances separate, and forecasts future due invoices', () => {
    const report = calculateFinancialHealth({
      ...base,
      invoices: [
        invoice({ status: 'paid', paid_at: '2026-12-15T10:00:00Z' }),
        invoice({ id: '2', due_date: '2026-12-10', status: 'overdue' }),
        invoice({ id: '3', due_date: null }),
        invoice({ id: '4', due_date: '2027-01-07' }),
      ],
      payments: [
        { invoice_id: '1', amount: 40, confirmed_at: '2026-12-10T10:00:00Z' },
        { invoice_id: '2', amount: 21, confirmed_at: '2026-12-10T10:00:00Z' },
      ],
    })
    expect(report.cash.collectedGross).toBe(142)
    expect(report.cash.pendingCollection).toBe(342)
    expect(report.cash.overdueCollection).toBe(100)
    expect(report.cash.undatedCollection).toBe(121)
    expect(report.recurring.monthly[1]?.openReceiptsGross).toBe(121)
    expect(report.recurring.monthly[1]?.recurringPotentialCollectionGross).toBe(0)
  })

  it('uses the real annual billing calendar, excludes paused contracts and does not duplicate pre-generated drafts', () => {
    const report = calculateFinancialHealth({
      ...base,
      subscriptions: [
        sub(),
        sub({
          id: 'annual',
          billing_cycle: 'yearly',
          amount: 1200,
          next_invoice_date: '2027-01-01',
        }),
        sub({ id: 'paused', status: 'paused' }),
        sub({ id: 'expired', end_date: '2026-12-15' }),
      ],
      invoices: [
        invoice({
          status: 'draft',
          issue_date: null,
          subscription_id: 's1',
          subscription_period_start: '2027-01-01',
        }),
      ],
    })
    expect(report.recurring.mrr).toBe(200)
    expect(report.recurring.arr).toBe(2400)
    expect(report.recurring.monthly[1]).toMatchObject({
      draftNet: 100,
      scheduledNet: 1200,
      recurringNet: 1300,
      recurringGross: 1573,
    })
    expect(report.recurring.monthly[2]?.scheduledNet).toBe(100)
    expect(report.recurring.monthly[1]?.recurringPotentialCollectionGross).toBe(1573)
  })

  it('prorates the first annual period and uses the next January anchor', () => {
    const report = calculateFinancialHealth({
      ...base,
      months: 2,
      subscriptions: [
        sub({ billing_cycle: 'yearly', amount: 365, next_invoice_date: '2026-12-01' }),
      ],
    })
    expect(report.recurring.monthly[0]?.scheduledNet).toBe(31)
    expect(report.recurring.monthly[1]?.scheduledNet).toBe(365)
  })

  it('requires three months with invoices for quarterly goals and separates incomplete historical projections', () => {
    const records = ['2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01'].map(
      (issue_date, index) => invoice({ issue_date, id: String(index) }),
    )
    const report = calculateFinancialHealth({ ...base, invoices: records })
    expect(report.quarter).toMatchObject({
      target: 345,
      actual: 100,
      baselineRevenue: 300,
      remaining: 245,
    })
    expect(
      calculateFinancialHealth({ ...base, invoices: records.slice(1) }).quarter.target,
    ).toBeNull()
    expect(report.recurring.monthly[1]?.revenueScenarioNet).toBeNull()
  })
})

it('includes salary plan from its effective month without repeating a posted payroll expense', () => {
  const report = calculateFinancialHealth({
    ...base,
    payrollMonths: [
      {
        month: '2026-12',
        planned_gross: 2000,
        planned_net: 1600,
        planned_cost_floor: 2000,
        unknown_cost_count: 2,
        planned_count: 2,
        pending_cost_floor: 1000,
        unaccounted_count: 0,
        recorded_cost: 1250,
      },
      {
        month: '2027-01',
        planned_gross: 2000,
        planned_net: 1600,
        planned_cost_floor: 2000,
        unknown_cost_count: 2,
        planned_count: 2,
        pending_cost_floor: 2000,
        unaccounted_count: 0,
        recorded_cost: 0,
      },
    ],
    expenses: [
      {
        category: 'salary',
        status: 'pending',
        subtotal: 1250,
        total: 1250,
        currency: 'EUR',
        expense_date: '2026-12-01',
        due_date: '2026-12-31',
        paid_at: null,
        project_id: null,
        payment_source: 'company',
      },
    ],
  })
  expect(report.profit.salaryExpenseNet).toBe(1250)
  expect(report.recurring.payroll.grossMonthly).toBe(2000)
  expect(report.recurring.payroll.netMonthly).toBe(1600)
  expect(report.recurring.payroll.costMonthlyFloor).toBe(2250)
  expect(report.recurring.monthly[0]?.pendingPayablesPlusPayrollFloor).toBe(2250)
  expect(report.recurring.monthly[1]?.payrollCostFloor).toBe(2000)
})

it('counts confirmed cash on an internal draft without recognizing fiscal revenue', () => {
  const report = calculateFinancialHealth({
    ...base,
    invoices: [invoice({ status: 'draft', paid_at: '2026-12-10', issue_date: null })],
    payments: [{ invoice_id: '1', amount: 121, confirmed_at: '2026-12-10T12:00:00Z' }],
  })
  expect(report.profit.invoicedNet).toBe(0)
  expect(report.cash.collectedGross).toBe(121)
})
