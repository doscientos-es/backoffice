import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  getUser: vi.fn(),
  rpc: vi.fn(),
  getNextActions: vi.fn(),
  rate: vi.fn(),
  member: vi.fn(),
}))
vi.mock('@supabase/supabase-js', () => ({ createClient: mocks.createClient }))
vi.mock('@/lib/env', () => ({
  publicEnv: {
    NEXT_PUBLIC_SUPABASE_URL: 'https://test.example',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-key',
  },
}))
vi.mock('@/lib/dashboard/next-actions', () => ({ getNextActions: mocks.getNextActions }))
vi.mock('@/lib/ratelimit', () => ({ distributedRateLimit: mocks.rate }))
import { POST } from './route'

const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const request = (body: unknown = {}, token: string | null = 'fixture') =>
  new Request('https://test.example/api/integrations/mcp-next-actions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(body),
  })
describe('next actions endpoint', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    const builder = {
      select: () => builder,
      eq: () => builder,
      is: () => builder,
      maybeSingle: mocks.member,
    }
    mocks.createClient.mockReturnValue({
      auth: { getUser: mocks.getUser },
      rpc: mocks.rpc,
      from: () => builder,
    })
    mocks.getUser.mockResolvedValue({
      data: { user: { id: userId, email: 'pol@doscientos.es', email_confirmed_at: '2026-01-01' } },
      error: null,
    })
    mocks.member.mockResolvedValue({
      data: {
        id: userId,
        name: 'Pol',
        role: 'owner',
        email: 'pol@doscientos.es',
        onboarded_at: '2026-01-01',
      },
      error: null,
    })
    mocks.rpc.mockResolvedValue({ data: false, error: null })
    mocks.rate.mockResolvedValue({ success: true })
    mocks.getNextActions.mockResolvedValue({ sources: {} })
  })
  it('rejects anonymous, arbitrary credential fields and other-member queries without full access', async () => {
    expect((await POST(request({}, null))).status).toBe(401)
    expect((await POST(request({ authEmail: 'gerard@doscientos.es' }))).status).toBe(400)
    expect((await POST(request({ memberName: 'Gerard', includeBusiness: true }))).status).toBe(403)
    expect(mocks.getNextActions).not.toHaveBeenCalled()
  })
  it('only takes identity from auth and marks result private', async () => {
    const result = await POST(request())
    expect(result.status).toBe(200)
    expect(result.headers.get('cache-control')).toBe('private, no-store')
    expect(mocks.getNextActions).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ authEmail: 'pol@doscientos.es', includeBusiness: false }),
    )
    mocks.getUser.mockResolvedValueOnce({
      data: { user: { id: userId, email: 'pol@doscientos.es' } },
      error: null,
    })
    await POST(request())
    expect(mocks.getNextActions).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ authEmail: null }),
    )
  })
  it('rate limits before reading external or private context', async () => {
    mocks.rate.mockResolvedValueOnce({ success: false })
    expect((await POST(request())).status).toBe(429)
    expect(mocks.getNextActions).not.toHaveBeenCalled()
  })
})
