import { JWT } from 'google-auth-library'
import { unstable_cache } from 'next/cache'

import { isGoogleEnabled, serverEnv } from '@/lib/env'

import { type SearchRow, type seoPeriods, summarize, isBrand } from './model'

const WEBMASTERS = 'https://www.googleapis.com/auth/webmasters.readonly'
const ANALYTICS = 'https://www.googleapis.com/auth/analytics.readonly'
const clients = new Map<string, JWT>()

// Direct access to the configured property: no change to domain-wide delegation.
async function googlePost<T>(scope: string, url: string, body: unknown): Promise<T> {
  const env = serverEnv()
  let client = clients.get(scope)
  if (!client) {
    client = new JWT({
      email: env.GOOGLE_SA_CLIENT_EMAIL,
      key: Buffer.from(env.GOOGLE_SA_PRIVATE_KEY_BASE64, 'base64').toString('utf8').trim(),
      scopes: [scope],
    })
    clients.set(scope, client)
  }
  const { token } = await client.getAccessToken()
  if (!token) throw new Error('Google authentication unavailable')
  const response = await fetch(url, {
    method: 'POST',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(12_000),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error('Google API HTTP ' + response.status)
  return (await response.json()) as T
}

type Period = ReturnType<typeof seoPeriods>
const LIMIT = 1000

export const searchConsole = unstable_cache(
  async (site: string, period: Period) => {
    const url =
      'https://www.googleapis.com/webmasters/v3/sites/' +
      encodeURIComponent(site) +
      '/searchAnalytics/query'
    const query = async (startDate: string, endDate: string, dimensions: string[]) => {
      const data = await googlePost<{ rows?: SearchRow[] }>(WEBMASTERS, url, {
        startDate,
        endDate,
        dimensions,
        type: 'web',
        dataState: 'final',
        rowLimit: LIMIT,
        // A domain property may also contain app.doscientos.es and other subdomains.
        aggregationType: 'byPage',
        dimensionFilterGroups: [
          {
            filters: [
              {
                dimension: 'page',
                operator: 'includingRegex',
                expression: '^https://(www[.])?doscientos[.]es/',
              },
            ],
          },
        ],
      })
      return data.rows ?? []
    }
    const { from, to, previousFrom, previousTo } = period
    const [
      total,
      previous,
      dates,
      pages,
      previousPages,
      keywords,
      queries,
      previousDates,
      previousKeywords,
    ] = await Promise.all([
      query(from, to, []),
      query(previousFrom, previousTo, []),
      query(from, to, ['date']),
      query(from, to, ['page']),
      query(previousFrom, previousTo, ['page']),
      query(from, to, ['query']),
      query(from, to, ['query', 'page']),
      query(previousFrom, previousTo, ['date']).catch(() => null),
      query(previousFrom, previousTo, ['query']).catch(() => null),
    ])
    return {
      total: summarize(total),
      previous: summarize(previous),
      daily: dates.sort((a, b) => (a.keys?.[0] ?? '').localeCompare(b.keys?.[0] ?? '')),
      pages,
      previousPages,
      keywords,
      queries,
      previousDates: previousDates ?? [],
      previousKeywords: previousKeywords ?? [],
      comparisonPartial: previousDates === null || previousKeywords === null,
      brandKnown: summarize(keywords.filter((row) => isBrand(row.keys?.[0] ?? ''))),
      nonBrandKnown: summarize(keywords.filter((row) => !isBrand(row.keys?.[0] ?? ''))),
      coverage: [pages, previousPages, keywords, queries, previousKeywords ?? []].some(
        (rows) => rows.length >= LIMIT,
      )
        ? 'row_limit'
        : 'top_rows_only',
      fetchedAt: new Date().toISOString(),
    }
  },
  ['seo-search-console-v2'],
  { revalidate: 3600 },
)

type AnalyticsRow = {
  dimensionValues?: { value: string }[]
  metricValues?: { value: string }[]
}

export const analytics = unstable_cache(
  async (property: string, period: Period) => {
    const result = await googlePost<{
      rows?: AnalyticsRow[]
      rowCount?: number
      totals?: AnalyticsRow[]
      metadata?: { subjectToThresholding?: boolean; dataLossFromOtherRow?: boolean }
    }>(
      ANALYTICS,
      'https://analyticsdata.googleapis.com/v1beta/properties/' +
        encodeURIComponent(property) +
        ':runReport',
      {
        dateRanges: [{ startDate: period.from, endDate: period.to }],
        dimensions: [{ name: 'landingPage' }],
        metrics: [{ name: 'sessions' }, { name: 'engagedSessions' }, { name: 'keyEvents' }],
        dimensionFilter: {
          filter: {
            fieldName: 'sessionDefaultChannelGroup',
            stringFilter: { matchType: 'EXACT', value: 'Organic Search' },
          },
        },
        metricAggregations: ['TOTAL'],
        orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
        limit: 1000,
      },
    )
    const metrics = (row: AnalyticsRow) => ({
      sessions: Number(row.metricValues?.[0]?.value ?? 0),
      engagedSessions: Number(row.metricValues?.[1]?.value ?? 0),
      keyEvents: Number(row.metricValues?.[2]?.value ?? 0),
    })
    return {
      total: result.totals?.[0] ? metrics(result.totals[0]) : null,
      pages: (result.rows ?? []).map((row) => ({
        page: row.dimensionValues?.[0]?.value ?? '(not set)',
        ...metrics(row),
      })),
      partial:
        (result.rowCount ?? 0) > (result.rows?.length ?? 0) ||
        Boolean(result.metadata?.subjectToThresholding || result.metadata?.dataLossFromOtherRow),
      fetchedAt: new Date().toISOString(),
    }
  },
  ['seo-analytics-v1'],
  { revalidate: 3600 },
)

export type IndexResult = {
  verdict?: string
  coverageState?: string
  robotsTxtState?: string
  indexingState?: string
  lastCrawlTime?: string
  googleCanonical?: string
  userCanonical?: string
}
export const inspectIndex = unstable_cache(
  async (site: string, url: string) => {
    const result = await googlePost<{ inspectionResult?: { indexStatusResult?: IndexResult } }>(
      WEBMASTERS,
      'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',
      { inspectionUrl: url, siteUrl: site, languageCode: 'es' },
    )
    return result.inspectionResult?.indexStatusResult ?? null
  },
  ['seo-index-v1'],
  { revalidate: 86400 },
)

export function seoGoogleConfig() {
  const env = serverEnv()
  return {
    enabled: isGoogleEnabled(),
    site: [
      'sc-domain:doscientos.es',
      'https://doscientos.es/',
      'https://www.doscientos.es/',
    ].includes(env.GOOGLE_SEARCH_CONSOLE_SITE_URL)
      ? env.GOOGLE_SEARCH_CONSOLE_SITE_URL
      : '',
    property: /^\d+$/.test(env.GOOGLE_ANALYTICS_PROPERTY_ID)
      ? env.GOOGLE_ANALYTICS_PROPERTY_ID
      : '',
  }
}
