import { createServerClient } from '@/lib/supabase/server'

import { sumMoney } from './list-totals'
import { periodExpenses, periodInvoices } from './period'

export type CommandCenterMetrics = {
  revenue: number
  invoiceCount: number
  directCosts: number
  fixedCosts: number
  hours: number
  adSpend: number
  newLeads: number
  wonLeads: number
}

export async function getCommandCenterMetrics(
  since: string,
  until: string,
): Promise<CommandCenterMetrics> {
  const supabase = await createServerClient()
  const [invoices, expenses, logs, insights, leads] = await Promise.all([
    periodInvoices(since, until),
    periodExpenses(since, until),
    supabase
      .from('work_logs')
      .select('hours')
      .gte('work_date', since)
      .lte('work_date', until)
      .is('deleted_at', null),
    supabase
      .from('marketing_insights')
      .select('spend')
      .gte('date_start', since)
      .lte('date_start', until),
    supabase
      .from('leads')
      .select('status')
      .gte('created_at', `${since}T00:00:00.000Z`)
      .lte('created_at', `${until}T23:59:59.999Z`)
      .is('deleted_at', null),
  ])
  const euroCosts = expenses.filter((row) => row.currency === 'EUR')
  return {
    revenue: sumMoney(invoices, (row) => row.subtotal) ?? 0,
    invoiceCount: invoices.length,
    directCosts:
      sumMoney(
        euroCosts.filter((r) => r.projectId),
        (r) => r.subtotal,
      ) ?? 0,
    fixedCosts:
      sumMoney(
        euroCosts.filter((r) => !r.projectId),
        (r) => r.subtotal,
      ) ?? 0,
    hours: (logs.data ?? []).reduce((s, r) => s + Number(r.hours ?? 0), 0),
    adSpend: (insights.data ?? []).reduce((s, r) => s + Number(r.spend ?? 0), 0),
    newLeads: leads.data?.length ?? 0,
    wonLeads: (leads.data ?? []).filter((r) => r.status === 'won').length,
  }
}
