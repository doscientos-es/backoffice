import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  renderEmail: vi.fn(),
  sendEmail: vi.fn(),
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }))
vi.mock('@/components/email', () => ({ InvoiceEmail: vi.fn() }))
vi.mock('@/lib/email/render', () => ({ renderEmail: mocks.renderEmail }))
vi.mock('@/lib/email/resend', () => ({ sendEmail: mocks.sendEmail }))
vi.mock('@/lib/env', () => ({ publicEnv: { NEXT_PUBLIC_APP_URL: 'https://example.test' } }))

import { processDueInvoicePaymentFollowUps } from './process-payment-follow-ups'

const invoice = {
  status: 'issued',
  full_number: 'A-01',
  total: 100,
  due_date: null,
  portal_token: 'test-token',
  is_client_visible: true,
  clients: { name: 'Test', leads: null },
}
const queuedRow = {
  id: 'reminder-1',
  invoice_id: 'invoice-1',
  recipient: 'client@example.test',
  subject: 'Payment reminder',
  attempt_count: 0,
  run_at: '2025-01-02T10:00:00.000Z',
  invoices: invoice,
}

function setup(currentStatus: string, claimed: boolean) {
  const update = vi.fn()
  const filters = vi.fn()
  const insert = vi.fn().mockResolvedValue({ error: null })
  const selectCurrent = vi.fn()
  const builder = {
    select: vi.fn(() => builder),
    eq: vi.fn((column: string, value: string) => {
      filters(column, value)
      return builder
    }),
    lte: vi.fn(() => builder),
    order: vi.fn(() => builder),
    limit: vi.fn(async () => ({ data: [queuedRow], error: null })),
    update: vi.fn((record: unknown) => {
      update(record)
      return builder
    }),
    maybeSingle: vi.fn(async () => ({ data: claimed ? { id: queuedRow.id } : null, error: null })),
  }
  const current = {
    select: vi.fn(() => current),
    eq: vi.fn(() => current),
    is: vi.fn(() => current),
    maybeSingle: vi.fn(async () => {
      selectCurrent()
      return { data: { ...invoice, status: currentStatus }, error: null }
    }),
  }
  mocks.createAdminClient.mockReturnValue({
    from: (table: string) =>
      table === 'invoice_automations' ? builder : table === 'invoices' ? current : { insert },
  })
  return { update, insert, selectCurrent, filters }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.renderEmail.mockResolvedValue('<p>Reminder</p>')
  mocks.sendEmail.mockResolvedValue({ id: 'message-1', mocked: false })
})

describe('payment follow-up dispatch', () => {
  it('does not send a stale queued reminder if payment cancelled it before claiming', async () => {
    const { selectCurrent, filters } = setup('paid', false)
    expect(await processDueInvoicePaymentFollowUps()).toEqual({ sent: 0, skipped: 0, failed: 0 })
    expect(filters).toHaveBeenCalledWith('run_at', queuedRow.run_at)
    expect(selectCurrent).not.toHaveBeenCalled()
    expect(mocks.sendEmail).not.toHaveBeenCalled()
  })

  it('checks again after rendering and cancels a claim when the invoice is now paid', async () => {
    const { update, insert, selectCurrent } = setup('paid', true)
    expect(await processDueInvoicePaymentFollowUps()).toEqual({ sent: 0, skipped: 1, failed: 0 })
    expect(mocks.renderEmail).toHaveBeenCalledOnce()
    expect(selectCurrent).toHaveBeenCalledOnce()
    expect(update).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'cancelled', cancelled_at: expect.any(String) }),
    )
    expect(mocks.sendEmail).not.toHaveBeenCalled()
    expect(insert).not.toHaveBeenCalled()
  })

  it('sends an outstanding reminder with a stable provider idempotency key and records delivery', async () => {
    const { update, insert } = setup('overdue', true)
    expect(await processDueInvoicePaymentFollowUps()).toEqual({ sent: 1, skipped: 0, failed: 0 })
    expect(mocks.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: 'invoice-payment-follow-up/reminder-1' }),
    )
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ provider_message_id: 'message-1' }),
    )
    expect(update).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'sent', provider_message_id: 'message-1' }),
    )
  })
})
