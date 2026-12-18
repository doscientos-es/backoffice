import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { GoalsWidget } from './goals-widget'

const months = vi.hoisted(() => vi.fn())
vi.mock('@/lib/dashboard/queries', () => ({ getGoalMonths: months }))
vi.mock('@/components/goals/goals-history-chart-lazy', () => ({
  GoalsHistoryChartLazy: () => null,
}))

const revenue = { month: '2026-03', rows: [{ metric: 'revenue', target: 100, actual: 60 }] }
const access = { showLeads: true, showFinance: true, canManage: true }

describe('GoalsWidget', () => {
  beforeEach(() => {
    months.mockReset()
  })
  it('skips the twelve historical requests when no goal is set', async () => {
    months.mockResolvedValueOnce([{ month: '2026-03', rows: [] }])
    expect(await GoalsWidget(access)).toBeNull()
    expect(months).toHaveBeenCalledExactlyOnceWith(1)
  })
  it('does not request financial history for a role without financial access', async () => {
    months.mockResolvedValueOnce([revenue])
    expect(await GoalsWidget({ ...access, showFinance: false })).toBeNull()
    expect(months).toHaveBeenCalledTimes(1)
  })
  it('adds the previous months without reloading the current month or exposing management links', async () => {
    months.mockResolvedValueOnce([revenue]).mockResolvedValueOnce([])
    render(await GoalsWidget({ ...access, canManage: false }))
    expect(months.mock.calls).toEqual([[1], [12, 1]])
    expect(screen.getByText('Metas del mes')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Ver histórico' })).toBeNull()
  })
})
