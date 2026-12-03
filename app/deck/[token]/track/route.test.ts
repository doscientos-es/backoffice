import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  auth: { ok: false, reason: 'no_session' } as { ok: boolean; reason?: string },
  proposal: { id: 'p', status: 'sent', is_client_visible: true, portal_password_hash: 'hash' },
  unlocked: true,
}))
const insert = vi.hoisted(() => vi.fn(async () => ({ error: null })))
const notify = vi.hoisted(() => vi.fn())

vi.mock('@/lib/auth', () => ({ getCurrentUser: async () => state.auth }))
vi.mock('@/lib/portal/access', () => ({ isPortalUnlocked: async () => state.unlocked }))
vi.mock('@/lib/notifications/dispatch', () => ({ dispatchNotifications: notify }))
vi.mock('@/lib/proposals/engagement', () => ({ recordProposalEngagement: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        is: () => query,
        maybeSingle: async () => ({ data: state.proposal }),
        insert,
      }
      return query
    },
  }),
}))

import { POST } from './route'

const token = 'a'.repeat(48)
const context = { params: Promise.resolve({ token }) }
const slide = {
  sessionId: 'session-example',
  slideKey: 'example',
  slideIndex: 2,
  totalSlides: 3,
  dwellMs: 1200,
  isFinal: true,
}

function request(body = slide) {
  return new Request(`https://example.test/deck/${token}/track`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

describe('deck slide tracking', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.auth = { ok: false, reason: 'no_session' }
    state.proposal.is_client_visible = true
    state.unlocked = true
  })

  it('does not mark a teammate as a customer or notify on preview', async () => {
    state.auth = { ok: true }
    expect((await POST(request(), context)).status).toBe(200)
    expect(insert).not.toHaveBeenCalled()
    expect(notify).not.toHaveBeenCalled()
  })

  it('does not track a hidden or locked presentation', async () => {
    state.proposal.is_client_visible = false
    expect((await POST(request(), context)).status).toBe(404)
    state.proposal.is_client_visible = true
    state.unlocked = false
    expect((await POST(request(), context)).status).toBe(404)
    expect(insert).not.toHaveBeenCalled()
  })

  it('keeps tracking available to visitors of an unlocked public presentation', async () => {
    expect((await POST(request({ ...slide, isFinal: false }), context)).status).toBe(200)
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ proposal_id: 'p', viewer_type: 'client', surface: 'deck' }),
    )
  })
})
