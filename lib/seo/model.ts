export type SearchRow = {
  keys?: string[]
  clicks: number
  impressions: number
  ctr: number
  position: number
}

export type Opportunity = {
  kind:
    | 'near_first_page'
    | 'low_ctr'
    | 'decline'
    | 'query_overlap'
    | 'technical'
    | 'conversion_review'
    | 'commercial_visibility'
  page: string
  query?: string
  evidence: string
  action: string
  priority: number
  intent?: SearchIntent
  impressions?: number
  clicks?: number
  position?: number
}

export function shiftDate(date: string, days: number) {
  const value = new Date(date + 'T00:00:00Z')
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

export function seoPeriods(days: 28 | 90, now = new Date()) {
  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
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
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      !['doscientos.es', 'www.doscientos.es'].includes(url.host)
    ) {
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
    clicks,
    impressions,
    ctr: impressions ? clicks / impressions : null,
    position: impressions
      ? rows.reduce((sum, row) => sum + row.position * row.impressions, 0) / impressions
      : null,
  }
}

export type SearchIntent =
  | 'brand'
  | 'client_navigation'
  | 'commercial'
  | 'informational'
  | 'unknown'
export type PageType = 'commercial' | 'case_study' | 'content' | 'company' | 'other'

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const commercial =
  /\b(crm|erp|software|automatiz\w*|automatitz\w*|desarroll\w*|desenvolup\w*|digitaliz\w*|digitalitz\w*|programa\w*|aplicacion\w*|aplicacio\w*|integracion\w*|integracio\w*|gestion|gestio|consultoria|backoffice|excel)\b/

export function pageType(path: string): PageType {
  const local = path.replace(/^\/(ca|es)(?=\/|$)/, '') || '/'
  if (/^\/(projects|projectes|proyectos)(\/|$)/.test(local)) return 'case_study'
  if (/^\/(blog|articles|articulos|recursos|noticias|noticies)(\/|$)/.test(local)) return 'content'
  if (
    local === '/' ||
    /^\/(sobre-nosotros|sobre-nosaltres|contacto|contacte|equipo|equip)(\/|$)/.test(local)
  )
    return 'company'
  return commercial.test(normalize(local)) ||
    /^\/(servicios|serveis|soluciones|solucions)(\/|$)/.test(local)
    ? 'commercial'
    : 'other'
}

export function searchIntent(query: string, page?: string): SearchIntent {
  if (isBrand(query)) return 'brand'
  const normalized = normalize(query)
  if (page && pageType(page) === 'case_study') {
    const slug = normalize(page.split('/').filter(Boolean).at(-1) ?? '')
    if (
      slug &&
      (normalized === slug || normalized.replaceAll(' ', '') === slug.replaceAll(' ', ''))
    )
      return 'client_navigation'
  }
  if (/^(como|com|que es|que son|que significa|tutorial|ejemplo|exemple)\b/.test(normalized))
    return 'informational'
  return commercial.test(normalized) ? 'commercial' : 'unknown'
}

