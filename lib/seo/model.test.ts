import { describe, expect, it } from 'vitest'

import { classifyTouch, getOpportunities, landingPath, seoPeriods, summarize, type SearchRow } from './model'

const row = (keys: string[], clicks: number, impressions: number, position: number): SearchRow =>
  ({ keys, clicks, impressions, position, ctr: clicks / impressions })

describe('SEO report model', () => {
  it('uses equal completed periods in Pacific time', () => {
    expect(seoPeriods(28, new Date('2026-12-27T01:00:00Z'))).toEqual({
      from: '2026-11-26', to: '2026-12-23', previousFrom: '2026-10-29', previousTo: '2026-11-25', days: 28,
    })
  })
  it('weights position and CTR by impressions', () => {
    expect(summarize([row([], 10, 100, 2), row([], 0, 900, 12)])).toEqual({
      clicks: 10, impressions: 1000, ctr: 0.01, position: 11,
    })
    expect(summarize([]).position).toBeNull()
  })
  it('keeps recommendations grounded in sufficient non-brand data and does not infer a missing row is zero', () => {
    const a = 'https://doscientos.es/a'
    const b = 'https://doscientos.es/b'
    const queries = [row(['crm', a], 5, 200, 12), row(['crm', b], 2, 100, 15), row(['doscientos', b], 1, 200, 12), row(['tiny', a], 0, 2, 12)]
    const result = getOpportunities(queries, [row([a], 20, 200, 12)], [row([a], 40, 200, 9), row([b], 50, 100, 9)])
    expect(result.some(item => item.kind === 'near_first_page')).toBe(true)
    expect(result.some(item => item.kind === 'query_overlap')).toBe(true)
    expect(result.filter(item => item.kind === 'decline').map(item => item.page)).toEqual(['/a'])
    expect(result.every(item => item.query !== 'doscientos' && item.query !== 'tiny')).toBe(true)
    expect(getOpportunities([], [], [])).toEqual([])
  })
  it('normalizes only landing URLs and separates paid, inferred search and unknown', () => {
    expect(landingPath('https://www.doscientos.es/349/?utm_source=google')).toBe('/349')
    expect(landingPath('https://app.doscientos.es/')).toBeNull()
    expect(landingPath('//evil.example/a')).toBeNull()
    expect(classifyTouch({ source: 'google', medium: 'cpc', referrer: 'https://google.es' })).toBe('other')
    expect(classifyTouch({ source: 'google', medium: 'organic' })).toBe('organic_search')
    expect(classifyTouch({ referrer: 'https://google.es' })).toBe('organic_search')
    expect(classifyTouch({ source: 'google' })).toBe('unknown')
    expect(classifyTouch({ referrer: 'https://google.es.evil.example/' })).toBe('other')
    expect(classifyTouch({})).toBe('unknown')
  })
})
