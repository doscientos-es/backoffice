import { describe, expect, it } from 'vitest'

import {
  availableSections,
  emptyInput,
  filterHref,
  leadsInput,
  navigateInput,
  projectsInput,
  tasksInput,
} from './pilot'

describe('WebMCP pilot contracts', () => {
  it.each(['owner', 'admin', 'member', 'sales', 'viewer'] as const)(
    'exposes six approved routes to %s',
    (role) => {
      expect(availableSections(role)).toHaveLength(6)
    },
  )
  it.each(['delivery', 'accountant'] as const)('never exposes leads to %s', (role) => {
    expect(availableSections(role)).toHaveLength(5)
    expect(availableSections(role).map(({ href }) => href)).not.toContain('/leads')
  })
  it.each([
    '/vault',
    '/settings/team',
    '/finance',
    '//example.org',
    'javascript:alert(1)',
    '/leads?status=new',
  ])('rejects arbitrary destination %s', (section) => {
    expect(navigateInput.safeParse({ section }).success).toBe(false)
  })
  it('only accepts declared properties', () => {
    expect(emptyInput.safeParse({ userId: 'other' }).success).toBe(false)
    expect(leadsInput.safeParse({ status: 'new', role: 'owner' }).success).toBe(false)
  })
  it('encodes query, starts a fresh list and preserves valid status/attention', () => {
    const input = leadsInput.parse({ q: '  A&B ? #  ', status: 'new', attention: 'urgent' })
    const url = new URL(filterHref('/leads', input), 'https://test.invalid')
    expect(url.searchParams.get('q')).toBe('A&B ? #')
    expect(url.searchParams.get('view')).toBe('list')
    expect(url.searchParams.get('status')).toBe('new')
    expect(url.searchParams.get('attention')).toBe('urgent')
    expect(url.searchParams.has('page')).toBe(false)
  })
  it('supports board view on leads', () => {
    expect(filterHref('/leads', leadsInput.parse({ view: 'board' }))).toBe('/leads?view=board')
  })
  it('uses the existing project filter', () => {
    expect(filterHref('/projects', projectsInput.parse({ status: 'active' }))).toBe(
      '/projects?status=active',
    )
  })
  it('uses the task list view for a status and converts the blocked filter', () => {
    expect(
      filterHref('/tasks', tasksInput.parse({ status: 'todo', priority: 'urgent', blocked: true })),
    ).toBe('/tasks?view=list&status=todo&priority=urgent&blocked=yes')
  })
  it('omits a false blocked filter', () => {
    expect(filterHref('/tasks', tasksInput.parse({ blocked: false }))).toBe('/tasks?view=list')
  })
  it.each(['', ' ', 'x'.repeat(121)])('rejects empty or oversized search', (q) => {
    expect(leadsInput.safeParse({ q }).success).toBe(false)
  })
  it('rejects unknown enum, wrong types and unsupported task board', () => {
    expect(leadsInput.safeParse({ status: 'qualifying' }).success).toBe(false)
    expect(projectsInput.safeParse({ status: 'new' }).success).toBe(false)
    expect(tasksInput.safeParse({ blocked: 'yes' }).success).toBe(false)
    expect(tasksInput.safeParse({ view: 'board' }).success).toBe(false)
  })
})
