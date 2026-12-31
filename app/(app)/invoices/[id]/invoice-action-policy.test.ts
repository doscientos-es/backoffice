import { describe, expect, it } from 'vitest'

import { aeatDeliveryLabel, getInvoiceActionPolicy } from './invoice-action-policy'

const invoice = {
  id: 'invoice-1',
  status: 'draft',
  verifactu_status: 'pending',
  verifactu_error: null,
  total: 100,
  amountPaid: 0,
}

describe('getInvoiceActionPolicy', () => {
  it('only exposes draft-safe actions before issuance', () => {
    expect(getInvoiceActionPolicy(invoice)).toMatchObject({
      canEdit: true,
      canIssue: false,
      canRecordPayment: true,
      canRectify: false,
    })
  })

  it('protects AEAT-accepted invoices from deletion without enabling fiscal rectification', () => {
    expect(
      getInvoiceActionPolicy({ ...invoice, status: 'paid', verifactu_status: 'accepted' }),
    ).toMatchObject({ canDelete: false, canRectify: false, canRevertPayment: false })
  })

  it('keeps a definitive AEAT rejection out of the normal retry flow', () => {
    expect(aeatDeliveryLabel('pending')).toBe('Enviar a AEAT')
    expect(aeatDeliveryLabel('error')).toBe('Reintentar envío')
    expect(aeatDeliveryLabel('rejected')).toBe('Regularizar AEAT')
    expect(
      getInvoiceActionPolicy({ ...invoice, status: 'paid', verifactu_status: 'rejected' }),
    ).toMatchObject({
      hasFiscalProblem: true,
      shouldSendToAeat: false,
      shouldRegularizeAeat: false,
    })
  })

  it('reports terminal delivery errors without offering a fiscal operation', () => {
    expect(
      getInvoiceActionPolicy({
        ...invoice,
        status: 'issued',
        verifactu_status: 'error',
        fiscal_delivery_state: 'terminal_error',
      }),
    ).toMatchObject({ shouldSendToAeat: false, shouldRegularizeAeat: false })
  })
})
