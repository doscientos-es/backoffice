import { beforeEach, describe, expect, it, vi } from 'vitest'

import { GET } from './route'

const { getCurrentUser, getLeadRecentActivity } = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  getLeadRecentActivity: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ getCurrentUser }))
vi.mock('@/lib/leads/queries', () => ({ getLeadRecentActivity }))

const id = '11111111-1111-4111-8111-111111111111'
const get = (leadId = id) =>
  GET(new Request('http://localhost'), { params: Promise.resolve({ id: leadId }) })

describe('recent lead activity', () => {
  beforeEach(() => vi.resetAllMocks())

  it('only reads activity for valid ids and users with lead access', async () => {
    getCurrentUser.mockResolvedValueOnce({ ok: false })
    expect((await get()).status).toBe(401)
    getCurrentUser.mockResolvedValueOnce({ ok: true, user: { role: 'delivery' } })
    expect((await get()).status).toBe(403)
    getCurrentUser.mockResolvedValueOnce({ ok: true, user: { role: 'sales' } })
    expect((await get('bad-id')).status).toBe(404)
    expect(getLeadRecentActivity).not.toHaveBeenCalled()
  })

  it('keeps responses private and distinguishes an empty history from an inaccessible lead', async () => {
    getCurrentUser.mockResolvedValue({ ok: true, user: { role: 'sales' } })
    getLeadRecentActivity.mockResolvedValueOnce(null).mockResolvedValueOnce([])
    expect((await get()).status).toBe(404)

    const result = await get()
    expect(result.headers.get('cache-control')).toBe('private, no-store')
    expect(await result.json()).toEqual({ interactions: [] })
    expect(getLeadRecentActivity).toHaveBeenLastCalledWith(id)
  })
})
