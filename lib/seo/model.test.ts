import { describe, expect, it } from 'vitest'

import {
  classifyTouch,
  getOpportunities,
  landingPath,
  seoPeriods,
  summarize,
  searchIntent,
  pageType,
  type SearchRow,
} from './model'

const row = (keys: string[], clicks: number, impressions: number, position: number): SearchRow => ({
  keys,
  clicks,
  impressions,
  position,
  ctr: clicks / impressions,
})

describe('SEO report model', () => {
  it('uses equal completed periods in Pacific time', () => {
    expect(seoPeriods(28, new Date('2026-12-27T01:00:00Z'))).toEqual({
      from: '2026-11-26',
      to: '2026-12-23',
      previousFrom: '2026-10-29',
      previousTo: '2026-11-25',
      days: 28,
    })
  })
  it('weights position and CTR by impressions', () => {
    expect(summarize([row([], 10, 100, 2), row([], 0, 900, 12)])).toEqual({
      clicks: 10,
      impressions: 1000,
      ctr: 0.01,
      position: 11,
    })
    expect(summarize([]).position).toBeNull()
  })
  it('keeps recommendations grounded in sufficient non-brand data and does not infer a missing row is zero', () => {
    const a = 'https://doscientos.es/a'
    const b = 'https://doscientos.es/b'
    const queries = [
      row(['crm', a], 5, 200, 12),
      row(['crm', b], 2, 100, 15),
      row(['doscientos', b], 1, 200, 12),
      row(['tiny', a], 0, 2, 12),
    ]
    const result = getOpportunities(
      queries,
      [row([a], 20, 200, 12)],
      [row([a], 40, 200, 9), row([b], 50, 100, 9)],
    )
    expect(result.some((item) => item.kind === 'near_first_page')).toBe(true)
    expect(result.some((item) => item.kind === 'query_overlap')).toBe(true)
    expect(result.filter((item) => item.kind === 'decline').map((item) => item.page)).toEqual([
      '/a',
    ])
    expect(result.every((item) => item.query !== 'doscientos' && item.query !== 'tiny')).toBe(true)
    expect(getOpportunities([], [], [])).toEqual([])
  })
  it('prioritizes commercial opportunities over client navigation and consolidates page recommendations', () => {
    const energy = 'https://doscientos.es/crm-asesoria-energetica'
    const excel = 'https://doscientos.es/automatizar-excel'
    const client = 'https://doscientos.es/projects/kache-envios'
    const result = getOpportunities(
      [
        row(['kache envios', client], 0, 200, 8.1),
        row(['automatización de excels', excel], 0, 81, 18),
        row(['crm para empresas energéticas', energy], 0, 74, 19.5),
      ],
      [row([energy], 2, 853, 22.2)],
      [],
    )
    expect(result[0]).toMatchObject({
      kind: 'commercial_visibility',
      page: '/crm-asesoria-energetica',
      impressions: 853,
    })
    expect(result.filter((item) => item.page === '/crm-asesoria-energetica')).toHaveLength(1)
    expect(result.some((item) => item.page === '/automatizar-excel')).toBe(true)
    expect(result.some((item) => item.page === '/projects/kache-envios')).toBe(false)
    expect(searchIntent('kache envios', '/projects/kache-envios')).toBe('client_navigation')
    expect(searchIntent('cómo automatizar Excel')).toBe('informational')
    expect(searchIntent('CRM para empresas energéticas')).toBe('commercial')
    expect(pageType('/ca/projectes/energia')).toBe('case_study')
  })
  it('normalizes only landing URLs and separates paid, inferred search and unknown', () => {
    expect(landingPath('https://www.doscientos.es/349/?utm_source=google')).toBe('/349')
    expect(landingPath('https://app.doscientos.es/')).toBeNull()
    expect(landingPath('//evil.example/a')).toBeNull()
    expect(classifyTouch({ source: 'google', medium: 'cpc', referrer: 'https://google.es' })).toBe(
      'other',
    )
    expect(classifyTouch({ source: 'google', medium: 'organic' })).toBe('organic_search')
    expect(classifyTouch({ referrer: 'https://google.es' })).toBe('organic_search')
    expect(classifyTouch({ source: 'google' })).toBe('unknown')
    expect(classifyTouch({ referrer: 'https://google.es.evil.example/' })).toBe('other')
    expect(classifyTouch({})).toBe('unknown')
  })
})
