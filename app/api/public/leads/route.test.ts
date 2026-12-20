import { beforeEach, describe, expect, it, vi } from 'vitest'

const { ingestLead, distributedRateLimit } = vi.hoisted(() => ({
  ingestLead: vi.fn(),
  distributedRateLimit: vi.fn(),
}))

vi.mock('@/lib/env', () => ({
  serverEnv: () => ({ LANDING_ALLOWED_ORIGINS: '"https://landing.example/"' }),
}))
vi.mock('@/lib/integrations/lead-intake', () => ({
  ingestLead,
  parseBudgetFloor: () => null,
}))
vi.mock('@/lib/ratelimit', () => ({ distributedRateLimit }))

import { OPTIONS, POST } from './route'

const preview = 'https://docientos-landing-n9xa9m9i0-pols-projects-87c3bab1.vercel.app'
const branch = 'https://docientos-landing-git-fix-dev-259-47d90c-pols-projects-87c3bab1.vercel.app'

function request(origin: string, body: Record<string, unknown> = {}) {
  return {
    headers: new Headers({ origin, 'x-forwarded-for': '203.0.113.10' }),
    json: async () => body,
  } as never
}

describe('public landing leads', () => {
  beforeEach(() => {
    ingestLead.mockReset().mockResolvedValue({ ok: true, duplicate: false, leadId: 'lead-1' })
    distributedRateLimit.mockReset().mockResolvedValue({ success: true })
  })

  it.each([preview, branch, 'https://doscientos.es', 'https://www.doscientos.es', 'https://funnel.doscientos.es', 'https://landing.example'])(
    'accepts preflight for %s',
    (origin) => {
      const response = OPTIONS(request(origin))
      expect(response.status).toBe(204)
      expect(response.headers.get('access-control-allow-origin')).toBe(origin)
      expect(response.headers.get('access-control-allow-methods')).toContain('POST')
      expect(response.headers.get('vary')).toContain('Origin')
    },
  )

  it.each([
    'https://other-project-n9xa9m9i0-pols-projects-87c3bab1.vercel.app',
    'https://docientos-landing-n9xa9m9i0-another-team.vercel.app',
    preview + '.evil.example',
    preview.replace('https:', 'http:'),
    preview + ':1234',
  ])('rejects unrelated origins: %s', async (origin) => {
    expect(OPTIONS(request(origin)).headers.get('access-control-allow-origin')).toBeNull()
    expect((await POST(request(origin))).status).toBe(403)
    expect(ingestLead).not.toHaveBeenCalled()
  })

  it.each([
    { email: '', phone: '600000000' },
    { email: 'test@example.com', phone: '' },
  ])('ingests a single contact channel from a preview: %j', async (contact) => {
    const response = await POST(
      request(preview, { name: 'Test Lead', language: 'ca', dedupeKey: 'test-dedupe', ...contact }),
    )
    expect(response.status).toBe(201)
    expect(response.headers.get('access-control-allow-origin')).toBe(preview)
    expect(await response.json()).toMatchObject({ ok: true, leadId: 'lead-1' })
    expect(ingestLead).toHaveBeenCalledWith(
      expect.objectContaining({
        email: contact.email || null,
        phone: contact.phone || null,
        externalId: 'test-dedupe',
      }),
    )
  })

  it('keeps rate limits and CORS on errors', async () => {
    distributedRateLimit.mockResolvedValue({ success: false })
    const response = await POST(request(preview))
    expect(response.status).toBe(429)
    expect(response.headers.get('access-control-allow-origin')).toBe(preview)
    expect(ingestLead).not.toHaveBeenCalled()
  })
})
