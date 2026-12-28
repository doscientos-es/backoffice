import { unstable_cache } from 'next/cache'

const ORIGIN = 'https://doscientos.es'
const HOSTS = new Set(['doscientos.es', 'www.doscientos.es'])

export function allowedUrl(value: string) {
  const url = new URL(value, ORIGIN)
  if (url.protocol !== 'https:' || !HOSTS.has(url.host) || url.username || url.password) {
    throw new Error('URL fuera de la landing')
  }
  return url
}

async function readPublic(url: string) {
  // Explicit redirects, so externally controlled redirects cannot reach private hosts.
  let target = allowedUrl(url)
  const signal = AbortSignal.timeout(6000)
  for (let hop = 0; hop < 4; hop++) {
    const response = await fetch(target, {
      redirect: 'manual', cache: 'no-store', signal,
      headers: { Accept: 'text/html, application/xml, text/plain' },
    })
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      await response.body?.cancel()
      if (!location) throw new Error('Redirect without location')
      target = allowedUrl(new URL(location, target).href)
      continue
    }
    const reader = response.body?.getReader()
    let bytes = 0
    const decoder = new TextDecoder()
    let body = ''
    if (reader) {
      try {
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          bytes += value.byteLength
          if (bytes > 1_000_000) throw new Error('Response too large')
          body += decoder.decode(value, { stream: true })
        }
        body += decoder.decode()
      } finally {
        await reader.cancel()
      }
    }
    return { status: response.status, url: target.href, body, robots: response.headers.get('x-robots-tag') ?? '' }
  }
  throw new Error('Too many redirects')
}

function attribute(tag: string, key: string) {
  return tag.match(new RegExp('(?:^|\\s)' + key + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i'))?.slice(1).find(v => v !== undefined)
}

export function inspectHtml(html: string, xRobots: string) {
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? ''
  const meta = head.match(/<meta\b[^>]*>/gi) ?? []
  const links = head.match(/<link\b[^>]*>/gi) ?? []
  const robots = meta.filter(tag => ['robots', 'googlebot'].includes(attribute(tag, 'name')?.toLowerCase() ?? '')).map(tag => attribute(tag, 'content') ?? '')
  const canonical = links.find(tag => attribute(tag, 'rel')?.toLowerCase().split(/\s+/).includes('canonical'))
  const description = meta.find(tag => attribute(tag, 'name')?.toLowerCase() === 'description')
  return {
    title: head.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? '',
    hasDescription: Boolean(description && attribute(description, 'content')?.trim()),
    canonical: canonical ? attribute(canonical, 'href') ?? null : null,
    noindex: /\b(noindex|none)\b/i.test([xRobots, ...robots].join(',')),
    hreflang: links.filter(tag => attribute(tag, 'hreflang')).length,
  }
}

export const liveAudit = unstable_cache(
  async (paths: string[]) => {
    const sitemap = await readPublic(ORIGIN + '/sitemap.xml').catch(() => null)
    const flatSitemap = sitemap?.status === 200 && /<urlset\b/i.test(sitemap.body)
    const listed = new Set(flatSitemap ? [...(sitemap?.body ?? '').matchAll(/<loc>\s*([^<]+)\s*<\/loc>/gi)].map(match => match[1]?.trim()) : [])
    const pages = await Promise.all(paths.map(async path => {
      try {
        const result = await readPublic(ORIGIN + path)
        const tags = inspectHtml(result.body, result.robots)
        const issues: string[] = []
        if (result.status !== 200) issues.push('HTTP ' + result.status)
        else {
          if (tags.noindex) issues.push('Directiva noindex detectada')
          if (!tags.title) issues.push('Title ausente')
          if (!tags.hasDescription) issues.push('Meta description ausente')
          if (!tags.canonical) issues.push('Canonical ausente')
          else {
            try {
              if (new URL(tags.canonical, result.url).href !== result.url) issues.push('Canonical apunta a otra URL: revisar si es intencional')
            } catch { issues.push('Canonical inválida') }
          }
        }
        return { path, url: result.url, status: result.status, inSitemap: flatSitemap ? listed.has(result.url) : null, ...tags, issues }
      } catch {
        return { path, status: null, inSitemap: null, issues: [], error: 'No se pudo comprobar la página publicada' }
      }
    }))
    return { checkedAt: new Date().toISOString(), sitemapStatus: sitemap?.status ?? null, pages }
  },
  ['seo-live-audit-v1'], { revalidate: 3600 },
)
