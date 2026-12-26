import { beforeEach, describe, expect, it, vi } from 'vitest'
const { googleFetch } = vi.hoisted(() => ({ googleFetch: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/env', () => ({
  isGoogleEnabled: () => true,
  serverEnv: () => ({ GOOGLE_WORKSPACE_DOMAIN: 'doscientos.es' }),
}))
vi.mock('@/lib/google/client', () => ({
  GOOGLE_SCOPES: { gmail: 'gmail', calendar: 'calendar' },
  googleFetch,
}))

import { readWorkspaceSignals } from './next-action-workspace'
const input = {
  authEmail: 'pol@doscientos.es',
  memberEmail: 'pol@doscientos.es',
  own: true,
  allowGmail: true,
  day: '2026-12-22',
  contacts: [{ id: 'customer', email: 'customer@example.test' }],
}

describe('workspace briefing adapter', () => {
  beforeEach(() => {
    googleFetch.mockReset()
  })
  it('refuses another member or unverified address without calling Google', async () => {
    expect((await readWorkspaceSignals({ ...input, own: false })).gmail.state).toBe('not_permitted')
    expect(
      (await readWorkspaceSignals({ ...input, memberEmail: 'gerard@doscientos.es' })).calendar
        .state,
    ).toBe('not_permitted')
    expect(googleFetch).not.toHaveBeenCalled()
  })
  it('uses only scoped metadata and masks private calendar events', async () => {
    googleFetch.mockImplementation(async (subject: string, scopes: string[], url: string) => {
      expect(subject).toBe('pol@doscientos.es')
      const target = new URL(url)
      if (scopes[0] === 'calendar') {
        expect(target.pathname).toContain('/primary/events')
        return {
          items: [
            {
              id: 'private',
              visibility: 'private',
              summary: 'Secret private title',
              start: { dateTime: '2026-12-22T10:00:00Z' },
              end: { dateTime: '2026-12-22T11:00:00Z' },
            },
            {
              id: 'declined',
              summary: 'Declined',
              attendees: [{ self: true, responseStatus: 'declined' }],
              start: { dateTime: '2026-12-22T12:00:00Z' },
            },
          ],
        }
      }
      if (target.pathname.endsWith('/messages')) {
        expect(target.searchParams.get('q')).toContain('from:customer@example.test')
        return { messages: [{ id: 'one' }, { id: 'auto' }] }
      }
      expect(target.searchParams.get('format')).toBe('metadata')
      expect(target.searchParams.get('fields')).not.toContain('body')
      return {
        id: 'one',
        internalDate: '1797930000000',
        labelIds: ['INBOX'],
        payload: {
          headers: [
            { name: 'From', value: 'Customer <customer@example.test>' },
            ...(target.pathname.endsWith('/auto')
              ? [{ name: 'Auto-Submitted', value: 'auto-replied' }]
              : []),
          ],
        },
      }
    })
    const result = await readWorkspaceSignals(input)
    expect(result.gmail.items).toHaveLength(1)
    expect(result.gmail.items[0]).toMatchObject({ leadId: 'customer', direction: 'incoming' })
    expect(result.calendar.items).toHaveLength(1)
    expect(result.calendar.items[0]?.title).toBe('Evento privado')
    expect(JSON.stringify(result)).not.toContain('Secret private title')
  })
  it('refuses ambiguous contacts and reports partial Gmail coverage', async () => {
    googleFetch.mockResolvedValue({ items: [] })
    const result = await readWorkspaceSignals({
      ...input,
      contacts: [...input.contacts, { id: 'duplicate', email: 'customer@example.test' }],
    })
    expect(result.gmail.state).toBe('truncated')
    expect(result.gmail.items).toEqual([])
    expect(googleFetch).toHaveBeenCalledTimes(1)
  })
})
