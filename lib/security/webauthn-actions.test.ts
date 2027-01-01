import { beforeEach, describe, expect, it, vi } from 'vitest'

const user = { id: 'member-id', role: 'member', email: 'member@example.com', name: 'Member' }
const { hasAal2Session, requireUser, createPasskeyRegistrationOptions } = vi.hoisted(() => ({
  hasAal2Session: vi.fn(),
  requireUser: vi.fn(),
  createPasskeyRegistrationOptions: vi.fn(),
}))

vi.mock('@/lib/auth', () => ({ hasAal2Session, requireUser }))
vi.mock('@/lib/supabase/server', () => ({ createServerClient: vi.fn() }))
vi.mock('./user-verification', () => ({ grantUserVerification: vi.fn() }))
vi.mock('./webauthn', () => ({ createPasskeyRegistrationOptions }))

import { beginAccountPasskeyRegistration, grantUserVerificationFromMfa } from './webauthn-actions'

describe('personal passkey enrollment', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    requireUser.mockResolvedValue(user)
  })

  it('requires a recent Authenticator verification before creating a challenge', async () => {
    hasAal2Session.mockResolvedValue(false)
    await expect(beginAccountPasskeyRegistration()).resolves.toMatchObject({ ok: false })
    expect(hasAal2Session).toHaveBeenCalledWith({ totpWithinSeconds: 300 })
    expect(createPasskeyRegistrationOptions).not.toHaveBeenCalled()
  })

  it('enrolls a personal credential for the signed-in member', async () => {
    hasAal2Session.mockResolvedValue(true)
    const options = { challenge: 'personal-challenge' }
    createPasskeyRegistrationOptions.mockResolvedValue(options)
    await expect(beginAccountPasskeyRegistration()).resolves.toEqual({ ok: true, options })
    expect(createPasskeyRegistrationOptions).toHaveBeenCalledWith(user, false)
  })

  it('does not exchange account MFA for a vault grant', async () => {
    await expect(
      grantUserVerificationFromMfa({ intent: 'vault.unlock', resource: 'vault' }),
    ).resolves.toMatchObject({ ok: false })
  })
})
