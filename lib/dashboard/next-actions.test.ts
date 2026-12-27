import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'

import { getNextActions } from './next-actions'

const owner = { id: 'owner', name: 'Owner', role: 'owner' as const }
const member = { id: 'member', name: 'Member', role: 'delivery' as const }
const now = new Date('2026-12-22T09:00:00Z')
const task = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: id,
  status: 'todo',
  priority: 'medium',
  kind: 'task',
  assignee_id: owner.id,
  project_id: 'p',
  lead_id: null,
  due_date: '2026-12-22',
  start_at: null,
  updated_at: '2026-12-22T08:00:00Z',
  estimated_hours: 1,
  blocked_reason: null,
  blocker_owner_id: null,
  ...extra,
})

function fixture(data: Record<string, unknown[] | null>) {
  const calls: string[] = []
  const db = {
    from(table: string) {
      calls.push(table)
      const filters: Array<(row: Record<string, unknown>) => boolean> = []
      const filterBilling = table === 'invoice_payments' || table === 'proposal_items'
      const query = {
        select: () => query,
        is: () => query,
        in: (column: string, values: unknown[]) => {
          if (filterBilling) filters.push((row) => values.includes(row[column]))
          return query
        },
        order: () => query,
        eq: (column: string, value: unknown) => {
          if (filterBilling) filters.push((row) => row[column] === value)
          return query
        },
        neq: () => query,
        lt: () => query,
        or: () => query,
        not: (column: string, operator: string, value: unknown) => {
          if (table === 'invoice_payments' && operator === 'is' && value === null)
            filters.push((row) => row[column] != null)
          return query
        },
        limit: () => query,
        then: (resolve: (value: unknown) => void) =>
          resolve({
            data: (data[table] ?? []).filter((row) =>
              filters.every((filter) => filter(row as Record<string, unknown>)),
            ),
            error: data[table] === null ? { message: 'denied' } : null,
          }),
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
    const brief = await getNextActions(db, {
      actor: owner,
      member: owner,
      includeBusiness: true,
      availableMinutes: 120,
      now,
    })
    expect(brief.focus.map((a) => a.id)).not.toContain('colleague')
    expect(brief.team.map((a) => a.id)).toContain('colleague')
    expect(brief.billingReview[0]?.reason).toContain('no consta')
    expect(brief.inProgress.map((a) => a.id)).toContain('started')
    expect(brief.tomorrowCommitments.map((a) => a.id)).toContain('tomorrow')
    expect(brief.timePlan?.selected.map((a) => a.id)).toEqual(['mine', 'tomorrow'])
  })

  it('does not request company finance or CRM for delivery members and rejects other member scopes', async () => {
    const { db, calls } = fixture({ tasks: null })
    const brief = await getNextActions(db, { actor: member, member, includeBusiness: false, now })
    expect(brief.sources.tasks).toBe('unavailable')
    expect(brief.sources.invoices).toBe('not_permitted')
    expect(calls).not.toContain('invoices')
    expect(calls).not.toContain('invoice_payments')
    expect(calls).not.toContain('proposal_items')
    await expect(
      getNextActions(db, { actor: member, member: owner, includeBusiness: false, now }),
    ).rejects.toThrow('Forbidden')
  })
})

