export type ActionKind = 'task' | 'lead' | 'proposal' | 'invoice' | 'project' | 'subscription'
export type NextAction = {
  id: string
  kind: ActionKind
  title: string
  reason: string
  nextStep: string
  score: number
  date: string | null
  href: string
  ownerId: string | null
  estimatedMinutes: number | null
  blocked: boolean
  projectId?: string | null
  leadId?: string | null
  updatedAt?: string | null
  purpose?: 'billing' | 'commercial'
  evidence?: { source: 'linked_history' | 'gmail'; at: string }
  amount?: number
  amountBasis?: 'proposal_total'
  currency?: string
}

export function madridDay(value = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(value)
}

export function shiftDay(day: string, days: number) {
  const date = new Date(day + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function daysSince(day: string, timestamp: string | null) {
  if (!timestamp) return null
  const other = timestamp.length === 10 ? timestamp : madridDay(new Date(timestamp))
  return Math.round((Date.parse(day) - Date.parse(other)) / 86_400_000)
}

export function rankActions(items: NextAction[]) {
  const unique = new Map<string, NextAction>()
  for (const item of items) {
    const key = item.kind + ':' + item.id
    const previous = unique.get(key)
    if (!previous || previous.score < item.score) unique.set(key, item)
  }
  return [...unique.values()].sort(
    (a, b) =>
      b.score - a.score ||
      (a.date ?? '9999-12-31').localeCompare(b.date ?? '9999-12-31') ||
      a.id.localeCompare(b.id),
  )
}

/** Do not pretend unestimated or blocked work fits an available time slot. */
export function fitTime(items: NextAction[], minutes: number) {
  let remaining = minutes
  const selected: NextAction[] = []
  for (const item of rankActions(items)) {
    if (
      item.blocked ||
      item.estimatedMinutes === null ||
      item.estimatedMinutes <= 0 ||
      item.estimatedMinutes > remaining
    )
      continue
    selected.push(item)
    remaining -= item.estimatedMinutes
  }
  return { selected, remainingMinutes: remaining, estimatedOnly: true }
}
