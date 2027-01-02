import { render, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { InvoiceActions } from './invoice-actions'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/components/ui/form-feedback', () => ({
  FormFeedback: () => null,
  useFormFeedback: () => ({
    state: { status: 'idle' },
    setPending: vi.fn(),
    setSuccess: vi.fn(),
    setError: vi.fn(),
  }),
}))
vi.mock('@/components/ui/icon-button', () => ({
  IconButton: ({ label }: { label: string }) => <button aria-label={label} type="button" />,
}))
vi.mock('./invoice-issuance-action', () => ({
  InvoiceIssuanceAction: () => <button type="button">Emitir</button>,
}))
vi.mock('./invoice-payment-actions', () => ({
  InvoicePaymentActions: ({
    canRecordPayment,
    primary,
  }: {
    canRecordPayment: boolean
    primary: boolean
  }) =>
    canRecordPayment ? (
      <button data-primary={primary} type="button">
        Registrar cobro
      </button>
    ) : null,
}))
vi.mock('./regularize-aeat-button', () => ({
  RegularizeAeatButton: () => <button type="button">Regularizar rechazo AEAT</button>,
}))
vi.mock('./send-aeat-button', () => ({
  SendAeatButton: ({ label }: { label: string }) => <button type="button">{label}</button>,
}))
vi.mock('./send-invoice-button', () => ({
  SendInvoiceButton: ({
    lastSentAt,
    primary,
  }: {
    lastSentAt?: string | null
    primary: boolean
  }) => (
    <button data-primary={primary} type="button">
      {lastSentAt ? 'Reenviar al cliente' : 'Enviar al cliente'}
    </button>
  ),
}))
vi.mock('./invoice-more-actions', () => ({
  InvoiceMoreActions: () => <button aria-label="Más acciones" type="button" />,
}))
vi.mock('./use-invoice-status-verification', () => ({
  useInvoiceStatusVerification: () => ({ challenge: null, verifyStatusChange: vi.fn() }),
}))

describe('InvoiceActions', () => {
  it('shows a labeled shortcut to edit a draft in its header actions', () => {
    const { getByRole } = render(
      <InvoiceActions
        invoice={{
          id: 'invoice-1',
          status: 'draft',
          verifactu_status: 'pending',
          verifactu_error: null,
          total: 100,
          amountPaid: 0,
        }}
      />,
    )

    const edit = getByRole('link', { name: 'Editar factura' })
    expect(edit.textContent?.trim()).toBe('Editar factura')
    expect(edit.getAttribute('href')).toBe('/invoices/invoice-1/edit')
  })

  it('highlights delivery after issuance and leaves the payment available as a secondary action', () => {
    const { getByRole, queryByRole } = render(
      <InvoiceActions
        invoice={{
          id: 'invoice-1',
          status: 'issued',
          verifactu_status: 'error',
          verifactu_error: 'Error técnico',
          total: 100,
          amountPaid: 0,
        }}
      />,
    )

    const steps = within(getByRole('list', { name: 'Pasos de la factura' })).getAllByRole(
      'listitem',
    )
    expect(steps[2]?.getAttribute('aria-current')).toBe('step')
    expect(getByRole('button', { name: 'Enviar al cliente' }).getAttribute('data-primary')).toBe(
      'true',
    )
    expect(getByRole('button', { name: 'Registrar cobro' }).getAttribute('data-primary')).toBe(
      'false',
    )
    expect(queryByRole('button', { name: 'Reintentar envío' })).toBeNull()
  })

  it('promotes collection when there is a registered delivery', () => {
    const { getByRole } = render(
      <InvoiceActions
        invoice={{
          id: 'invoice-1',
          status: 'issued',
          verifactu_status: 'excluded',
          verifactu_error: null,
          total: 100,
          amountPaid: 30,
        }}
        lastSentAt="2027-01-02T12:00:00Z"
      />,
    )
    expect(getByRole('button', { name: 'Registrar cobro' }).getAttribute('data-primary')).toBe(
      'true',
    )
    expect(getByRole('button', { name: 'Reenviar al cliente' }).getAttribute('data-primary')).toBe(
      'false',
    )
  })

  it('does not offer an AEAT send for a queued rejection recovery', () => {
    const { queryByRole } = render(
      <InvoiceActions
        invoice={{
          id: 'invoice-1',
          status: 'paid',
          verifactu_status: 'submitted',
          verifactu_error: null,
          is_regularization_pending: true,
          total: 100,
          amountPaid: 100,
        }}
      />,
    )

    expect(queryByRole('button', { name: 'Enviar regularización a AEAT' })).toBeNull()
    expect(queryByRole('button', { name: 'Regularizar rechazo AEAT' })).toBeNull()
  })

  it('does not offer regularization or resend after an AEAT rejection', () => {
    const { queryByRole } = render(
      <InvoiceActions
        invoice={{
          id: 'invoice-1',
          status: 'paid',
          verifactu_status: 'rejected',
          verifactu_error: 'AEAT rechazó el registro',
          total: 100,
          amountPaid: 100,
        }}
      />,
    )

    expect(queryByRole('button', { name: 'Regularizar rechazo AEAT' })).toBeNull()
    expect(queryByRole('button', { name: 'Enviar a AEAT' })).toBeNull()
  })
})
