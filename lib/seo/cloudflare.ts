import { unstable_cache } from 'next/cache'

import { serverEnv } from '@/lib/env'

import { shiftDate } from './model'

type Bucket = { count: number; dimensions: { edgeResponseStatus: number } }
type ResponseData = {
  data?: { viewer?: { zones?: { apex?: Bucket[]; www?: Bucket[] }[] } }
  errors?: unknown[]
}

export function summarizeEdge(rows: Bucket[]) {
  const total = rows.reduce((sum, row) => sum + row.count, 0)
  const notFound = rows
    .filter((row) => row.dimensions.edgeResponseStatus === 404)
    .reduce((sum, row) => sum + row.count, 0)
  const serverErrors = rows
    .filter(
      (row) => row.dimensions.edgeResponseStatus >= 500 && row.dimensions.edgeResponseStatus < 600,
    )
    .reduce((sum, row) => sum + row.count, 0)
  return { requests: total, notFound, serverErrors }
}

export function cloudflareConfigured() {
  const env = serverEnv()
  return Boolean(
    env.CLOUDFLARE_SEO_ANALYTICS_TOKEN && /^[a-f0-9]{32}$/i.test(env.CLOUDFLARE_SEO_ZONE_ID),
  )
}

// Seven completed UTC days regardless of the Search Console period. One day
// per GraphQL request to respect smaller plan query-window limits.
export const edgeAnalytics = unstable_cache(
  async (to: string) => {
    const env = serverEnv()
    const from = shiftDate(to, -6)
    const days = await Promise.all(
      Array.from({ length: 7 }, async (_, i) => {
        const day = shiftDate(from, i)
        const query = `query EdgeSEO($zone: string, $start: Time, $end: Time) {
      viewer { zones(filter: { zoneTag: $zone }) {
        apex: httpRequestsAdaptiveGroups(limit: 100, filter: { datetime_geq: $start, datetime_lt: $end, clientRequestHTTPHost: "doscientos.es", requestSource: "eyeball" }) { count dimensions { edgeResponseStatus } }
        www: httpRequestsAdaptiveGroups(limit: 100, filter: { datetime_geq: $start, datetime_lt: $end, clientRequestHTTPHost: "www.doscientos.es", requestSource: "eyeball" }) { count dimensions { edgeResponseStatus } }
      } }
    }`
        const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
          method: 'POST',
          redirect: 'error',
          cache: 'no-store',
          signal: AbortSignal.timeout(10_000),
          headers: {
            Authorization: 'Bearer ' + env.CLOUDFLARE_SEO_ANALYTICS_TOKEN,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            query,
            variables: {
              zone: env.CLOUDFLARE_SEO_ZONE_ID,
              start: day + 'T00:00:00Z',
              end: shiftDate(day, 1) + 'T00:00:00Z',
            },
          }),
        })
        if (!response.ok) throw new Error('Cloudflare unavailable')
        const result = (await response.json()) as ResponseData
        const zone = result.data?.viewer?.zones?.[0]
        if (
          result.errors?.length ||
          !zone?.apex ||
          !zone.www ||
          zone.apex.length >= 100 ||
          zone.www.length >= 100
        )
          throw new Error('Cloudflare unavailable or partial')
        const buckets = [...zone.apex, ...zone.www]
        if (
          buckets.some(
            (row) =>
              !Number.isFinite(row.count) ||
              row.count < 0 ||
              !Number.isFinite(row.dimensions?.edgeResponseStatus),
          )
        )
          throw new Error('Invalid Cloudflare data')
        return { day, ...summarizeEdge(buckets) }
      }),
    )
    return {
      from,
      to,
      days,
      requests: days.reduce((sum, row) => sum + row.requests, 0),
      notFound: days.reduce((sum, row) => sum + row.notFound, 0),
      serverErrors: days.reduce((sum, row) => sum + row.serverErrors, 0),
      fetchedAt: new Date().toISOString(),
    }
  },
  ['seo-edge-v1'],
  { revalidate: 3600 },
)
