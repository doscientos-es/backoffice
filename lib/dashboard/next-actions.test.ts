import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'

import { getNextActions } from './next-actions'

const owner = { id: 'owner', name: 'Owner', role: 'owner' as const }
const member = { id: 'member', name: 'Member', role: 'delivery' as const }
const now = new Date('2026-12-22T09:00:00Z')
const task = (id: string, extra: Record<string, unknown> = {}) => ({
  id, title: id, status: 'todo', priority: 'medium', kind: 'task',
  assignee_id: owner.id, project_id: 'p', lead_id: null, due_date: '2026-12-22',
  start_at: null, updated_at: '2026-12-22T08:00:00Z', estimated_hours: 1,
  blocked_reason: null, blocker_owner_id: null, ...extra,
})

function fixture(data: Record<string, unknown[] | null>) {
  const calls: string[] = []
  const db = {
    from(table: string) {
      calls.push(table)
      const query = {
        select: () => query, is: () => query, in: () => query, order: () => query,
        eq: () => query, or: () => query, not: () => query,
        limit: () => query,
        then: (resolve: (value: unknown) => void) => resolve({ data: data[table] ?? [], error: data[table] === null ? { message: 'denied' } : null }),
      }
      return query
    },
  } as unknown as SupabaseClient
  // PostgREST builders remain chainable after .limit().
  return { db, calls }
}

describe('next actions service', () => {
  it('keeps company and personal work separate; never fits blocked or in-progress work', async () => {
    const { db } = fixture({
      tasks: [
        task('mine'),
        task('blocked', { blocked_reason: 'dependency', priority: 'urgent' }),
        task('started', { status: 'in_progress' }),
        task('tomorrow', { due_date: '2026-12-23' }),
        task('colleague', { assignee_id: member.id }),
      ],
      invoices: [{ id: 'draft', status: 'draft', total: 500, due_date: null }],
      team_members: [owner, member],
    })
    const brief = await getNextActions(db, { actor: owner, member: owner, includeBusiness: true, availableMinutes: 120, now })
    expect(brief.focus.map(a => a.id)).not.toContain('colleague')
    expect(brief.team.map(a => a.id)).toContain('colleague')
    expect(brief.billingReview[0]?.reason).toContain('no consta')
    expect(brief.inProgress.map(a => a.id)).toContain('started')
    expect(brief.tomorrowCommitments.map(a => a.id)).toContain('tomorrow')
    expect(brief.timePlan?.selected.map(a => a.id)).toEqual(['mine', 'tomorrow'])
  })

  it('does not request company finance or CRM for delivery members and rejects other member scopes', async () => {
    const { db, calls } = fixture({ tasks: null })
    const brief = await getNextActions(db, { actor: member, member, includeBusiness: false, now })
    expect(brief.sources.tasks).toBe('unavailable')
    expect(brief.sources.invoices).toBe('not_permitted')
    expect(calls).not.toContain('invoices')
    await expect(getNextActions(db, { actor: member, member: owner, includeBusiness: false, now })).rejects.toThrow('Forbidden')
  })
})
