import { describe, expect, it } from 'vitest'

import {
  FINANCE_RANGE_OPTIONS,
  type FinanceRange,
  financeRangeToDates,
  parseFinanceRange,
} from '@/lib/finance/range'

const ISO = /^\d{4}-\d{2}-\d{2}$/

describe('parseFinanceRange', () => {
  it('returns the value when valid', () => {
    expect(parseFinanceRange('quarter')).toBe('quarter')
    expect(parseFinanceRange('ytd')).toBe('ytd')
    expect(parseFinanceRange('90d')).toBe('90d')
  })
  it('unwraps an array of search params', () => {
    expect(parseFinanceRange(['last_month', 'ytd'])).toBe('last_month')
  })
  it("falls back to 'quarter' for invalid or missing values", () => {
    expect(parseFinanceRange(undefined)).toBe('quarter')
    expect(parseFinanceRange('nope')).toBe('quarter')
    expect(parseFinanceRange([])).toBe('quarter')
  })
})

describe('FINANCE_RANGE_OPTIONS', () => {
  it('lists every range with a label', () => {
    const values = FINANCE_RANGE_OPTIONS.map((o) => o.value)
    expect(values).toEqual(['quarter', 'month', 'last_month', 'ytd', '90d', '365d', 'max'])
    for (const o of FINANCE_RANGE_OPTIONS) expect(o.label.length).toBeGreaterThan(0)
  })
})

describe('financeRangeToDates', () => {
  const ranges: FinanceRange[] = ['quarter', 'month', 'last_month', 'ytd', '90d', '365d', 'max']

  it('returns ISO dates and a label for every range', () => {
    for (const range of ranges) {
      const r = financeRangeToDates(range)
      expect(r.since).toMatch(ISO)
      expect(r.until).toMatch(ISO)
      expect(r.label.length).toBeGreaterThan(0)
      expect(r.since <= r.until).toBe(true)
    }
  })

  it('uses Madrid calendar dates at UTC day/month/quarter boundaries', () => {
    const now = new Date('2026-09-30T22:30:00Z')
    expect(financeRangeToDates('month', now)).toMatchObject({
      since: '2026-10-01',
      until: '2026-10-01',
    })
    expect(financeRangeToDates('quarter', now)).toMatchObject({
      since: '2026-10-01',
      until: '2026-10-01',
    })
    expect(financeRangeToDates('last_month', now)).toMatchObject({
      since: '2026-09-01',
      until: '2026-09-30',
    })
    expect(financeRangeToDates('ytd', now).since).toBe('2026-01-01')
  })

  it('max starts at the historical floor', () => {
    expect(financeRangeToDates('max').since).toBe('2000-01-01')
  })

  it('last_month ends before this month starts', () => {
    const last = financeRangeToDates('last_month')
    const month = financeRangeToDates('month')
    expect(last.until < month.since).toBe(true)
  })
})
