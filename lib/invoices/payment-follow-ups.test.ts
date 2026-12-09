import { describe, expect, it, vi } from 'vitest'

import { scheduleInvoicePaymentFollowUp } from './payment-follow-ups'

const INVOICE_ID = '11111111-1111-1111-1111-111111111111'

function makeBuilder(result: unknown) {
  const builder: Record<string, unknown> = {
    select: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    is: vi.fn(() => builder),
    order: vi.fn(() => builder),
    limit: vi.fn(() => builder),
    maybeSingle: vi.fn(async () => result),
  }
  return builder
}

describe('scheduleInvoicePaymentFollowUp', () => {
  it('anchors the reminder to the actual client delivery, not the draft dates', async () => {
    const invoiceBuilder = makeBuilder({
      data: {
        id: INVOICE_ID,
        status: 'issued',
        full_number: 'A-000001',
        total: 121,
        clients: { email: 'client@example.test' },
      },
      error: null,
    })
    const automationBuilder = makeBuilder({
      data: {
        id: 'automation-1',
        invoice_id: INVOICE_ID,
        kind: 'payment_follow_up',
        status: 'pending',
        run_at: '2030-01-14T15:00:00.000Z',
      },
      error: null,
    })
    const rpc = vi.fn(async () => ({ data: true, error: null }))
    const supabase = {
      rpc,
      from: (table: string) => (table === 'invoices' ? invoiceBuilder : automationBuilder),
    }

    await scheduleInvoicePaymentFollowUp(
      supabase as never,
      INVOICE_ID,
      'member-1',
      '2030-01-10T15:00:00.000Z',
    )

    expect(rpc).toHaveBeenCalledWith(
      'program_invoice_payment_follow_up',
      expect.objectContaining({ p_run_at: '2030-01-14T15:00:00.000Z' }),
    )
  })

  it('uses the latest recorded delivery when a payment is reverted', async () => {
    const invoiceBuilder = makeBuilder({
      data: {
        id: INVOICE_ID,
        status: 'issued',
        full_number: 'A-000001',
        total: 121,
        clients: { email: 'client@example.test' },
      },
      error: null,
    })
    const deliveryBuilder = makeBuilder({
      data: { created_at: '2030-02-01T09:00:00.000Z' },
      error: null,
    })
    const automationBuilder = makeBuilder({
      data: { id: 'automation-1', invoice_id: INVOICE_ID, status: 'pending' },
      error: null,
    })
    const rpc = vi.fn(async () => ({ data: true, error: null }))
    const supabase = {
      rpc,
      from: (table: string) =>
        table === 'invoices'
          ? invoiceBuilder
          : table === 'invoice_deliveries'
            ? deliveryBuilder
            : automationBuilder,
    }

    await scheduleInvoicePaymentFollowUp(supabase as never, INVOICE_ID, 'member-1')

    expect(rpc).toHaveBeenCalledWith(
      'program_invoice_payment_follow_up',
      expect.objectContaining({ p_run_at: '2030-02-05T09:00:00.000Z' }),
    )
  })
})
