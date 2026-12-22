import type { SupabaseClient } from '@supabase/supabase-js'

import { readList } from '@/lib/supabase/read-list'

export type PayrollTerm = {
  effective_month: string
  gross_monthly: number
  net_monthly: number | null
  employer_cost_monthly: number | null
}
export type PayrollDocument = {
  id: string
  period: string
  gross: number
  net: number
  employer_cost: number | null
  expense_id: string | null
  published_at: string
}

export async function getPayroll(db: SupabaseClient, member: string) {
  const [terms, docs, bank] = await Promise.all([
    readList((first, last) =>
      db
        .from('payroll_terms')
        .select('effective_month,gross_monthly,net_monthly,employer_cost_monthly', {
          count: 'exact',
        })
        .eq('member_id', member)
        .order('effective_month', { ascending: false })
        .range(first, last),
    ),
    readList((first, last) =>
      db
        .from('payroll_documents')
        .select('id,period,gross,net,employer_cost,expense_id,published_at', { count: 'exact' })
        .eq('member_id', member)
        .order('period', { ascending: false })
        .range(first, last),
    ),
    db.from('payroll_bank_accounts').select('iban').eq('member_id', member).maybeSingle(),
  ])
  if (terms.error || docs.error || bank.error) throw new Error('No se pudieron cargar las nóminas.')
  return {
    terms: terms.data as PayrollTerm[],
    documents: docs.data as PayrollDocument[],
    iban: bank.data?.iban as string | undefined,
  }
}

export async function getPayrollExpenseChoices(db: SupabaseClient) {
  const [expenses, documents] = await Promise.all([
    readList((first, last) =>
      db
        .from('expenses')
        .select('id,vendor,expense_date,subtotal', { count: 'exact' })
        .eq('category', 'salary')
        .eq('currency', 'EUR')
        .eq('payment_source', 'company')
        .is('deleted_at', null)
        .is('project_id', null)
        .neq('status', 'cancelled')
        .order('expense_date', { ascending: false })
        .order('id')
        .range(first, last),
    ),
    readList((first, last) =>
      db
        .from('payroll_documents')
        .select('expense_id', { count: 'exact' })
        .not('expense_id', 'is', null)
        .order('id')
        .range(first, last),
    ),
  ])
  if (expenses.error || documents.error)
    throw new Error('No se pudieron cargar los gastos de nómina.')
  const linked = new Set(documents.data.map((doc) => doc.expense_id))
  return expenses.data.filter((expense) => !linked.has(expense.id)) as Array<{
    id: string
    vendor: string
    expense_date: string
    subtotal: number
  }>
}
