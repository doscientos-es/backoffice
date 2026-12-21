/**
 * Finance dashboard date-range parsing.
 * URL-driven so server components can render the right window without client state.
 * Default range: "quarter" (current calendar quarter to date).
 */

export type FinanceRange = 'quarter' | 'month' | 'last_month' | 'ytd' | '90d' | '365d' | 'max'

const VALID_RANGES: ReadonlySet<FinanceRange> = new Set([
  'quarter',
  'month',
  'last_month',
  'ytd',
  '90d',
  '365d',
  'max',
])

export const FINANCE_RANGE_OPTIONS: { value: FinanceRange; label: string }[] = [
  { value: 'quarter', label: 'Este trimestre' },
  { value: 'month', label: 'Este mes' },
  { value: 'last_month', label: 'Mes pasado' },
  { value: 'ytd', label: 'Este año' },
  { value: '90d', label: 'Últimos 90 días' },
  { value: '365d', label: 'Último año' },
  { value: 'max', label: 'Histórico' },
]

function toIsoDate(d: Date): string {
  return d.toISOString().split('T')[0] ?? ''
}

export function parseFinanceRange(value: string | string[] | undefined): FinanceRange {
  const v = Array.isArray(value) ? value[0] : value
  return v && VALID_RANGES.has(v as FinanceRange) ? (v as FinanceRange) : 'quarter'
}

export function financeRangeToDates(
  range: FinanceRange,
  current = new Date(),
): {
  since: string
  until: string
  label: string
} {
  const until = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Madrid',
    dateStyle: 'short',
  }).format(current)
  const now = new Date(`${until}T00:00:00Z`)
  const daysAgo = (n: number) => toIsoDate(new Date(now.getTime() - n * 86_400_000))

  switch (range) {
    case 'quarter':
      return {
        since: toIsoDate(
          new Date(Date.UTC(now.getUTCFullYear(), Math.floor(now.getUTCMonth() / 3) * 3, 1)),
        ),
        until,
        label: 'Este trimestre',
      }
    case 'month':
      return {
        since: toIsoDate(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))),
        until,
        label: 'Este mes',
      }
    case 'last_month':
      return {
        since: toIsoDate(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))),
        until: toIsoDate(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0))),
        label: 'Mes pasado',
      }
    case 'ytd':
      return {
        since: toIsoDate(new Date(Date.UTC(now.getUTCFullYear(), 0, 1))),
        until,
        label: 'Este año',
      }
    case '90d':
      return { since: daysAgo(90), until, label: 'Últimos 90 días' }
    case '365d':
      return { since: daysAgo(365), until, label: 'Último año' }
    case 'max':
      return { since: '2000-01-01', until, label: 'Histórico' }
  }
}
