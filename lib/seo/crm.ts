import type { SupabaseClient } from '@supabase/supabase-js'

import { readList } from '@/lib/supabase/read-list'

import { classifyTouch, landingPath, shiftDate, type seoPeriods, type Touch } from './model'
import { topicOf, type Topic } from './topics'

const QUALIFIED = new Set(['qualifying', 'quoted', 'won'])

export async function organicCohort(db: SupabaseClient, period: ReturnType<typeof seoPeriods>) {
  const leads = await readList((first, last) =>
    db
      .from('leads')
      .select(
        'id,status,solution_type,first_landing_path,first_referrer,first_utm_source,first_utm_medium,last_landing_path,last_referrer,last_utm_source,last_utm_medium,landing_path,referrer,utm_source,utm_medium',
        { count: 'exact' },
      )
      .is('deleted_at', null)
      .gte('created_at', period.from + 'T00:00:00Z')
      .lt('created_at', shiftDate(period.to, 1) + 'T00:00:00Z')
      .order('id')
      .range(first, last),
  )
  if (leads.error || !leads.data) throw new Error('CRM unavailable')
  const buckets = new Map<
    string,
    {
      page: string
      leads: number
      qualified: number
      won: number
      clients: number
      invoicedNetEur: number
    }
  >()
  const customerLead = new Map<string, string>()
  const topicDemand = new Map<Topic, { topic: Topic; leads: number; qualified: number }>()
  let lastTouchOrganic = 0
  let unknownFirstTouch = 0
  let inferredFirstTouchOrganic = 0
  for (const lead of leads.data) {
    const topic = topicOf(lead.solution_type)
    if (topic) {
      const current = topicDemand.get(topic) ?? { topic, leads: 0, qualified: 0 }
      current.leads++
      if (QUALIFIED.has(lead.status)) current.qualified++
      topicDemand.set(topic, current)
    }
    const first = [
      lead.first_landing_path,
      lead.first_referrer,
      lead.first_utm_source,
      lead.first_utm_medium,
    ].some(Boolean)
    const last = [
      lead.last_landing_path,
      lead.last_referrer,
      lead.last_utm_source,
      lead.last_utm_medium,
    ].some(Boolean)
    const legacy = { source: lead.utm_source, medium: lead.utm_medium, referrer: lead.referrer }
    const firstTouch: Touch = first
      ? {
          source: lead.first_utm_source,
          medium: lead.first_utm_medium,
          referrer: lead.first_referrer,
        }
      : last
        ? {}
        : legacy
    const firstChannel = classifyTouch(firstTouch)
    if (
      classifyTouch(
        last
          ? {
              source: lead.last_utm_source,
              medium: lead.last_utm_medium,
              referrer: lead.last_referrer,
            }
          : first
            ? {}
            : legacy,
      ) === 'organic_search'
    )
      lastTouchOrganic++
    if (firstChannel === 'unknown') unknownFirstTouch++
    if (firstChannel !== 'organic_search') continue
    if (!firstTouch.medium) inferredFirstTouchOrganic++
    const page = landingPath(first ? lead.first_landing_path : lead.landing_path) ?? '(sin página)'
    const row = buckets.get(page) ?? {
      page,
      leads: 0,
      qualified: 0,
      won: 0,
      clients: 0,
      invoicedNetEur: 0,
    }
    row.leads++
    if (QUALIFIED.has(lead.status)) row.qualified++
    if (lead.status === 'won') row.won++
    buckets.set(page, row)
    customerLead.set(lead.id, page)
  }
  // Batch IDs to avoid PostgREST URL limits; never label a partial query as revenue.
  const chunks = (ids: string[]) => {
    const result: string[][] = []
    for (let start = 0; start < ids.length; start += 100) result.push(ids.slice(start, start + 100))
    return result
  }
  const customerPage = new Map<string, string>()
  for (const ids of chunks([...customerLead.keys()])) {
    const customers = await readList((first, last) =>
      db
        .from('clients')
        .select('id,lead_id', { count: 'exact' })
        .is('deleted_at', null)
        .in('lead_id', ids)
        .order('id')
        .range(first, last),
    )
    if (customers.error || !customers.data) throw new Error('CRM customers unavailable')
    for (const customer of customers.data) {
      const page = customerLead.get(customer.lead_id)
      if (!page || customerPage.has(customer.id)) continue
      customerPage.set(customer.id, page)
      const row = buckets.get(page)
      if (row) row.clients++
    }
  }
  let nonEurInvoices = 0
  const cents = new Map<string, number>()
  for (const ids of chunks([...customerPage.keys()])) {
    const invoices = await readList((first, last) =>
      db
        .from('invoices')
        .select('id,client_id,subtotal,currency', { count: 'exact' })
        .is('deleted_at', null)
        .neq('status', 'draft')
        .neq('status', 'cancelled')
        .in('client_id', ids)
        .order('id')
        .range(first, last),
    )
    if (invoices.error || !invoices.data) throw new Error('CRM invoices unavailable')
    for (const invoice of invoices.data) {
      const page = customerPage.get(invoice.client_id)
      if (!page) continue
      if (invoice.currency !== 'EUR') {
        nonEurInvoices++
        continue
      }
      const amount = Number(invoice.subtotal)
      if (invoice.subtotal == null || !Number.isFinite(amount))
        throw new Error('Invalid invoice subtotal')
      cents.set(page, (cents.get(page) ?? 0) + Math.round(amount * 100))
    }
  }
  const pages = [...buckets.values()].map((row) => ({
    ...row,
    invoicedNetEur: (cents.get(row.page) ?? 0) / 100,
  }))
  return {
    totalLeads: leads.data.length,
    topicDemand: [...topicDemand.values()],
    unknownFirstTouch,
    lastTouchOrganic,
    inferredFirstTouchOrganic,
    nonEurInvoices,
    firstTouchOrganic: customerLead.size,
    customers: customerPage.size,
    qualified: pages.reduce((sum, row) => sum + row.qualified, 0),
    won: pages.reduce((sum, row) => sum + row.won, 0),
    invoicedNetEur: [...cents.values()].reduce((sum, value) => sum + value, 0) / 100,
    pages: pages.sort((a, b) => b.leads - a.leads),
  }
}
