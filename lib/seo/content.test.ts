import { describe, expect, it } from 'vitest'

import { summarizeEdge } from './cloudflare'
import { contentIdeas } from './content'
import { aggregateEvents } from './events'
import type { SearchRow } from './model'
import { topicOf } from './topics'

const row = (query: string, page: string, impressions: number, position: number): SearchRow => ({
  keys: [query, 'https://doscientos.es' + page],
  impressions,
  position,
  clicks: 0,
  ctr: 0,
})

describe('SEO cross-source signals', () => {
  it('classifies known themes without exposing raw lead needs', () => {
    expect(topicOf('Automatización de Excel')).toBe('excel')
    expect(topicOf('CRM para asesoría energética')).toBe('crm')
    expect(topicOf('software a medida')).toBe('software')
    expect(topicOf('un texto sin categoría')).toBeNull()
  })
  it('distinguishes existing copy, informational articles and potential commercial pages', () => {
    const ideas = contentIdeas([
      row('crm para empresas energéticas', '/crm-asesoria-energetica', 74, 19.5),
      row('cómo automatizar Excel', '/automatizar-excel', 42, 18),
      row('software para talleres', '/projects/example', 30, 25),
      row('kache envios', '/projects/kache-envios', 200, 8.1),
      row('doscientos', '/', 500, 7),
    ])
    expect(ideas.map((idea) => idea.type)).toEqual(['improve_page', 'article', 'service_page'])
    expect(ideas[0]?.trendsUrl).toContain('geo=ES')
    expect(ideas[0]?.recommendation).toContain('crm para empresas energéticas')
  })
  it('does not propose a new landing if the dominant URL already ranks in the top three', () => {
    const query = 'crm para empresas energéticas'
    expect(
      contentIdeas([
        row(query, '/crm-asesoria-energetica', 1000, 2),
        row(query, '/projects/optinergia', 40, 22),
      ]),
    ).toEqual([])
    expect(
      contentIdeas([
        row(query, '/projects/optinergia', 40, 22),
        row(query, '/crm-asesoria-energetica', 1000, 12),
      ]),
    ).toMatchObject([{ type: 'improve_page', page: '/crm-asesoria-energetica' }])
  })
  it('separates event attribution and excludes paid events from organic counts', () => {
    const event = {
      landing_path: '/automatizar-excel',
      utm_source: 'google',
      utm_medium: 'organic',
      referrer: null,
    }
    const result = aggregateEvents([
      { ...event, event_name: 'cta_click' },
      { ...event, event_name: 'form_started' },
      { ...event, event_name: 'form_started', utm_medium: 'cpc' },
      { ...event, event_name: 'page_view', utm_source: null, utm_medium: null },
    ])
    expect(result.total.form_started).toBe(2)
    expect(result.organic.form_started).toBe(1)
    expect(result.unknown.page_view).toBe(1)
    expect(result.pages[0]?.counts.cta_click).toBe(1)
  })
  it('counts exact response status buckets without calling requests sessions', () => {
    const result = summarizeEdge([
      { count: 100, dimensions: { edgeResponseStatus: 200 } },
      { count: 5, dimensions: { edgeResponseStatus: 404 } },
      { count: 3, dimensions: { edgeResponseStatus: 503 } },
    ])
    expect(result).toEqual({ requests: 108, notFound: 5, serverErrors: 3 })
  })
})
