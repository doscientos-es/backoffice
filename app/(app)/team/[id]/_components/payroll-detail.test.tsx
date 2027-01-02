import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import { PayrollDetail } from './payroll-detail'

vi.mock('../payroll-actions', () => ({
  accountPayroll: vi.fn(),
  publishPayroll: vi.fn(),
  saveOwnPayrollIban: vi.fn(),
  savePayrollIban: vi.fn(),
  savePayrollTerms: vi.fn(),
}))

const payroll = {
  iban: undefined,
  terms: [
    {
      effective_month: '2025-01-01',
      gross_monthly: 1400,
      net_monthly: 1200,
      employer_cost_monthly: null,
    },
  ],
  documents: [
    {
      id: 'published-document',
      period: '2025-01-01',
      gross: 1400,
      net: 1190,
      employer_cost: null,
      expense_id: null,
      published_at: '2025-01-31T12:00:00Z',
    },
  ],
}

it('keeps projected amounts out of publication and shows the published amounts in the history', () => {
  render(<PayrollDetail payroll={payroll} member="member" admin />)

  expect(screen.getByText('Neto mensual previsto')).toBeTruthy()
  expect(screen.getByText(/1190,00\s€ neto/)).toBeTruthy()
  expect(screen.getByLabelText('Neto previsto (€)')).toHaveProperty('value', '1200')
  expect(screen.getByLabelText('Bruto real (€)')).toHaveProperty('value', '')
  expect(screen.getByLabelText('Neto real (€)')).toHaveProperty('value', '')
  expect(screen.getByText('Publicar nómina').closest('details')).not.toHaveProperty('open', true)
})

it('lets the member download their document without exposing administration forms', () => {
  render(<PayrollDetail payroll={payroll} member="member" admin={false} />)

  expect(
    screen.getByRole('link', { name: 'Descargar PDF de enero de 2025' }).getAttribute('href'),
  ).toBe('/api/payroll/published-document/pdf')
  expect(screen.queryByText('Publicar nómina')).toBeNull()
  expect(screen.queryByText('Contabilizar nómina')).toBeNull()
  expect(screen.queryByText('Cambiar previsión')).toBeNull()
  expect(screen.getByLabelText('IBAN')).toBeTruthy()
})
