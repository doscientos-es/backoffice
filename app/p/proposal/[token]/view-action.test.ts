import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  auth: { ok: false, reason: 'no_session' } as { ok: boolean; reason?: string },
  cookieNames: [] as string[],
  proposal: null as Record<string, unknown> | null,
  unlocked: true,
}))
const trackProposalView = vi.hoisted(() => vi.fn())
const from = vi.hoisted(() =>
  vi.fn(() => {
    const query = {
      select: () => query,
      eq: () => query,
      is: () => query,
      maybeSingle: async () => ({ data: state.proposal }),
    }
    return query
  }),
)

vi.mock('next/headers', () => ({
  cookies: async () => ({ getAll: () => state.cookieNames.map((name) => ({ name })) }),
}))
vi.mock('@/lib/auth', () => ({ getCurrentUser: async () => state.auth }))
vi.mock('@/lib/portal/access', () => ({ isPortalUnlocked: async () => state.unlocked }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from }) }))
vi.mock('./_lib/track-view', () => ({ trackProposalView }))

import { trackExternalProposalOpen } from './view-action'

const token = 'a'.repeat(48)

describe('external proposal opens', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.auth = { ok: false, reason: 'no_session' }
    state.cookieNames = []
    state.proposal = { id: 'proposal', status: 'sent', is_client_visible: true }
    state.unlocked = true
  })

  it.each(['portal', 'deck'] as const)(
    'records a customer visit on the %s surface',
    async (surface) => {
      await trackExternalProposalOpen(token, surface)
      expect(trackProposalView).toHaveBeenCalledOnce()
      expect(trackProposalView).toHaveBeenCalledWith({
        proposal: state.proposal,
        isTeam: false,
        teamMemberId: null,
        surface,
      })
    },
  )

  it('records an authenticated customer from the client portal', async () => {
    state.auth = { ok: false, reason: 'no_team_member' }
    state.cookieNames = ['sb-project-auth-token.0']
    await trackExternalProposalOpen(token, 'portal')
    expect(trackProposalView).toHaveBeenCalledOnce()
  })

  it('does not treat team sessions or unavailable authentication as customer visits', async () => {
    state.auth = { ok: true }
    await trackExternalProposalOpen(token, 'portal')
    state.auth = { ok: false, reason: 'db_error' }
    await trackExternalProposalOpen(token, 'portal')
    state.auth = { ok: false, reason: 'no_session' }
    state.cookieNames = ['sb-project-auth-token.0']
    await trackExternalProposalOpen(token, 'deck')
    expect(from).not.toHaveBeenCalled()
    expect(trackProposalView).not.toHaveBeenCalled()
  })

  it('ignores links unless the proposal is public and unlocked', async () => {
    state.proposal = { status: 'draft' }
    await trackExternalProposalOpen(token, 'portal')
    state.proposal = { status: 'sent', is_client_visible: false }
    await trackExternalProposalOpen(token, 'deck')
    state.proposal = { status: 'sent', is_client_visible: true }
    state.unlocked = false
    await trackExternalProposalOpen(token, 'portal')
    expect(trackProposalView).not.toHaveBeenCalled()
  })
})
