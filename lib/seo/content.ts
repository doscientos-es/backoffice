import { landingPath, pageType, searchIntent, type SearchRow } from './model'

export type ContentIdea = {
  type: 'improve_page' | 'article' | 'service_page'
  query: string
  page: string
  impressions: number
  clicks: number
  position: number
  recommendation: string
  draftTitle: string
  measure: string
  trendsUrl: string
  searchUrl: string
}

export function contentIdeas(rows: SearchRow[]): ContentIdea[] {
  const best = new Map<string, SearchRow>()
  for (const row of rows) {
    const query = row.keys?.[0]
    const path = landingPath(row.keys?.[1])
    if (!query || !path || row.impressions < 30 || row.position <= 3) continue
    const intent = searchIntent(query, path)
    if (intent !== 'commercial' && intent !== 'informational') continue
    const prior = best.get(query)
    if (!prior || row.impressions > prior.impressions) best.set(query, row)
  }
  const seen = new Set<string>()
  const ideas: ContentIdea[] = []
  for (const row of [...best.values()].sort((a, b) => b.impressions - a.impressions)) {
    const query = row.keys?.[0] ?? ''
    const page = landingPath(row.keys?.[1])
    if (!page) continue
    const intent = searchIntent(query, page)
    const type = pageType(page)
    const kind =
      intent === 'informational' && type !== 'content' && row.position > 10
        ? 'article'
        : intent === 'commercial' &&
            (type === 'case_study' || type === 'company' || type === 'other') &&
            row.position > 10
          ? 'service_page'
          : 'improve_page'
    const key = kind === 'improve_page' ? kind + page : kind + query.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    ideas.push({
      draftTitle:
        (query.charAt(0).toUpperCase() + query.slice(1)).slice(0, 68) +
        (kind === 'article' ? '' : ' | Doscientos'),
      measure:
        'Compara impresiones, clics, CTR y posición de la consulta y la URL tras 28 días finalizados. Valida leads y eventos si hay muestra.',
      type: kind,
      query,
      page,
      trendsUrl: 'https://trends.google.com/trends/explore?geo=ES&q=' + encodeURIComponent(query),
      searchUrl: 'https://www.google.com/search?q=' + encodeURIComponent(query),
      impressions: row.impressions,
      clicks: row.clicks,
      position: row.position,
      recommendation:
        kind === 'article'
          ? `Investiga una guía sobre «${query}» que resuelva la pregunta, muestre un ejemplo y enlace al servicio pertinente. Comprueba antes que no exista una guía equivalente.`
          : kind === 'service_page'
            ? `Valida si «${query}» merece una landing de servicio diferenciada. Revisa catálogo, SERP y URLs existentes antes de crearla; reutiliza la página actual si la intención coincide.`
            : `Revisa title, H1 y primer bloque para responder a «${query}» con una propuesta concreta, prueba real y CTA. Conserva el contenido que ya posiciona.`,
    })
  }
  return ideas.slice(0, 10)
}
