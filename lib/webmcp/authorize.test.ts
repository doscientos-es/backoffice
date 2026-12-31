import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { authorizeWebMcp } from './authorize'

const mocks = vi.hoisted(() => ({ getCurrentUser: vi.fn(), hasMfaAccess: vi.fn() }))
vi.mock('@/lib/auth', () => mocks)
const userId = 'c0d0e000-0000-4000-8000-000000000001'
const user = { id: userId, role: 'owner', onboardedAt: '2026-01-01' }

beforeEach(() => {
  vi.stubEnv('WEBMCP_PILOT', 'true')
  mocks.getCurrentUser.mockResolvedValue({ ok: true, user })
  mocks.hasMfaAccess.mockResolvedValue(true)
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

describe('WebMCP server authorization', () => {
  it('allows an onboarded member with MFA', async () => {
    expect(await authorizeWebMcp({ userId, section: '/leads' })).toHaveLength(6)
    expect(mocks.hasMfaAccess).toHaveBeenCalledWith(userId)
  })
  it('defaults off without authentication lookup', async () => {
    vi.stubEnv('WEBMCP_PILOT', '')
    expect(await authorizeWebMcp({ userId })).toBeNull()
    expect(mocks.getCurrentUser).not.toHaveBeenCalled()
  })
  it('rejects session expiration', async () => {
    mocks.getCurrentUser.mockResolvedValue({ ok: false, reason: 'no_session' })
    expect(await authorizeWebMcp({ userId })).toBeNull()
  })
  it('rejects identity change', async () => {
    expect(await authorizeWebMcp({ userId: 'c0d0e000-0000-4000-8000-000000000002' })).toBeNull()
  })
  it('rejects member without onboarding', async () => {
    mocks.getCurrentUser.mockResolvedValue({ ok: true, user: { ...user, onboardedAt: null } })
    expect(await authorizeWebMcp({ userId })).toBeNull()
  })
  it('rejects administrator without MFA', async () => {
    mocks.hasMfaAccess.mockResolvedValue(false)
    expect(await authorizeWebMcp({ userId })).toBeNull()
  })
  it('rechecks role revocation on every invocation', async () => {
    expect(await authorizeWebMcp({ userId, section: '/leads' })).not.toBeNull()
    mocks.getCurrentUser.mockResolvedValue({ ok: true, user: { ...user, role: 'delivery' } })
    expect(await authorizeWebMcp({ userId, section: '/leads' })).toBeNull()
    expect(await authorizeWebMcp({ userId, section: '/tasks' })).toHaveLength(5)
  })
  it('rejects arbitrary path, unknown fields and malformed ID', async () => {
    for (const input of [
      { userId, section: '/vault' },
      { userId, role: 'owner' },
      { userId: 'x' },
    ]) {
      expect(await authorizeWebMcp(input)).toBeNull()
    }
    expect(mocks.getCurrentUser).not.toHaveBeenCalled()
  })
})
