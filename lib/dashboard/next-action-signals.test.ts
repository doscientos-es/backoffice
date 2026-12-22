import { describe, expect, it } from 'vitest'

import {
  agendaOnDay,
  latestContactByLead,
  linkedContactSignals,
  madridTime,
  mergeAgenda,
  suggestedFreeSlots,
  verifiedWorkspaceEmail,
  weekStart,
  type AgendaEvent,
} from './next-action-signals'

const now = new Date('2026-12-22T09:00:00Z')
const event = (extra: Partial<AgendaEvent> = {}): AgendaEvent => ({
  id: 'one',
  title: 'Reunión',
  start: '2026-12-22T10:00:00Z',
  end: '2026-12-22T11:00:00Z',
  allDay: false,
  busy: true,
  source: 'backoffice',
  href: '/calendar',
  ...extra,
})

describe('daily briefing source rules', () => {
  it('only accepts an exact confirmed Workspace identity, never an alias or fallback', () => {
    expect(verifiedWorkspaceEmail('Pol@doscientos.es', 'pol@doscientos.es', 'doscientos.es')).toBe(
      'pol@doscientos.es',
    )
    expect(
      verifiedWorkspaceEmail('pol@doscientos.es', 'gerard@doscientos.es', 'doscientos.es'),
    ).toBeNull()
    expect(
      verifiedWorkspaceEmail('pol@elsewhere.es', 'pol@elsewhere.es', 'doscientos.es'),
    ).toBeNull()
    expect(verifiedWorkspaceEmail(undefined, 'pol@doscientos.es', 'doscientos.es')).toBeNull()
  })
  it('ignores automated confirmation and tracks last direction independently of CRM updates', () => {
    const signals = linkedContactSignals([
      { lead_id: 'a', type: 'email_received', created_at: '2026-12-21T09:00:00Z' },
      {
        lead_id: 'a',
        type: 'email_sent',
        created_at: '2026-12-22T08:00:00Z',
        source: 'automatic_lead_confirmation',
      },
      { lead_id: 'b', type: 'email_sent', created_at: '2026-12-21T09:00:00Z' },
      { lead_id: 'b', type: 'email_received', created_at: '2026-12-22T11:00:00Z' },
    ])
    const latest = latestContactByLead(signals, now)
    expect(latest.get('a')?.direction).toBe('incoming')
    expect(latest.get('b')?.direction).toBe('outgoing')
  })
  it('does not count marketing campaign sends as personal replies', () => {
    const incoming = {
      lead_id: 'a',
      type: 'email_received',
      created_at: '2026-12-21T09:00:00Z',
    }
    const campaign = {
      lead_id: 'a',
      type: 'email_sent',
      created_at: '2026-12-22T08:00:00Z',
    }
    const signals = linkedContactSignals([
      incoming,
      { ...campaign, campaign_id: 'campaign' },
      { ...campaign, sequence_step_id: 'step' },
      { ...campaign, marketing_send_id: 'send' },
    ])
    expect(signals).toHaveLength(1)
    expect(latestContactByLead(signals, now).get('a')?.direction).toBe('incoming')
  })
  it('coalesces duplicate mirrored appointments and honors Madrid DST', () => {
    expect(madridTime('2026-12-22', 9).toISOString()).toBe('2026-12-22T08:00:00.000Z')
    expect(madridTime('2026-07-22', 9).toISOString()).toBe('2026-07-22T07:00:00.000Z')
    expect(weekStart('2026-12-22')).toBe('2026-12-21')
    const events = mergeAgenda(
      [event({ end: null })],
      [event({ id: 'google', source: 'google_calendar' })],
    )
    expect(events).toHaveLength(1)
    expect(events[0]?.end).toBe('2026-12-22T11:00:00Z')
    expect(suggestedFreeSlots(events, '2026-12-22', now).slots.map((x) => x.minutes)).toEqual([
      60, 360,
    ])
  })
  it('orders offset and UTC appointments by their real instant and all-day entries by Madrid midnight', () => {
    const sorted = mergeAgenda(
      [
        event({ id: 'later', start: '2026-12-22T09:30:00Z' }),
        event({ id: 'previous', start: '2026-12-21T22:30:00Z' }),
      ],
      [
        event({ id: 'earlier', start: '2026-12-22T10:00:00+01:00' }),
        event({ id: 'all-day', allDay: true, start: '2026-12-22', end: '2026-12-23' }),
        event({ id: 'after-midnight', start: '2026-12-21T23:30:00Z' }),
      ],
    )
    expect(sorted.map(({ id }) => id)).toEqual([
      'previous',
      'all-day',
      'after-midnight',
      'earlier',
      'later',
    ])
  })
  it('does not count transparent events as busy or fabricate availability for unknown durations', () => {
    const transparent = event({ busy: false })
    const unknown = event({ id: 'two', end: null })
    expect(suggestedFreeSlots([transparent], '2026-12-22', now).slots[0]?.minutes).toBe(480)
    expect(suggestedFreeSlots([unknown], '2026-12-22', now).incomplete).toBe(true)
    const allDay = event({ allDay: true, start: '2026-12-22', end: '2026-12-23' })
    expect(agendaOnDay(allDay, '2026-12-23')).toBe(false)
    expect(suggestedFreeSlots([allDay], '2026-12-22', now).slots).toEqual([])
  })
})
