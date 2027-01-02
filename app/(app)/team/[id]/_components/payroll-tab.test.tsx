import { render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

import type { createServerClient } from '@/lib/supabase/server'

import { PayrollTab } from './payroll-tab'

const { getPayroll, getPayrollExpenseChoices } = vi.hoisted(() => ({
  getPayroll: vi.fn(),
  getPayrollExpenseChoices: vi.fn(),
}))

vi.mock('@/lib/payroll/queries', () => ({ getPayroll, getPayrollExpenseChoices }))
vi.mock('./payroll-detail', () => ({
  PayrollDetail: ({ admin }: { admin: boolean }) => <p>{admin ? 'Administrar' : 'Consultar'}</p>,
}))

const memberId = '11111111-1111-4111-8111-111111111111'
const rpc = vi.fn()
const db = { rpc } as unknown as Awaited<ReturnType<typeof createServerClient>>

beforeEach(() => {
  vi.clearAllMocks()
})

it('allows viewing personal payroll without administrative access', async () => {
  render(await PayrollTab({ db, memberId, ownProfile: true, adminRole: false }))

  expect(getPayroll).toHaveBeenCalledWith(db, memberId)
  expect(rpc).not.toHaveBeenCalled()
  expect(getPayrollExpenseChoices).not.toHaveBeenCalled()
  expect(screen.getByText('Consultar')).toBeTruthy()
})

it('does not load someone else’s payroll for an administrator without step-up', async () => {
  rpc.mockResolvedValue({ data: false })
  render(await PayrollTab({ db, memberId, ownProfile: false, adminRole: true }))

  expect(rpc).toHaveBeenCalledWith('can_use_mcp_full_catalog')
  expect(getPayroll).not.toHaveBeenCalled()
  expect(getPayrollExpenseChoices).not.toHaveBeenCalled()
  expect(screen.getByRole('link', { name: 'Ir a seguridad' })).toBeTruthy()
})

it('loads the selected payroll and expense choices for a verified administrator', async () => {
  rpc.mockResolvedValue({ data: true })
  render(await PayrollTab({ db, memberId, ownProfile: false, adminRole: true }))

  expect(getPayroll).toHaveBeenCalledWith(db, memberId)
  expect(getPayrollExpenseChoices).toHaveBeenCalledWith(db)
  expect(screen.getByText('Administrar')).toBeTruthy()
})
