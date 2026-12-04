import { describe, expect, it } from 'vitest'

import { buildPendingItems, summarizeTasks } from './client-hub-model'

const task = (status: string, due: string | null, title = 't') => ({
  project_id: 'p',
  title,
  client_title: null,
  status,
  due_date: due,
})

describe('summarizeTasks', () => {
  it('ignores cancelled tasks and picks the earliest open task as next step', () => {
    const result = summarizeTasks([
      task('done', '2026-12-10'),
      task('cancelled', '2026-12-11'),
      task('todo', '2027-01-20', 'late'),
      task('in_progress', '2026-12-18', 'soon'),
      task('todo', null, 'undated'),
    ])
    expect(result).toMatchObject({ done: 1, total: 4, percent: 25 })
    expect(result.next).toEqual({ title: 'soon', dueDate: '2026-12-18' })
  })

  it('prefers the client-facing title and handles an empty list', () => {
    const [first] = [{ ...task('todo', null), client_title: ' Visible ' }]
    expect(summarizeTasks([first!]).next?.title).toBe('Visible')
    expect(summarizeTasks([])).toEqual({ done: 0, total: 0, percent: 0, next: null })
  })
})

describe('buildPendingItems', () => {
  it('lists only actionable items and puts overdue invoices first', () => {
    const items = buildPendingItems(
      {
        proposals: [
          {
            id: 'a',
            number: 'P-1',
            title: null,
            total: 100,
            status: 'sent',
            href: '/p/proposal/a',
          },
          {
            id: 'b',
            number: 'P-2',
            title: null,
            total: 100,
            status: 'accepted',
            href: '/p/proposal/b',
          },
        ],
        invoices: [
          {
            id: 'c',
            number: 'F-1',
            total: 50,
            status: 'issued',
            dueDate: '2099-01-01',
            href: '/p/invoice/c',
          },
          {
            id: 'd',
            number: 'F-2',
            total: 60,
            status: 'issued',
            dueDate: '2026-01-01',
            href: '/p/invoice/d',
          },
          {
            id: 'e',
            number: 'F-3',
            total: 70,
            status: 'paid',
            dueDate: null,
            href: '/p/invoice/e',
          },
        ],
        ndas: [
          { id: 'f', name: 'SACMA', status: 'pending', href: '/p/nda/f' },
          { id: 'g', name: 'SACMA', status: 'signed', href: '/p/nda/g' },
        ],
      },
      '2026-12-04',
    )
    expect(items.map((item) => item.id)).toEqual(['d', 'c', 'a', 'f'])
    expect(items[0]).toMatchObject({ kind: 'invoice', overdue: true })
    expect(items[1]).toMatchObject({ overdue: false })
  })
})
