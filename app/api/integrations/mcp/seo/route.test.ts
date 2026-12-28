import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  getUser: vi.fn(),
  rpc: vi.fn(),
  report: vi.fn(),
  rateLimit: vi.fn(),
}))
vi.mock('@supabase/supabase-js', () => ({ createClient: mocks.createClient }))
vi.mock('@/lib/env', () => ({
  publicEnv: {
    NEXT_PUBLIC_SUPABASE_URL: 'https://test.example',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-key',
  },
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/seo/report', () => ({ getSeoReport: mocks.report }))
vi.mock('@/lib/ratelimit', () => ({ distributedRateLimit: mocks.rateLimit }))

import { GET } from './route'
const request = (query = '', token: string | null = 'test-token') =>
  new Request('https://test.example/api/integrations/mcp/seo' + query, {
    headers: token ? { Authorization: 'Bearer ' + token } : {},
  })

describe('MCP SEO endpoint', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.createClient.mockReturnValue({ auth: { getUser: mocks.getUser }, rpc: mocks.rpc })
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'user-id' } }, error: null })
    mocks.rpc.mockResolvedValue({ data: true, error: null })
    mocks.rateLimit.mockResolvedValue({ success: true })
    mocks.report.mockResolvedValue({ searchConsole: { status: 'not_configured', data: null } })
  })
  it('rejects unauthenticated, non-admin, and rate-limited reads before loading SEO', async () => {
    expect((await GET(request('', null))).status).toBe(401)
    mocks.getUser.mockResolvedValueOnce({ data: { user: null }, error: null })
    expect((await GET(request())).status).toBe(401)
    mocks.rpc.mockResolvedValueOnce({ data: false, error: null })
    expect((await GET(request())).status).toBe(403)
    mocks.rateLimit.mockResolvedValueOnce({ success: false })
    expect((await GET(request())).status).toBe(429)
    expect(mocks.report).not.toHaveBeenCalled()
  })
  it('validates parameters and returns the shared report without public caching', async () => {
    expect((await GET(request('?days=365'))).status).toBe(400)
    expect((await GET(request('?audit=1'))).status).toBe(400)
    expect(mocks.report).not.toHaveBeenCalled()
    const result = await GET(request('?days=90&audit=true'))
    expect(result.status).toBe(200)
    expect(result.headers.get('Cache-Control')).toBe('private, no-store')
    expect(mocks.rpc).toHaveBeenCalledWith('can_use_mcp_full_catalog')
    expect(mocks.report).toHaveBeenCalledWith(
      expect.anything(),
      90,
      true,
      'summary',
      expect.anything(),
    )
    expect(await result.json()).toEqual({
      ok: true,
      data: { searchConsole: { status: 'not_configured', data: null } },
    })
  })
})
