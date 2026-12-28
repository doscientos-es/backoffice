import type { SupabaseClient } from '@supabase/supabase-js'

import { organicCohort } from './crm'
import { analytics, inspectIndex, searchConsole, seoGoogleConfig } from './google'
import {
  getOpportunities,
  landingPath,
  seoPeriods,
  pageType,
  searchIntent,
  summarize,
  type Opportunity,
  type SearchRow,
} from './model'
import { liveAudit } from './technical'

type Source<T> =
  | { status: 'ok'; data: T }
  | { status: 'not_configured' | 'unavailable' | 'not_requested'; data: null }
async function source<T>(configured: boolean, read: () => Promise<T>): Promise<Source<T>> {
  if (!configured) return { status: 'not_configured', data: null }
  try {
    return { status: 'ok', data: await read() }
  } catch {
    // Don't expose provider errors, credentials, or internal identifiers in report output.
    return { status: 'unavailable', data: null }
  }
}

export async function getSeoReport(
  db: SupabaseClient,
  days: 28 | 90,
  includeAudit = false,
  detail: 'summary' | 'dashboard' = 'summary',
) {
  const period = seoPeriods(days)
  const config = seoGoogleConfig()
  const [gsc, ga4, crm] = await Promise.all([
    source(config.enabled && Boolean(config.site), () => searchConsole(config.site, period)),
    source(config.enabled && Boolean(config.property), () => analytics(config.property, period)),
    source(true, () => organicCohort(db, period)),
  ])
  const actions: Opportunity[] = gsc.data
    ? getOpportunities(gsc.data.queries, gsc.data.pages, gsc.data.previousPages)
    : []
  const paths = [
    ...new Set([
      '/',
      '/349',
      ...(gsc.data?.pages
        .slice(0, 3)
        .map((row) => landingPath(row.keys?.[0]))
        .filter((path): path is string => Boolean(path)) ?? []),
    ]),
  ].slice(0, 5)
  const [technical, index] = await Promise.all([
    includeAudit
      ? source(true, () => liveAudit(paths))
      : Promise.resolve({ status: 'not_requested' as const, data: null }),
    includeAudit
      ? source(config.enabled && Boolean(config.site), async () =>
          Promise.all(
            paths.map(async (path) => ({
              path,
              ...(await source(true, () => {
                const canonical = gsc.data?.pages.find((row) => landingPath(row.keys?.[0]) === path)
                  ?.keys?.[0]
                const origin = config.site.startsWith('https://www.')
                  ? 'https://www.doscientos.es'
                  : 'https://doscientos.es'
                return inspectIndex(config.site, canonical ?? origin + path)
              })),
            })),
          ),
        )
      : Promise.resolve({ status: 'not_requested' as const, data: null }),
  ])
  for (const page of technical.data?.pages ?? []) {
    if (page.status === 200 && page.inSitemap === false && !page.issues.length) {
      actions.push({
        kind: 'technical',
        page: page.path,
        evidence: 'HTTP 200, no se ha encontrado la URL en el sitemap publicado',
        action:
          'Si es una página pública que queremos posicionar, verifica la política SEO del build y su inclusión en sitemap.',
        priority: 85,
      })
    }
    if (!page.issues.length) continue
    actions.push({
      kind: 'technical',
      page: page.path,
      evidence: page.issues.join(' · '),
      action:
        'Comprueba si la exclusión o canonical es intencional; si no, corrige en la landing y valida el build SEO.',
      priority: 100,
    })
  }
  // Add only confirmed index findings, never infer exclusion from a missing response.
  for (const page of index.data ?? []) {
    if (
      page.data?.verdict === 'FAIL' &&
      technical.data?.pages.some((item) => item.path === page.path && item.inSitemap === true)
    ) {
      actions.push({
        kind: 'technical',
        page: page.path,
        evidence: 'En sitemap; Google URL Inspection: ' + (page.data.coverageState ?? 'FAIL'),
        action:
          'Revisa la causa de exclusión en Search Console y corrige si procede. La inspección refleja el índice, no una prueba en vivo.',
        priority: 98,
      })
    }
  }
  // Prefer one consolidated business-facing page row; never join keywords to individual leads.
  const combined = new Map<
    string,
    {
      page: string
      clicks: number | null
      impressions: number | null
      position: number | null
      sessions: number | null
      keyEvents: number | null
      leads: number | null
      customers: number | null
      invoicedNetEur: number | null
    }
  >()
  function entry(path: string) {
    const row = combined.get(path) ?? {
      page: path,
      clicks: null,
      impressions: null,
      position: null,
      sessions: null,
      keyEvents: null,
      leads: null,
      customers: null,
      invoicedNetEur: null,
    }
    combined.set(path, row)
    return row
  }
  for (const row of gsc.data?.pages ?? []) {
    const path = landingPath(row.keys?.[0])
    if (!path) continue
    const page = entry(path)
    const impressions = (page.impressions ?? 0) + row.impressions
    page.position = impressions
      ? ((page.position ?? 0) * (page.impressions ?? 0) + row.position * row.impressions) /
        impressions
      : null
    page.clicks = (page.clicks ?? 0) + row.clicks
    page.impressions = impressions
  }
  for (const row of ga4.data?.pages ?? []) {
    const path = row.page.startsWith('/') ? landingPath(row.page) : null
    const page = entry(path ?? '(sin página GA4)')
    page.sessions = (page.sessions ?? 0) + row.sessions
    page.keyEvents = (page.keyEvents ?? 0) + row.keyEvents
  }
  for (const row of crm.data?.pages ?? [])
    Object.assign(entry(row.page), {
      leads: row.leads,
      customers: row.clients,
      invoicedNetEur: row.invoicedNetEur,
    })
  if (crm.status === 'ok')
    for (const row of combined.values()) {
      row.leads ??= 0
      row.customers ??= 0
      row.invoicedNetEur ??= 0
    }
  for (const action of actions) {
    const page = combined.get(action.page)
    // Increase priority only where we already observed commercial relevance.
    if (action.kind !== 'technical' && page?.leads) {
      action.priority = Math.min(97, action.priority + Math.min(8, page.leads * 2))
      action.evidence +=
        ' · ' + page.leads + ' leads orgánicos registrados en esta página (cohorte)'
    }
  }
  if (ga4.status === 'ok' && crm.status === 'ok') {
    for (const page of [...combined.values()]
      .filter((row) => row.page.startsWith('/') && (row.sessions ?? 0) >= 100 && row.leads === 0)
      .sort((a, b) => (b.sessions ?? 0) - (a.sessions ?? 0))
      .slice(0, 3)) {
      actions.push({
        kind: 'conversion_review',
        page: page.page,
        evidence:
          page.sessions + ' sesiones orgánicas GA4 · sin leads orgánicos atribuidos en el CRM',
        action:
          'Revisa consentimiento, atribución, intención comercial, CTA y formularios. No equivale a una tasa de conversión nula.',
        priority: 65,
      })
    }
  }
  const pages = [...combined.values()]
  const previousByPage = new Map<string, SearchRow[]>()
  for (const row of gsc.data?.previousPages ?? []) {
    const path = landingPath(row.keys?.[0])
    if (path) previousByPage.set(path, [...(previousByPage.get(path) ?? []), row])
  }
  const keywordsByPage = new Map<string, SearchRow[]>()
  const dominantPageByKeyword = new Map<string, SearchRow>()
  for (const row of gsc.data?.queries ?? []) {
    const path = landingPath(row.keys?.[1])
    const keyword = row.keys?.[0]
    if (!path || !keyword) continue
    const peers = keywordsByPage.get(path) ?? []
    peers.push(row)
    keywordsByPage.set(path, peers)
    const previous = dominantPageByKeyword.get(keyword)
    if (!previous || row.impressions > previous.impressions) dominantPageByKeyword.set(keyword, row)
  }
  const previousKeyword = new Map(
    gsc.data?.previousKeywords.map((row) => [row.keys?.[0], row]) ?? [],
  )
  const keywords = (gsc.data?.keywords ?? []).map((row) => {
    const query = row.keys?.[0] ?? ''
    const path = landingPath(dominantPageByKeyword.get(query)?.keys?.[1])
    return {
      ...row,
      page: path,
      intent: searchIntent(query, path ?? undefined),
      previous: previousKeyword.get(query) ?? null,
    }
  })
  const intentBreakdown = (
    ['brand', 'client_navigation', 'commercial', 'informational', 'unknown'] as const
  ).map((intent) => ({
    intent,
    ...summarize(keywords.filter((row) => row.intent === intent)),
  }))
  const sortedPages = pages.sort(
    (a, b) =>
      (b.leads ?? 0) - (a.leads ?? 0) ||
      (b.clicks ?? 0) - (a.clicks ?? 0) ||
      (b.sessions ?? 0) - (a.sessions ?? 0),
  )
  const enrichedPages = sortedPages.map((row) => ({
    ...row,
    type: pageType(row.page),
    ctr: row.impressions && row.clicks != null ? row.clicks / row.impressions : null,
    previous: previousByPage.has(row.page) ? summarize(previousByPage.get(row.page) ?? []) : null,
    queries: (keywordsByPage.get(row.page) ?? [])
      .sort((a, b) => b.impressions - a.impressions)
      .slice(0, 5)
      .map((query) => ({
        query: query.keys?.[0] ?? '',
        clicks: query.clicks,
        impressions: query.impressions,
        ctr: query.ctr,
        position: query.position,
        intent: searchIntent(query.keys?.[0] ?? '', row.page),
      })),
  }))
  // Keep the existing default ordering, but include high-impression pages even if they have no clicks.
  const pageLimit = detail === 'dashboard' ? 60 : 20
  const keywordLimit = detail === 'dashboard' ? 60 : 15
  const selectedPages = [
    ...new Map(
      [
        ...enrichedPages.slice(0, pageLimit),
        ...enrichedPages.filter((row) => actions.some((action) => action.page === row.page)),
        ...[...enrichedPages]
          .sort((a, b) => (b.impressions ?? 0) - (a.impressions ?? 0))
          .slice(0, pageLimit),
      ].map((row) => [row.page, row]),
    ).values(),
  ]
  const selectedKeywords = [
    ...new Map(
      [
        ...keywords.slice(0, keywordLimit),
        ...[...keywords].sort((a, b) => b.impressions - a.impressions).slice(0, keywordLimit),
      ].map((row) => [row.keys?.[0], row]),
    ).values(),
  ]
  return {
    period,
    searchConsole: {
      status: gsc.status,
      data: gsc.data
        ? {
            total: gsc.data.total,
            previous: gsc.data.previous,
            daily: gsc.data.daily,
            brandKnown: gsc.data.brandKnown,
            nonBrandKnown: gsc.data.nonBrandKnown,
            coverage: gsc.data.coverage,
            fetchedAt: gsc.data.fetchedAt,
            keywords: selectedKeywords,
            keywordCount: keywords.length,
            previousDaily: gsc.data.previousDates,
            comparisonPartial: gsc.data.comparisonPartial,
            intentBreakdown,
          }
        : null,
    },
    analytics: {
      status: ga4.status,
      data: ga4.data
        ? { total: ga4.data.total, partial: ga4.data.partial, fetchedAt: ga4.data.fetchedAt }
        : null,
    },
    crm: { status: crm.status, data: crm.data ? { ...crm.data, pages: undefined } : null },
    technical,
    index,
    pages: selectedPages,
    pageCount: sortedPages.length,
    actions: actions.sort((a, b) => b.priority - a.priority).slice(0, 15),
    links: {
      dashboard: '/marketing/seo',
      searchConsole: 'https://search.google.com/search-console',
      analytics: 'https://analytics.google.com/',
    },
    limitations: [
      'Search Console: agregación por página, filtrada a la landing HTTPS (sin subdominios de aplicaciones).',
      'Search Console usa fechas de California y datos finalizados con tres días de margen. GA4 usa la zona de su propiedad; CRM usa UTC.',
      'Search Console devuelve filas principales y oculta consultas por privacidad. Marca/no marca se refiere a consultas visibles, no a todo el tráfico. Ausencia de fila no equivale a cero.',
      'CRM: cohorte de leads creados en el periodo; atribución por primera interacción registrada (UTM o referrer de búsqueda, señal inferida), última interacción separada. No es causalidad ni atribución exacta por keyword.',
      'Facturación neta EUR acumulada de clientes de esa cohorte, sin borradores ni anuladas. No es caja, margen ni ingreso del periodo. Excluye otras monedas.',
      'GA4 depende del consentimiento, configuración de eventos y propiedad de la landing. No dividir leads entre clics como si fueran las mismas personas.',
      'Auditoría: muestra limitada de páginas, no crawler completo. La inspección Google es la última versión indexada. No se publica ni modifica nada.',
      'La intención se clasifica por heurísticas de texto y página; las búsquedas de clientes detectadas no son captación propia. Los cambios por fila requieren coincidencia en ambos periodos.',
      'Las recomendaciones son hipótesis con umbrales heurísticos, no promesas de ranking; revisar intención comercial antes de ejecutar.',
    ],
  }
}
