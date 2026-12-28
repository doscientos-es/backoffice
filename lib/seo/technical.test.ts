import { describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))
import { allowedUrl, inspectHtml } from './technical'

describe('technical SEO checks', () => {
  it('reads canonical, title and noindex independent of attribute order', () => {
    const html = '<head><title>Precios</title><link href="https://doscientos.es/349" rel="canonical"><meta content="noindex,follow" name="ROBOTS"><meta name="description" content="Planes"></head>'
    expect(inspectHtml(html, '')).toEqual({ title: 'Precios', hasDescription: true, canonical: 'https://doscientos.es/349', noindex: true, hreflang: 0 })
    expect(inspectHtml('<head></head>', 'googlebot: noindex').noindex).toBe(true)
  })
  it('restricts requests and redirects to approved public landing hosts', () => {
    expect(allowedUrl('/349').href).toBe('https://doscientos.es/349')
    expect(() => allowedUrl('https://app.doscientos.es')).toThrow()
    expect(() => allowedUrl('http://127.0.0.1')).toThrow()
    expect(() => allowedUrl('https://user:pass@doscientos.es')).toThrow()
  })
})
