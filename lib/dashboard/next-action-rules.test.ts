import { describe, expect, it } from 'vitest'

import { daysSince, fitTime, madridDay, rankActions, shiftDay, type NextAction } from './next-action-rules'

const action = (id: string, score: number, estimatedMinutes: number | null, blocked = false): NextAction => ({
  id, kind: 'task', title: id, reason: 'test', nextStep: 'test', score, date: null,
  href: '/tasks/' + id, ownerId: null, blocked, estimatedMinutes,
})

describe('daily next action rules', () => {
  it('orders by urgency and removes duplicates', () => {
    expect(rankActions([action('a', 20, 10), action('b', 80, 20), action('a', 90, 10)])
      .map(item => [item.id, item.score])).toEqual([['a', 90], ['b', 80]])
  })
  it('does not fit blocked, unknown, or oversized work into a time budget', () => {
    const plan = fitTime([action('blocked', 99, 30, true), action('unknown', 98, null),
      action('large', 97, 121), action('first', 80, 90), action('second', 70, 30)], 120)
    expect(plan.selected.map(item => item.id)).toEqual(['first', 'second'])
    expect(plan.remainingMinutes).toBe(0)
  })
  it('uses Madrid dates across midnight and daylight saving time', () => {
    expect(madridDay(new Date('2026-03-28T23:30:00Z'))).toBe('2026-03-29')
    expect(shiftDay('2026-03-29', 1)).toBe('2026-03-30')
    expect(daysSince('2026-03-30', '2026-03-28T23:30:00Z')).toBe(1)
  })
})
