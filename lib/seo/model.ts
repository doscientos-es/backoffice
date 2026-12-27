export type SearchRow = {
  keys?: string[]
  clicks: number
  impressions: number
  ctr: number
  position: number
}

export type Opportunity = {
  kind: 'near_first_page' | 'low_ctr' | 'decline' | 'query_overlap' | 'technical' | 'conversion_review'
  page: string
  query?: string
  evidence: string
  action: string
  priority: number
}

export function shiftDate(date: string, days: number) {
  const value = new Date(date + 'T00:00:00Z')
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

export function seoPeriods(days: 28 | 90, now = new Date()) {
  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now)
  // Use finalized data, not today's incomplete search results.
  const to = shiftDate(today, -3)
  const from = shiftDate(to, 1 - days)
  const previousTo = shiftDate(from, -1)
  return { from, to, previousFrom: shiftDate(previousTo, 1 - days), previousTo, days }
}

export function landingPath(value: string | null | undefined): string | null {
  if (!value || (!value.startsWith('/') && !value.startsWith('https://'))) return null
  try {
    const url = new URL(value, 'https://doscientos.es')
    if (url.protocol !== 'https:' || url.username || url.password || !['doscientos.es', 'www.doscientos.es'].includes(url.host)) {
      return null
    }
    return url.pathname.replace(/\/+$/, '') || '/'
  } catch {
    return null
  }
}

export function isBrand(query: string) {
  return /\b(doscientos|doscientos\.es|200\s+desarrollo\s+tecnol[oó]gico)\b/i.test(query)
}

export function summarize(rows: SearchRow[]) {
  const clicks = rows.reduce((sum, row) => sum + row.clicks, 0)
  const impressions = rows.reduce((sum, row) => sum + row.impressions, 0)
  return {
    clicks, impressions,
    ctr: impressions ? clicks / impressions : null,
    position: impressions
      ? rows.reduce((sum, row) => sum + row.position * row.impressions, 0) / impressions
      : null,
  }
}

export function getOpportunities(
  queries: SearchRow[],
  pages: SearchRow[],
  previousPages: SearchRow[],
): Opportunity[] {
  const candidates: Opportunity[] = []
  const byQuery = new Map<string, SearchRow[]>()
  for (const row of queries) {
    const [query, url] = row.keys ?? []
    const page = landingPath(url)
    if (!query || !page || isBrand(query)) continue
    const peers = byQuery.get(query) ?? []
    peers.push(row)
    byQuery.set(query, peers)
    if (row.impressions < 50) continue
    if (row.position >= 8 && row.position <= 20) {
      candidates.push({
        kind: 'near_first_page', page, query,
        evidence: `${row.impressions} impresiones · posición media ${row.position.toFixed(1)}`,
        action: 'Revisa intención de búsqueda, contenido comercial y enlaces internos hacia la página.',
        priority: Math.min(95, 55 + Math.log10(row.impressions) * 10),
      })
    } else if (row.position <= 7 && row.impressions >= 100 && row.ctr < 0.02) {
      candidates.push({
        kind: 'low_ctr', page, query,
        evidence: `${row.impressions} impresiones · CTR ${(row.ctr * 100).toFixed(1)}% · posición ${row.position.toFixed(1)}`,
        action: 'Revisa title, snippet e intención en Google antes de cambiar el contenido.',
        priority: Math.min(90, 50 + Math.log10(row.impressions) * 10),
      })
    }
  }
  for (const [query, rows] of byQuery) {
    const distinct = new Map<string, SearchRow>()
    for (const row of rows) {
      const path = landingPath(row.keys?.[1])
      if (path && row.impressions >= 50) {
        const previous = distinct.get(path)
        if (!previous || previous.impressions < row.impressions) distinct.set(path, row)
      }
    }
    const ranked = [...distinct.entries()].sort((a, b) => b[1].impressions - a[1].impressions)
    const [first, second] = ranked
    if (first && second && second[1].impressions >= first[1].impressions * 0.3) {
      candidates.push({
        kind: 'query_overlap', page: first[0], query,
        evidence: `${first[0]} (${first[1].impressions} imp.) y ${second[0]} (${second[1].impressions} imp.)`,
        action: 'Comprueba si responden a la misma intención. Solo si compiten realmente, diferencia o consolida.',
        priority: 50,
      })
    }
  }
  const current = new Map(pages.map(row => [row.keys?.[0], row]))
  for (const old of previousPages) {
    const page = landingPath(old.keys?.[0])
    const newer = current.get(old.keys?.[0])
    // Missing row is not zero: the Search Analytics API can omit rows.
    if (!page || !newer || old.clicks < 20 || newer.clicks > old.clicks * 0.7) continue
    candidates.push({
      kind: 'decline', page,
      evidence: `${old.clicks} → ${newer.clicks} clics en periodos equivalentes`,
      action: 'Investiga estacionalidad, demanda, cambios de contenido e indexación antes de intervenir.',
      priority: Math.min(99, 65 + Math.log10(old.clicks - newer.clicks) * 10),
    })
  }
  // Limit repeated recommendations for the same page and kind.
  const seen = new Set<string>()
  return candidates.sort((a, b) => b.priority - a.priority).filter(item => {
    const key = item.kind + ':' + item.page
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }).slice(0, 12)
}

export type Touch = { source?: string | null; medium?: string | null; referrer?: string | null }

export function classifyTouch(touch: Touch): 'organic_search' | 'other' | 'unknown' {
  const source = touch.source?.trim().toLowerCase() ?? ''
  const medium = touch.medium?.trim().toLowerCase() ?? ''
  const search = /^(google|bing|duckduckgo|yahoo|ecosia|baidu|yandex|brave)$/
  if (medium && medium !== 'organic' && medium !== 'organic_search') return 'other'
  if (source && !search.test(source)) return 'other'
  if (medium && search.test(source)) return 'organic_search'
  if (touch.referrer) {
    try {
      const host = new URL(touch.referrer).hostname
      if (/^(?:www\.)?(?:google\.(?:com|es|cat|fr|de|it|co\.uk)|bing\.com|duckduckgo\.com|search\.yahoo\.com|ecosia\.org|search\.brave\.com)$/.test(host)) {
        // A search referrer alone may be paid traffic whose tracking was lost.
        return source && !medium ? 'unknown' : 'organic_search'
      }
    } catch { return 'unknown' }
    return 'other'
  }
  return 'unknown'
}