describe('linked customer, schedule and billing signals', () => {
  const lead = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    name: id,
    status: 'contacted',
    company: null,
    assigned_to: owner.id,
    email: id + '@example.test',
    created_at: '2026-12-10T09:00:00Z',
    updated_at: '2026-12-22T08:00:00Z',
    first_contacted_at: '2026-12-10T09:00:00Z',
    ...extra,
  })
  it('includes collaborator tasks and appointments, preserves personal versus company waiting queues', async () => {
    const { db } = fixture({
      tasks: [
        task('collaborator', {
          assignee_id: member.id,
          task_members: [{ member_id: owner.id }],
          status: 'in_progress',
        }),
        task('event', {
          kind: 'event',
          assignee_id: null,
          task_members: [{ member_id: owner.id }],
          start_at: '2026-12-23T12:00:00Z',
          end_at: '2026-12-23T13:00:00Z',
        }),
        task('scheduled', {
          kind: 'reminder',
          lead_id: 'scheduled-lead',
          action_type: 'meeting',
          start_at: '2026-12-23T10:00:00Z',
          end_at: null,
        }),
      ],
      leads: [
        lead('mine'),
        lead('other', { assigned_to: member.id }),
        lead('scheduled-lead'),
        lead('customer', { status: 'won' }),
      ],
      lead_interactions: [
        { lead_id: 'mine', type: 'email_received', created_at: '2026-12-21T09:00:00Z' },
        { lead_id: 'other', type: 'email_received', created_at: '2026-12-21T10:00:00Z' },
        { lead_id: 'scheduled-lead', type: 'email_received', created_at: '2026-12-21T10:00:00Z' },
        { lead_id: 'customer', type: 'email_received', created_at: '2026-12-21T11:00:00Z' },
      ],
    })
    const brief = await getNextActions(db, {
      actor: owner,
      member: owner,
      includeBusiness: true,
      now,
    })
    expect(brief.focus.map((x) => x.id)).toContain('collaborator')
    expect(brief.unfinishedThisWeek.map((x) => x.id)).toContain('collaborator')
    expect(brief.agendaTomorrow.map((x) => x.id)).toEqual(['scheduled', 'event'])
    expect(brief.focus.map((x) => x.id)).not.toContain('scheduled-lead')
    expect(brief.waitingForUs.map((x) => x.id)).toEqual(
      expect.arrayContaining(['mine', 'customer', 'scheduled-lead']),
    )
    expect(brief.waitingForUs.map((x) => x.id)).not.toContain('other')
    expect(brief.companyWaitingForUs.map((x) => x.id)).toContain('other')
    expect(brief.sources.calendar).toBe('not_permitted')
    expect(brief.availability.reliable).toBe(false)
  })
  it('keeps upcoming appointments visible even when earlier items fill the daily limit', async () => {
    const { db } = fixture({
      tasks: [
        ...Array.from({ length: 7 }, (_, i) =>
          task('past-' + i, {
            kind: 'reminder',
            action_type: 'call',
            lead_id: 'lead-' + i,
            start_at: '2026-12-22T07:00:00Z',
            end_at: '2026-12-22T07:30:00Z',
          }),
        ),
        task('upcoming', {
          kind: 'event',
          start_at: '2026-12-22T10:00:00Z',
          end_at: '2026-12-22T11:00:00Z',
        }),
      ],
    })
    const brief = await getNextActions(db, {
      actor: owner,
      member: owner,
      includeBusiness: true,
      now,
      limit: 6,
    })
    expect(brief.agendaToday).toHaveLength(6)
    expect(brief.upcomingAgendaToday.map((x) => x.id)).toEqual(['upcoming'])
  })
  it('does not recommend a second invoice for a plan item or subscription period already linked', async () => {
    const accepted = (id: string) => ({
      id,
      title: id,
      client_id: 'client',
      project_id: 'project',
      responded_at: '2026-12-20T10:00:00Z',
      delivered_at: null,
      payment_plan: [],
      payment_schedule: 'half_half',
    })
    const { db } = fixture({
      proposals: [
        accepted('new'),
        accepted('existing'),
        accepted('paid-externally'),
        accepted('pending-payment'),
        accepted('recurring-only'),
        accepted('zero-price'),
        accepted('no-items'),
      ],
      proposal_items: [
        ...['new', 'existing', 'paid-externally', 'pending-payment'].map((proposal_id) => ({
          proposal_id,
          billing_cycle: 'none',
          quantity: 1,
          unit_price: 100,
          vat_rate: 21,
        })),
        { proposal_id: 'new', billing_cycle: 'monthly', quantity: 1, unit_price: 50, vat_rate: 21 },
        {
          proposal_id: 'recurring-only',
          billing_cycle: 'monthly',
          quantity: 1,
          unit_price: 50,
          vat_rate: 21,
        },
        {
          proposal_id: 'zero-price',
          billing_cycle: 'none',
          quantity: 1,
          unit_price: 0,
          vat_rate: 21,
        },
      ],
      invoice_payments: [
        {
          proposal_id: 'paid-externally',
          proposal_payment_plan_item_id: 'acceptance',
          status: 'confirmed',
        },
        {
          proposal_id: 'pending-payment',
          proposal_payment_plan_item_id: 'acceptance',
          status: 'pending',
        },
      ],
      invoices: [
        {
          id: 'linked',
          proposal_id: 'existing',
          proposal_payment_plan_item_id: 'acceptance',
          status: 'issued',
          due_date: '2027-01-19',
        },
        {
          id: 'period',
          subscription_id: 'linked-subscription',
          subscription_period_start: '2026-12-22',
          status: 'issued',
          due_date: '2027-01-19',
        },
      ],
      subscriptions: [
        { id: 'unbilled', name: 'Unbilled', next_invoice_date: '2026-12-22', end_date: null },
        {
          id: 'linked-subscription',
          name: 'Existing',
          next_invoice_date: '2026-12-22',
          end_date: null,
        },
      ],
    })
    const brief = await getNextActions(db, {
      actor: owner,
      member: owner,
      includeBusiness: true,
      now,
    })
    expect(brief.billingReview.map((x) => x.id)).toEqual([
      'new:acceptance',
      'pending-payment:acceptance',
      'unbilled',
    ])
    expect(brief.companyCommercial.map((x) => x.id)).not.toContain('new:acceptance')
  })
  it.each([
    { condition: 'unavailable', payments: null },
    {
      condition: 'truncated',
      payments: Array.from({ length: 301 }, (_, index) => ({
        proposal_id: 'p',
        proposal_payment_plan_item_id: `other-milestone-${index}`,
        status: 'confirmed',
      })),
    },
  ])('withholds proposal billing when confirmed payments are $condition', async ({ payments }) => {
    const { db } = fixture({
      proposals: [
        {
          id: 'p',
          title: 'P',
          client_id: 'client',
          responded_at: '2026-12-20T10:00:00Z',
          payment_schedule: 'upfront',
        },
      ],
      proposal_items: [
        { proposal_id: 'p', billing_cycle: 'none', quantity: 1, unit_price: 100, vat_rate: 21 },
      ],
      invoice_payments: payments,
      subscriptions: [{ id: 's', name: 'S', next_invoice_date: '2026-12-22', end_date: null }],
    })
    const brief = await getNextActions(db, {
      actor: owner,
      member: owner,
      includeBusiness: true,
      now,
    })
    expect(brief.billingReview.map((action) => action.id)).toEqual(['s'])
    expect(brief.sources.billingLinks).toBe('truncated')
  })
  it.each([
    { condition: 'unavailable', items: null },
    {
      condition: 'truncated',
      items: Array.from({ length: 301 }, () => ({
        proposal_id: 'p',
        billing_cycle: 'none',
        quantity: 1,
        unit_price: 100,
        vat_rate: 21,
      })),
    },
  ])('withholds proposal billing when the one-time item scan is $condition', async ({ items }) => {
    const { db } = fixture({
      proposals: [
        {
          id: 'p',
          title: 'P',
          client_id: 'client',
          responded_at: '2026-12-20T10:00:00Z',
          payment_schedule: 'upfront',
        },
      ],
      proposal_items: items,
      subscriptions: [{ id: 's', name: 'S', next_invoice_date: '2026-12-22', end_date: null }],
    })
    const brief = await getNextActions(db, {
      actor: owner,
      member: owner,
      includeBusiness: true,
      now,
    })
    expect(brief.billingReview.map((action) => action.id)).toEqual(['s'])
    expect(brief.sources.billingLinks).toBe('truncated')
  })
  it('withholds missing-invoice suggestions when invoice links cannot be verified', async () => {
    const { db } = fixture({
      proposals: [
        {
          id: 'p',
          title: 'P',
          client_id: 'client',
          responded_at: '2026-12-20T10:00:00Z',
          payment_schedule: 'upfront',
        },
      ],
      proposal_items: [
        { proposal_id: 'p', billing_cycle: 'none', quantity: 1, unit_price: 100, vat_rate: 21 },
      ],
      invoices: null,
      subscriptions: [{ id: 's', name: 'S', next_invoice_date: '2026-12-22', end_date: null }],
    })
    const brief = await getNextActions(db, {
      actor: owner,
      member: owner,
      includeBusiness: true,
      now,
    })
    expect(brief.billingReview).toEqual([])
    expect(brief.sources.billingLinks).toBe('truncated')
  })
})
