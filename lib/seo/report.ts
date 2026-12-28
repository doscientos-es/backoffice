import type { SupabaseClient } from '@supabase/supabase-js'

import { cloudflareConfigured, edgeAnalytics } from './cloudflare'
import { contentIdeas } from './content'
import { organicCohort } from './crm'
import { seoEvents } from './events'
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
import { topicLabels, topicOf, type Topic } from './topics'
import { landingUptime, uptimeConfigured } from './uptime'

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
  eventDb?: SupabaseClient,
) {
  const period = seoPeriods(days)
  const config = seoGoogleConfig()
  const [gsc, ga4, crm, events, edge, uptime] = await Promise.all([
    source(config.enabled && Boolean(config.site), () => searchConsole(config.site, period)),
    source(config.enabled && Boolean(config.property), () => analytics(config.property, period)),
    source(true, () => organicCohort(db, period)),
    source(Boolean(eventDb), () =>
      eventDb ? seoEvents(eventDb, period) : Promise.reject(new Error('Not authorized')),
    ),
    source(cloudflareConfigured(), () => edgeAnalytics(period.to)),
    source(uptimeConfigured(), landingUptime),
  ])
  const actions: Opportunity[] = gsc.data
    ? getOpportunities(gsc.data.queries, gsc.data.pages, gsc.data.previousPages)
    : []
  const paths = [
    ...new Set([
      '/',
      ...(includeAudit ? ['/349'] : []),
      ...actions.map((action) => action.page),
      ...(gsc.data?.pages
        .map((row) => landingPath(row.keys?.[0]))
        .filter((path): path is string => Boolean(path)) ?? []),
    ]),
  ].slice(0, includeAudit ? 5 : 3)
  const [technical, index] = await Promise.all([
    includeAudit || gsc.status === 'ok'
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
  const signals: {
    title: string
    evidence: string
    nextStep: string
    tone: 'review' | 'info'
    sources: string[]
  }[] = []
  if (gsc.data && ga4.data?.total && crm.data) {
    const total = gsc.data.total
    if (total.impressions >= 500 && total.clicks < 100 && ga4.data.total.sessions < 100) {
      signals.push({
        title: 'Captación antes que conversión',
        evidence: `Search Console: ${total.impressions} impresiones y ${total.clicks} clics; GA4: ${ga4.data.total.sessions} sesiones orgánicas; CRM: ${crm.data.firstTouchOrganic} leads atribuidos.`,
        nextStep:
          'Prioriza relevancia y posición de servicios con demanda. La muestra aún no permite juzgar una tasa de conversión.',
        tone: 'info',
        sources: ['Search Console', 'GA4', 'CRM'],
      })
    }
    if (crm.data.totalLeads >= 5 && crm.data.unknownFirstTouch / crm.data.totalLeads >= 0.3) {
      signals.push({
        title: 'Atribución incompleta',
        evidence: `${crm.data.unknownFirstTouch} de ${crm.data.totalLeads} leads sin origen inicial concluyente.`,
        nextStep:
          'Revisa la conservación de UTMs y referrer al enviar formulario, reservar por calendario o iniciar WhatsApp.',
        tone: 'review',
        sources: ['CRM', 'Landing'],
      })
    }
  }
  if (events.data && !events.data.partial) {
    const organic = events.data.organic
    if (organic.form_submit_failed >= 3 || organic.form_validation_failed >= 3) {
      signals.push({
        title: 'Fricción en el formulario orgánico',
        evidence: `${organic.form_submit_attempted} intentos registrados, ${organic.form_submit_failed} fallos de envío y ${organic.form_validation_failed} errores de validación.`,
        nextStep:
          'Reproduce el flujo móvil y revisa errores y campos de formulario. Son eventos, no personas ni una tasa de abandono.',
        tone: 'review',
        sources: ['Eventos internos'],
      })
    }
    for (const { page, counts } of events.data.pages) {
      if (!combined.has(page)) continue
      if (counts.form_submit_failed < 3 && counts.form_validation_failed < 3) continue
      actions.push({
        kind: 'conversion_review',
        page,
        evidence: `${counts.form_submit_failed} fallos de envío y ${counts.form_validation_failed} errores de validación registrados con señal orgánica.`,
        action: 'Reproduce el formulario de esta página y revisa los campos y mensajes de error.',
        priority: 92,
      })
    }
  }
  if (
    edge.data &&
    edge.data.requests >= 100 &&
    edge.data.serverErrors >= 10 &&
    edge.data.serverErrors / edge.data.requests >= 0.01
  ) {
    signals.push({
      title: 'Errores de entrega en Cloudflare',
      evidence: `${edge.data.serverErrors} respuestas 5xx de ${edge.data.requests} peticiones HTTP estimadas en siete días UTC.`,
      nextStep:
        'Revisa el origen y los errores por ruta en Cloudflare; comprueba si afectan a las URLs SEO. No atribuir automáticamente a visitas orgánicas.',
      tone: 'review',
      sources: ['Cloudflare'],
    })
  }
  if (uptime.data?.status === 'DOWN' || uptime.data?.status === 'SEEMS_DOWN') {
    signals.unshift({
      title: 'Monitor de la landing en alerta',
      evidence:
        'UptimeRobot: ' +
        uptime.data.status +
        '. Comprobación actual, no histórico del periodo SEO.',
      nextStep: 'Comprueba la disponibilidad de la landing antes de hacer cambios de contenido.',
      tone: 'review',
      sources: ['UptimeRobot'],
    })
  }
  for (const action of actions) {
    const page = combined.get(action.page)
    const eventCounts = events.data?.partial
      ? null
      : events.data?.pages.find((item) => item.page === action.page)?.counts
    if (action.kind !== 'technical' && page?.sessions != null)
      action.evidence += ` · GA4: ${page.sessions} sesiones orgánicas`
    if (
      action.kind !== 'technical' &&
      eventCounts &&
      (eventCounts.cta_click || eventCounts.whatsapp_click || eventCounts.form_started)
    ) {
      action.evidence += ` · Landing: ${eventCounts.cta_click} CTA, ${eventCounts.whatsapp_click} WhatsApp, ${eventCounts.form_started} inicios de formulario registrados con señal orgánica`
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
  const keywordTopics = new Map<Topic, SearchRow[]>()
  for (const row of keywords) {
    if (row.intent !== 'commercial' && row.intent !== 'informational') continue
    const topic = topicOf(row.keys?.[0])
    if (topic) keywordTopics.set(topic, [...(keywordTopics.get(topic) ?? []), row])
  }
  const topics = (Object.keys(topicLabels) as Topic[])
    .map((topic) => {
      const demand = crm.data?.topicDemand?.find((row) => row.topic === topic)
      const observed = keywordTopics.get(topic) ?? []
      return {
        topic,
        label: topicLabels[topic],
        observedQueries: gsc.data ? observed.length : null,
        observedSearch: gsc.data ? summarize(observed) : null,
        leads: crm.data ? (demand?.leads ?? 0) : null,
        qualifiedLeads: crm.data ? (demand?.qualified ?? 0) : null,
        researchUrl:
          'https://trends.google.com/trends/explore?geo=ES&q=' +
          encodeURIComponent(topicLabels[topic]),
      }
    })
    .sort(
      (a, b) =>
        (b.qualifiedLeads ?? 0) - (a.qualifiedLeads ?? 0) ||
        (b.observedSearch?.impressions ?? 0) - (a.observedSearch?.impressions ?? 0),
    )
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
    organicEvents: events.data?.partial
      ? null
      : (events.data?.pages.find((item) => item.page === row.page)?.counts ?? null),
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
    events: {
      status: events.status,
      data: events.data
        ? {
            total: events.data.total,
            organic: events.data.organic,
            unknown: events.data.unknown,
            partial: events.data.partial,
            observed: events.data.observed,
            available: events.data.available,
          }
        : null,
    },
    edge,
    uptime,
    contentIdeas: gsc.data
      ? contentIdeas(gsc.data.queries).map((idea) => {
          const published = technical.data?.pages.find(
            (page) => page.path === idea.page && page.status === 200,
          )
          const currentTitle = published && 'title' in published ? published.title : null
          return { ...idea, currentTitle, titleIsDraft: true }
        })
      : [],
    signals,
    topics,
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
      'Temas de demanda: agrupaciones heurísticas de consultas visibles y del campo solución de los leads de todos los canales. No se asignan keywords a leads ni se interpretan impresiones como volumen total del mercado.',
      'Eventos internos: conteos de eventos registrados con señales de atribución por evento; no son visitantes únicos ni embudo de sesiones. Cloudflare: peticiones HTTP estimadas, incluyen bots y recursos, siete días UTC hasta el cierre SEO; no son visitas orgánicas.',
      'Las recomendaciones son hipótesis con umbrales heurísticos, no promesas de ranking; revisar intención comercial antes de ejecutar.',
    ],
  }
}