export function getOpportunities(
  queries: SearchRow[],
  pages: SearchRow[],
  previousPages: SearchRow[],
): Opportunity[] {
  const candidates: Opportunity[] = []
  const byQuery = new Map<string, SearchRow[]>()
  const byPage = new Map<string, SearchRow[]>()
  for (const row of queries) {
    const [query, url] = row.keys ?? []
    const page = landingPath(url)
    if (!query || !page) continue
    const intent = searchIntent(query, page)
    if (intent === 'brand' || intent === 'client_navigation') continue
    const peers = byQuery.get(query) ?? []
    peers.push(row)
    byQuery.set(query, peers)
    const pageRows = byPage.get(page) ?? []
    pageRows.push(row)
    byPage.set(page, pageRows)
    if (intent !== 'commercial' || row.impressions < 50) continue
    const context = {
      page,
      query,
      intent,
      impressions: row.impressions,
      clicks: row.clicks,
      position: row.position,
    }
    const evidence = `${row.impressions} impresiones · ${row.clicks} clics · posición ${row.position.toFixed(1)}`
    const bonus = pageType(page) === 'commercial' ? 8 : 0
    if (row.position >= 8 && row.position <= 20) {
      candidates.push({
        ...context,
        kind: 'near_first_page',
        evidence,
        action:
          row.position <= 10
            ? `Refuerza la página para «${query}»: revisa el resultado actual, añade ejemplos relevantes y enlázala desde páginas relacionadas.`
            : `Contrasta «${query}» con los resultados de Google. Ajusta H1 y contenido a esa intención, demuestra casos de uso y añade enlaces internos desde servicios relacionados.`,
        priority: Math.min(95, 55 + bonus + Math.log10(row.impressions) * 10),
      })
    } else if (row.position < 8 && row.impressions >= 100 && row.ctr < 0.02) {
      candidates.push({
        ...context,
        kind: 'low_ctr',
        evidence: evidence + ` · CTR ${(row.ctr * 100).toFixed(1)}%`,
        action: `Compara el title y la descripción con los resultados de «${query}». Prueba un beneficio concreto y relevante sin prometer servicios que no ofrecemos.`,
        priority: Math.min(90, 50 + bonus + Math.log10(row.impressions) * 10),
      })
    }
  }
  for (const row of pages) {
    const page = landingPath(row.keys?.[0])
    if (
      !page ||
      pageType(page) !== 'commercial' ||
      row.impressions < 200 ||
      row.ctr >= 0.015 ||
      row.position <= 10
    )
      continue
    const keyword = (byPage.get(page) ?? [])
      .filter((item) => searchIntent(item.keys?.[0] ?? '', page) === 'commercial')
      .sort((a, b) => b.impressions - a.impressions)[0]
    const query = keyword?.keys?.[0]
    candidates.push({
      kind: 'commercial_visibility',
      page,
      query,
      intent: query ? 'commercial' : 'unknown',
      impressions: row.impressions,
      clicks: row.clicks,
      position: row.position,
      evidence: `Página: ${row.impressions} impresiones · ${row.clicks} clics · CTR ${(row.ctr * 100).toFixed(1)}% · posición ${row.position.toFixed(1)}`,
      action: query
        ? `Prioriza esta landing: revisa «${query}» y sus variantes, casos de uso, oferta y CTA. Refuerza enlaces internos; primero mejora relevancia y posición, no solo el snippet.`
        : 'Abre las consultas de esta landing en Search Console para confirmar la intención; revisa contenido y enlaces internos antes de modificar el snippet.',
      priority: Math.min(96, 63 + Math.log10(row.impressions) * 10 + (query ? 4 : 0)),
    })
  }
  for (const [query, rows] of byQuery) {
    if (searchIntent(query) !== 'commercial') continue
    const distinct = new Map<string, SearchRow>()
    for (const row of rows) {
      const path = landingPath(row.keys?.[1])
      if (path && row.impressions >= 50) {
        const previous = distinct.get(path)
        if (!previous || previous.impressions < row.impressions) distinct.set(path, row)
      }
    }
    const [first, second] = [...distinct.entries()].sort(
      (a, b) => b[1].impressions - a[1].impressions,
    )
    if (first && second && second[1].impressions >= first[1].impressions * 0.3) {
      candidates.push({
        kind: 'query_overlap',
        page: first[0],
        query,
        intent: 'commercial',
        evidence: `${first[0]} (${first[1].impressions} imp.) y ${second[0]} (${second[1].impressions} imp.)`,
        action:
          'Comprueba si responden a la misma intención. Solo si compiten realmente, diferencia o consolida; las versiones de idioma no deben fusionarse por este indicador.',
        priority: 50,
      })
    }
  }
  const current = new Map(pages.map((row) => [row.keys?.[0], row]))
  for (const old of previousPages) {
    const page = landingPath(old.keys?.[0])
    const newer = current.get(old.keys?.[0])
    if (!page || !newer) continue
    const lostClicks = old.clicks >= 20 && newer.clicks <= old.clicks * 0.7
    const lostVisibility =
      pageType(page) === 'commercial' &&
      old.impressions >= 200 &&
      newer.impressions <= old.impressions * 0.65
    if (!lostClicks && !lostVisibility) continue
    candidates.push({
      kind: 'decline',
      page,
      evidence: lostClicks
        ? `${old.clicks} → ${newer.clicks} clics en periodos equivalentes`
        : `${old.impressions} → ${newer.impressions} impresiones · posición ${old.position.toFixed(1)} → ${newer.position.toFixed(1)}`,
      impressions: newer.impressions,
      clicks: newer.clicks,
      position: newer.position,
      action:
        'Investiga estacionalidad, demanda, cambios de contenido e indexación antes de intervenir.',
      priority: lostClicks
        ? Math.min(99, 65 + Math.log10(old.clicks - newer.clicks) * 10)
        : Math.min(95, 55 + Math.log10(old.impressions - newer.impressions) * 12),
    })
  }
  const seen = new Set<string>()
  return candidates
    .sort((a, b) => b.priority - a.priority)
    .filter((item) => {
      const key =
        (item.kind === 'near_first_page' ||
        item.kind === 'commercial_visibility' ||
        item.kind === 'low_ctr'
          ? 'growth'
          : item.kind) +
        ':' +
        item.page
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, 12)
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
      if (
        /^(?:www\.)?(?:google\.(?:com|es|cat|fr|de|it|co\.uk)|bing\.com|duckduckgo\.com|search\.yahoo\.com|ecosia\.org|search\.brave\.com)$/.test(
          host,
        )
      ) {
        // A search referrer alone may be paid traffic whose tracking was lost.
        return source && !medium ? 'unknown' : 'organic_search'
      }
    } catch {
      return 'unknown'
    }
    return 'other'
  }
  return 'unknown'
}
