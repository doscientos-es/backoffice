import { madridDay, shiftDay } from './next-action-rules'

export type SourceState = 'ok' | 'truncated' | 'unavailable' | 'not_permitted' | 'not_configured'

export type ContactSignal = {
  leadId: string
  direction: 'incoming' | 'outgoing'
  at: string
  source: 'linked_history' | 'gmail'
}

/** Only an exact, confirmed Workspace identity may be impersonated. No default subject. */
export function verifiedWorkspaceEmail(
  authEmail: string | null | undefined,
  memberEmail: string | null | undefined,
  domain: string,
): string | null {
  const actual = authEmail?.trim().toLowerCase()
  const member = memberEmail?.trim().toLowerCase()
  if (!actual || actual !== member || !domain.trim()) return null
  const parts = actual.split('@')
  return parts.length === 2 && parts[0] && parts[1] === domain.trim().toLowerCase() ? actual : null
}

type LinkedInteraction = {
  lead_id: string
  type: string
  created_at: string
  source?: string | null
  campaign_id?: string | null
  sequence_step_id?: string | null
  marketing_send_id?: string | null
}

/** No email bodies, subjects, recipients or transcript content leave this adapter. */
export function linkedContactSignals(rows: LinkedInteraction[]): ContactSignal[] {
  return rows.flatMap((row) => {
    if (!row.lead_id || !Number.isFinite(Date.parse(row.created_at))) return []
    if (row.type !== 'email_received' && row.type !== 'email_sent') return []
    if (row.source?.startsWith('automatic_')) return []
    if (
      row.type === 'email_sent' &&
      (row.campaign_id || row.sequence_step_id || row.marketing_send_id)
    )
      return []
    return [
      {
        leadId: row.lead_id,
        direction: row.type === 'email_received' ? 'incoming' : 'outgoing',
        at: row.created_at,
        source: 'linked_history',
      },
    ]
  })
}

export function latestContactByLead(signals: ContactSignal[], now: Date) {
  const result = new Map<string, ContactSignal>()
  for (const signal of signals) {
    const timestamp = Date.parse(signal.at)
    if (!Number.isFinite(timestamp) || timestamp > now.getTime()) continue
    const previous = result.get(signal.leadId)
    // Ties avoid a false unanswered-email alert (e.g. duplicated history).
    if (
      !previous ||
      timestamp > Date.parse(previous.at) ||
      (timestamp === Date.parse(previous.at) && signal.direction === 'outgoing')
    ) {
      result.set(signal.leadId, signal)
    }
  }
  return result
}

export type AgendaEvent = {
  id: string
  title: string
  start: string
  end: string | null
  allDay: boolean
  busy: boolean
  source: 'backoffice' | 'google_calendar'
  href: string
  private?: boolean
}

/** Convert Madrid local time to UTC independently of the server's time zone/DST. */
export function madridTime(day: string, hour: number) {
  const target = Date.parse(day + 'T00:00:00Z') + hour * 3_600_000
  const format = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })
  let result = target
  for (let i = 0; i < 2; i++) {
    const parts = Object.fromEntries(
      format.formatToParts(new Date(result)).map((p) => [p.type, p.value]),
    )
    const interpreted = Date.parse(
      `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}Z`,
    )
    result += target - interpreted
  }
  return new Date(result)
}

export function agendaOnDay(event: AgendaEvent, day: string) {
  if (event.allDay)
    return (
      event.start.slice(0, 10) <= day &&
      (event.end ? event.end.slice(0, 10) > day : event.start.slice(0, 10) === day)
    )
  const start = Date.parse(event.start)
  const end = event.end ? Date.parse(event.end) : start
  const boundary = madridTime(day, 0).getTime()
  return (
    start < madridTime(shiftDay(day, 1), 0).getTime() &&
    (event.end ? end > boundary : start >= boundary)
  )
}

/** Keep CRM reminders visible; only coalesce matching visible title and start. */
export function mergeAgenda(backoffice: AgendaEvent[], google: AgendaEvent[]) {
  const merged = [...backoffice]
  for (const event of google) {
    const index = merged.findIndex(
      (existing) =>
        !existing.private &&
        !event.private &&
        !existing.allDay &&
        !event.allDay &&
        existing.title.trim().toLowerCase() === event.title.trim().toLowerCase() &&
        Date.parse(existing.start) === Date.parse(event.start),
    )
    const existing = merged[index]
    if (existing)
      merged[index] = {
        ...existing,
        end: event.end ?? existing.end,
        busy: existing.busy || event.busy,
      }
    else merged.push(event)
  }
  const startInstant = (event: AgendaEvent) => {
    const value = Date.parse(event.start)
    if (!Number.isFinite(value)) return Number.POSITIVE_INFINITY
    return event.allDay ? madridTime(event.start.slice(0, 10), 0).getTime() : value
  }
  return merged.sort((a, b) => startInstant(a) - startInstant(b) || a.id.localeCompare(b.id))
}

export function suggestedFreeSlots(events: AgendaEvent[], day: string, now: Date) {
  const opening = madridTime(day, 9).getTime()
  const closing = madridTime(day, 18).getTime()
  const from = Math.max(opening, now.getTime())
  const slots: { start: string; end: string; minutes: number }[] = []
  let incomplete = false
  let cursor = from
  const busy = events
    .filter((event) => event.busy && agendaOnDay(event, day))
    .flatMap((event) => {
      const start = event.allDay
        ? madridTime(event.start.slice(0, 10), 0).getTime()
        : Date.parse(event.start)
      const end = event.end
        ? event.allDay
          ? madridTime(event.end.slice(0, 10), 0).getTime()
          : Date.parse(event.end)
        : null
      if (end === null || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
        incomplete = true
        return []
      }
      return [{ start, end }]
    })
    .sort((a, b) => a.start - b.start)
  const push = (start: number, end: number) => {
    const minutes = Math.floor((end - start) / 60_000)
    if (minutes >= 15)
      slots.push({
        start: new Date(start).toISOString(),
        end: new Date(end).toISOString(),
        minutes,
      })
  }
  if (from < closing) {
    for (const block of busy) {
      if (block.end <= cursor || block.start >= closing) continue
      push(cursor, Math.min(block.start, closing))
      cursor = Math.max(cursor, block.end)
    }
    push(cursor, closing)
  }
  return { slots, incomplete, planningWindow: '09:00–18:00 Europe/Madrid', date: day }
}

export function weekStart(day: string) {
  const weekday = new Date(day + 'T00:00:00Z').getUTCDay()
  return shiftDay(day, -((weekday + 6) % 7))
}

export function validBusinessDay(value: string | null | undefined) {
  if (!value) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  return Number.isFinite(Date.parse(value)) ? madridDay(new Date(value)) : null
}
