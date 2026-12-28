import type { SupabaseClient } from '@supabase/supabase-js'

import { classifyTouch, landingPath, shiftDate, type seoPeriods } from './model'

const names = [
  'page_view',
  'cta_click',
  'whatsapp_click',
  'form_started',
  'form_submit_attempted',
  'form_submit_failed',
  'form_validation_failed',
  'form_exit',
  'lead_created',
  'calendar_booking_clicked',
  'calendar_booking_completed',
] as const
type Name = (typeof names)[number]
type Event = {
  event_name: string
  landing_path: string | null
  utm_source: string | null
  utm_medium: string | null
  referrer: string | null
}
type Counts = Record<Name, number>
const empty = () => Object.fromEntries(names.map((name) => [name, 0])) as Counts

export function aggregateEvents(rows: Event[]) {
  const total = empty()
  const organic = empty()
  const unknown = empty()
  const pages = new Map<string, Counts>()
  for (const event of rows) {
    if (!names.includes(event.event_name as Name)) continue
    const name = event.event_name as Name
    total[name]++
    const channel = classifyTouch({
      source: event.utm_source,
      medium: event.utm_medium,
      referrer: event.referrer,
    })
    if (channel === 'unknown') unknown[name]++
    if (channel !== 'organic_search') continue
    organic[name]++
    const path = landingPath(event.landing_path)
    if (!path) continue
    const counts = pages.get(path) ?? empty()
    counts[name]++
    pages.set(path, counts)
  }
  return { total, organic, unknown, pages: [...pages].map(([page, counts]) => ({ page, counts })) }
}

// Caller must have already passed the administrative MFA guard. Only aggregate
// counts leave this module; never select payloads, identifiers, IPs or contact data.
export async function seoEvents(db: SupabaseClient, period: ReturnType<typeof seoPeriods>) {
  const rows: Event[] = []
  let expected: number | null = null
  const cap = 5000
  while (rows.length < cap) {
    const { data, error, count } = await db
      .from('conversion_events')
      .select('event_name,landing_path,utm_source,utm_medium,referrer', { count: 'exact' })
      .in('event_name', [...names])
      .gte('created_at', period.from + 'T00:00:00Z')
      .lt('created_at', shiftDate(period.to, 1) + 'T00:00:00Z')
      .order('id', { ascending: false })
      .range(rows.length, Math.min(cap - 1, rows.length + 999))
    if (error || !data || count === null || (expected !== null && count !== expected))
      throw new Error('Events unavailable')
    expected = count
    rows.push(...data)
    if (rows.length >= expected) break
    if (!data.length) throw new Error('Events unavailable')
  }
  return {
    ...aggregateEvents(rows),
    partial: rows.length < (expected ?? 0),
    observed: rows.length,
    available: expected ?? 0,
  }
}
