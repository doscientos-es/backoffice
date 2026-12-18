import { cache } from 'react'

import { readList } from '@/lib/supabase/read-list'
import { createServerClient } from '@/lib/supabase/server'

import type { ExpenseCategory } from './helpers'

/** Request-scoped across summary, breakdown and profitability. The client enforces RLS. */
export const periodExpenses = cache(async (since: string, until: string) => {
  const db = await createServerClient()
  const { data, error } = await readList((first, last) =>
    db
      .from('expenses')
      .select('total, subtotal, project_id, category, currency', { count: 'exact' })
      .gte('expense_date', since)
      .lte('expense_date', until)
      .neq('status', 'cancelled')
      .is('deleted_at', null)
      .order('id')
      .range(first, last),
  )
  if (error) throw new Error('No se pudieron leer todos los gastos del periodo.')
  return data.map((row) => ({
    total: Number(row.total ?? 0),
    subtotal: Number(row.subtotal ?? row.total ?? 0),
    projectId: row.project_id as string | null,
    category: row.category as ExpenseCategory,
    currency: String(row.currency ?? 'EUR').toUpperCase(),
  }))
})

export const periodInvoices = cache(async (since: string, until: string) => {
  const db = await createServerClient()
  const { data, error } = await readList((first, last) =>
    db
      .from('invoices')
      .select('total, subtotal', { count: 'exact' })
      .gte('issue_date', since)
      .lte('issue_date', until)
      .in('status', ['issued', 'paid', 'overdue'])
      .is('deleted_at', null)
      .order('id')
      .range(first, last),
  )
  if (error) throw new Error('No se pudieron leer todas las facturas del periodo.')
  return data.map((row) => ({
    total: Number(row.total ?? 0),
    subtotal: Number(row.subtotal ?? row.total ?? 0),
  }))
})
