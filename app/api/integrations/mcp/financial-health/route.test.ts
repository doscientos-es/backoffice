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
vi.mock('@/lib/finance/health-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/finance/health-query')>()),
  getFinancialHealth: mocks.report,
}))
vi.mock('@/lib/ratelimit', () => ({ distributedRateLimit: mocks.rateLimit }))

import { GET } from './route'

const request = (query = '', token: string | null = 'test-token') =>
  new Request('https://test.example/api/integrations/mcp/financial-health' + query, {
    headers: token ? { Authorization: 'Bearer ' + token } : {},
  })

describe('MCP financial health endpoint', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.createClient.mockReturnValue({ auth: { getUser: mocks.getUser }, rpc: mocks.rpc })
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'user-id' } }, error: null })
    mocks.rpc.mockResolvedValue({ data: true, error: null })
    mocks.rateLimit.mockResolvedValue({ success: true })
    mocks.report.mockResolvedValue({ profit: { invoicedNet: 100 } })
  })

  it('does not query private data without a valid user session and full catalog permission', async () => {
    expect((await GET(request('', null))).status).toBe(401)
    mocks.getUser.mockResolvedValueOnce({ data: { user: null }, error: null })
    expect((await GET(request())).status).toBe(401)
    mocks.rpc.mockResolvedValueOnce({ data: false, error: null })
    expect((await GET(request())).status).toBe(403)
    expect(mocks.report).not.toHaveBeenCalled()
  })

  it('checks the range and returns authenticated, uncached data from the same calculation', async () => {
    expect((await GET(request('?months=13'))).status).toBe(400)
    expect((await GET(request('?from=2026-10-01&to=2025-01-01'))).status).toBe(400)
    expect(mocks.report).not.toHaveBeenCalled()
    const result = await GET(request('?months=6&growth=0.15'))
    expect(result.status).toBe(200)
    expect(result.headers.get('Cache-Control')).toBe('private, no-store')
    expect(await result.json()).toEqual({ ok: true, data: { profit: { invoicedNet: 100 } } })
    expect(mocks.rpc).toHaveBeenCalledWith('can_use_mcp_full_catalog')
    expect(mocks.report).toHaveBeenCalledTimes(1)
  })
})
