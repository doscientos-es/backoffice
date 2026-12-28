import { describe, expect, it, vi } from 'vitest'

import { summarize, type SearchRow } from './model'

const mocks = vi.hoisted(() => ({ gsc: vi.fn(), analytics: vi.fn(), crm: vi.fn() }))
vi.mock('./google', () => ({
  searchConsole: mocks.gsc,
  analytics: mocks.analytics,
  inspectIndex: vi.fn(),
  seoGoogleConfig: () => ({ enabled: true, site: 'sc-domain:example.test', property: '1' }),
}))
vi.mock('./crm', () => ({ organicCohort: mocks.crm }))
vi.mock('./cloudflare', () => ({ cloudflareConfigured: () => false, edgeAnalytics: vi.fn() }))
vi.mock('./uptime', () => ({ uptimeConfigured: () => false, landingUptime: vi.fn() }))
vi.mock('./technical', () => ({ liveAudit: vi.fn() }))
import { getSeoReport } from './report'

const row = (keys: string[], clicks: number, impressions: number, position: number): SearchRow => ({
  keys,
  clicks,
  impressions,
  position,
  ctr: clicks / impressions,
})

describe('SEO report enrichment', () => {
  it('joins normalized landing paths, preserves missing comparisons and separates client navigation', async () => {
    const service = 'https://doscientos.es/crm-asesoria-energetica'
    const project = 'https://doscientos.es/projects/kache-envios'
    const pages = [row([service], 2, 853, 22.2), row([project], 1, 200, 8.1)]
    const queries = [
      row(['crm para empresas energéticas', service], 0, 74, 19.5),
      row(['kache envios', project], 1, 200, 8.1),
    ]
    const keywords = queries.map((r) => ({ ...r, keys: [r.keys?.[0] ?? ''] }))
    mocks.gsc.mockResolvedValue({
      total: summarize(pages),
      previous: summarize([row([], 1, 100, 25)]),
      daily: [],
      previousDates: [],
      previousKeywords: [],
      comparisonPartial: true,
      pages,
      previousPages: [row(['https://www.doscientos.es/crm-asesoria-energetica/'], 1, 100, 25)],
      queries,
      keywords,
      brandKnown: summarize([]),
      nonBrandKnown: summarize(keywords),
      coverage: 'top_rows_only',
      fetchedAt: '2026-12-28T10:00:00Z',
    })
    mocks.analytics.mockResolvedValue({
      total: { sessions: 2, engagedSessions: 1, keyEvents: 0 },
      pages: [{ page: '/crm-asesoria-energetica/', sessions: 2, keyEvents: 0 }],
    })
    mocks.crm.mockResolvedValue({ firstTouchOrganic: 0, pages: [] })
    const report = await getSeoReport({} as Parameters<typeof getSeoReport>[0], 28)
    const page = report.pages.find((item) => item.page === '/crm-asesoria-energetica')
    expect(page).toMatchObject({
      impressions: 853,
      clicks: 2,
      ctr: 2 / 853,
      sessions: 2,
      leads: 0,
      type: 'commercial',
      previous: { clicks: 1, position: 25 },
      queries: [{ query: 'crm para empresas energéticas', intent: 'commercial' }],
    })
    expect(report.pages.find((item) => item.page === '/projects/kache-envios')?.previous).toBeNull()
    expect(
      report.searchConsole.data?.intentBreakdown.find(
        (item) => item.intent === 'client_navigation',
      ),
    ).toMatchObject({ clicks: 1, impressions: 200 })
    expect(report.actions[0]).toMatchObject({
      page: '/crm-asesoria-energetica',
      kind: 'commercial_visibility',
    })
    expect(report.actions.some((action) => action.kind === 'conversion_review')).toBe(false)
    expect(report.searchConsole.data?.comparisonPartial).toBe(true)
  })

  it('does not fabricate Google or CRM data when integrations fail', async () => {
    mocks.gsc.mockRejectedValue(new Error('private provider error'))
    mocks.analytics.mockRejectedValue(new Error('private provider error'))
    mocks.crm.mockRejectedValue(new Error('private db error'))
    const report = await getSeoReport({} as Parameters<typeof getSeoReport>[0], 28)
    expect(report.searchConsole).toEqual({ status: 'unavailable', data: null })
    expect(report.analytics).toEqual({ status: 'unavailable', data: null })
    expect(report.crm).toEqual({ status: 'unavailable', data: null })
    expect(report.pages).toEqual([])
    expect(report.actions).toEqual([])
    expect(JSON.stringify(report)).not.toContain('private')
  })
})
