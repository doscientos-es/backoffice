import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const memberId = '374238cf-e52a-4219-a6f2-4c7deaee5204'
const mocks = vi.hoisted(() => ({ from: vi.fn(), requireUser: vi.fn() }))

vi.mock('@/lib/auth', () => ({ requireUser: mocks.requireUser }))
vi.mock('@/lib/supabase/server', () => ({
  createServerClient: vi.fn(async () => ({ from: mocks.from })),
}))
vi.mock('./_components/payroll-tab', () => ({ PayrollTab: () => <div>Panel de nóminas</div> }))

import TeamMemberDetailPage from './page'

function openTab(tab: string) {
  return TeamMemberDetailPage({
    params: Promise.resolve({ id: memberId }),
    searchParams: Promise.resolve({ tab }),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireUser.mockResolvedValue({ id: 'manager', role: 'admin' })
  mocks.from.mockImplementation((table: string) => {
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: [], count: 0 }),
      range: vi.fn().mockResolvedValue({ data: [], error: null }),
      then: (resolve: (result: { data: unknown[]; count: number }) => unknown) =>
        resolve({ data: [], count: 0 }),
      maybeSingle: vi.fn().mockResolvedValue({
        data:
          table === 'team_members'
            ? {
                id: memberId,
                name: 'María García',
                email: 'maria@example.test',
                role: 'member',
                created_at: '2026-07-14',
                deleted_at: null,
              }
            : null,
      }),
    }
    return query
  })
})

afterEach(cleanup)

describe('member detail tabs', () => {
  it('deep-links to the commercial section and only loads its data', async () => {
    render(await openTab('comercial'))
    const nav = within(screen.getByRole('navigation', { name: 'Secciones de la ficha' }))

    expect(nav.getByRole('link', { name: 'Comercial' }).getAttribute('aria-current')).toBe('page')
    expect(nav.getByRole('link', { name: 'Actividad y horas' }).getAttribute('href')).toBe(
      `/team/${memberId}?tab=actividad`,
    )
    expect(screen.getByText('Actividad comercial')).toBeTruthy()
    expect(screen.queryByText('Últimas horas registradas')).toBeNull()
    expect(mocks.from.mock.calls.map(([table]) => table)).toEqual([
      'team_members',
      'leads',
      'leads',
      'crm_activity_time',
    ])
  })

  it('keeps the existing payroll URL and rejects direct access by colleagues', async () => {
    render(await openTab('nominas'))
    expect(screen.getByText('Panel de nóminas')).toBeTruthy()
    mocks.requireUser.mockResolvedValue({ id: 'colleague', role: 'member' })
    await expect(openTab('nominas')).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404')
  })
})
