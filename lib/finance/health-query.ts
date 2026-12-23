import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { readList } from '@/lib/supabase/read-list'

import {
  calculateFinancialHealth,
  type ExpenseRecord,
  type InvoiceRecord,
  madridDate,
  type PaymentRecord,
  type PayrollMonthRecord,
  type SubscriptionRecord,
} from './health'

export const FinancialHealthInput = z.object({
  from: z.string().date().optional(),
  to: z.string().date().optional(),
  months: z.number().int().min(1).max(12).default(6),
  growth: z.number().min(0).max(1).default(0.15),
})

export function resolveFinancialHealthInput(raw: unknown, now = new Date()) {
  const input = FinancialHealthInput.parse(raw)
  const today = madridDate(now)
  const to = input.to ?? today
  const quarterMonth = Math.floor((Number(to.slice(5, 7)) - 1) / 3) * 3 + 1
  const from = input.from ?? `${to.slice(0, 4)}-${String(quarterMonth).padStart(2, '0')}-01`
  if (from > to || to > today) throw new Error('Periodo de informe inválido')
  return { from, to, today, months: input.months, growth: input.growth }
}

/** Uses only the caller's session (RLS). Never aggregates a truncated page. */
export async function getFinancialHealth(
  db: SupabaseClient,
  params: ReturnType<typeof resolveFinancialHealthInput>,
) {
  const monthStart = params.today.slice(0, 7) + '-01'
  const historicalStart = new Date(monthStart + 'T00:00:00Z')
  historicalStart.setUTCMonth(historicalStart.getUTCMonth() - 3)
  const [invoices, expenses, subscriptions, payments, logs, payrollHistory, payrollForecast] =
    await Promise.all([
      readList((first, last) =>
        db
          .from('invoices')
          .select(
            'id,client_id,status,subtotal,total,currency,issue_date,due_date,paid_at,subscription_id,subscription_period_start,is_rectification,billing_source',
            { count: 'exact' },
          )
          .is('deleted_at', null)
          .neq('status', 'cancelled')
          .order('id')
          .range(first, last),
      ),
      readList((first, last) =>
        db
          .from('expenses')
          .select(
            'category,status,subtotal,total,vat_deductible_percent,currency,expense_date,due_date,paid_at,project_id,payment_source',
            { count: 'exact' },
          )
          .is('deleted_at', null)
          .neq('status', 'cancelled')
          .order('id')
          .range(first, last),
      ),
      readList((first, last) =>
        db
          .from('subscriptions')
          .select(
            'id,status,amount,vat_rate,currency,billing_cycle,start_date,end_date,next_invoice_date',
            { count: 'exact' },
          )
          .is('deleted_at', null)
          .order('id')
          .range(first, last),
      ),
      readList((first, last) =>
        db
          .from('invoice_payments')
          .select('invoice_id,amount,confirmed_at', { count: 'exact' })
          .eq('status', 'confirmed')
          .order('id')
          .range(first, last),
      ),
      readList((first, last) =>
        db
          .from('work_logs')
          .select('hours', { count: 'exact' })
          .gte('work_date', params.from)
          .lte('work_date', params.to)
          .is('deleted_at', null)
          .order('id')
          .range(first, last),
      ),
      db.rpc('payroll_financial_months', {
        p_start: historicalStart.toISOString().slice(0, 10),
        p_months: 3,
      }),
      db.rpc('payroll_financial_months', { p_start: monthStart, p_months: params.months }),
    ])
  if (
    payrollHistory.error ||
    payrollForecast.error ||
    !Array.isArray(payrollHistory.data) ||
    !Array.isArray(payrollForecast.data) ||
    payrollHistory.data.length !== 3 ||
    payrollForecast.data.length !== params.months ||
    logs.error ||
    invoices.error ||
    expenses.error ||
    subscriptions.error ||
    payments.error
  ) {
    throw new Error('No se pudieron consultar todos los datos financieros.')
  }
  return calculateFinancialHealth({
    ...params,
    invoices: invoices.data as InvoiceRecord[],
    expenses: expenses.data as ExpenseRecord[],
    subscriptions: subscriptions.data as SubscriptionRecord[],
    payments: payments.data as PaymentRecord[],
    payrollMonths: [...payrollHistory.data, ...payrollForecast.data] as PayrollMonthRecord[],
    recordedHours:
      Math.round(logs.data.reduce((total, row) => total + Number(row.hours), 0) * 100) / 100,
  })
}
