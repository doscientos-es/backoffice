import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createServerClient: async () => ({ from: mocks.from }) }))
vi.mock('@/lib/logger', () => ({ scopedLogger: () => ({ error: vi.fn() }) }))

import { invoiceConcepts, listInvoiceClientOptions, listInvoices } from './queries'

const invoiceQueries: Array<{
  select: string
  filters: Map<string, unknown>
}> = []

beforeEach(() => {
  vi.clearAllMocks()
  invoiceQueries.length = 0
  mocks.from.mockImplementation((table: string) => {
    const state = { select: '', filters: new Map<string, unknown>() }
    if (table === 'invoices') invoiceQueries.push(state)
    const query: Record<string, ReturnType<typeof vi.fn>> = {}
    query.select = vi.fn((select: string) => {
      state.select = select
      return query
    })
    for (const method of ['eq', 'is', 'gte', 'in']) {
      query[method] = vi.fn((key: string, value: unknown) => {
        state.filters.set(key, value)
        return query
      })
    }
    for (const method of ['or', 'order', 'range', 'limit']) query[method] = vi.fn(() => query)
    // oxlint-disable-next-line unicorn/no-thenable -- Supabase queries are awaitable.
    query.then = vi.fn((resolve, reject) => {
      const status = state.filters.get('status')
      const data = state.select === 'total' ? [{ total: status === 'issued' ? 100 : 50 }] : []
      return Promise.resolve({ data, count: 1, error: null }).then(resolve, reject)
    })
    return query
  })
})

describe('invoiceConcepts', () => {
  it('returns non-empty concepts in invoice line order', () => {
    expect(
      invoiceConcepts([
        { description: 'Mantenimiento', position: 2 },
        { description: '  Diseño web  ', position: 0 },
        { description: '', position: 1 },
      ]),
    ).toEqual(['Diseño web', 'Mantenimiento'])
  })
})

describe('listInvoices loading', () => {
  it('filters historical and current billing documents by their lead, without changing global totals', async () => {
    const result = await listInvoices({ leadId: 'lead-1' })
    const list = invoiceQueries.find((query) => query.select.includes('full_number'))
    expect(list?.filters.get('lead_id')).toBe('lead-1')
    expect(list?.filters.has('client_id')).toBe(false)
    expect(mocks.from).not.toHaveBeenCalledWith('clients')
    expect(invoiceQueries.filter((query) => query.filters.has('lead_id'))).toHaveLength(1)
    expect(result.stats).toEqual({
      pendingTotal: 100,
      pendingCount: 1,
      overdueTotal: 50,
      overdueCount: 1,
      paidMonthTotal: 50,
      verifactuKoCount: 1,
    })
  })

  it('combines the exact client ID with other filters without changing the global totals', async () => {
    await listInvoices({ clientId: 'client-1', status: 'issued', q: 'DOC' })
    const list = invoiceQueries.find((query) => query.select.includes('full_number'))
    expect(list?.filters.get('client_id')).toBe('client-1')
    expect(list?.filters.get('status')).toBe('issued')
    expect(invoiceQueries.filter((query) => query.filters.has('client_id'))).toHaveLength(1)
  })

  it('does not look up a client when no lead is selected', async () => {
    await listInvoices({ status: 'issued', verifactu: 'accepted' })
    expect(mocks.from).not.toHaveBeenCalledWith('clients')
    const list = invoiceQueries.find((query) => query.select.includes('full_number'))
    expect(list?.filters.get('status')).toBe('issued')
    expect(list?.filters.get('verifactu_status')).toBe('accepted')
  })

  it('can isolate Ábaco invoices without filtering by client', async () => {
    await listInvoices({ billingSource: 'abaco_subscription', status: 'paid' })
    const list = invoiceQueries.find((query) => query.select.includes('full_number'))
    expect(list?.filters.get('billing_source')).toBe('abaco_subscription')
    expect(list?.filters.get('status')).toBe('paid')
    expect(mocks.from).not.toHaveBeenCalledWith('clients')
  })
})

describe('listInvoiceClientOptions', () => {
  it('paginates the active client directory independently of invoices', async () => {
    const first = Array.from({ length: 500 }, (_, i) => ({
      id: `client-${i}`,
      name: `Cliente ${i}`,
    }))
    const range = vi
      .fn()
      .mockResolvedValueOnce({ data: first, error: null })
      .mockResolvedValueOnce({
        data: [{ id: 'only-in-directory', name: 'Sin facturas' }],
        error: null,
      })
    const query = { select: vi.fn(), is: vi.fn(), order: vi.fn(), range }
    query.select.mockReturnValue(query)
    query.is.mockReturnValue(query)
    query.order.mockReturnValue(query)
    mocks.from.mockReturnValue(query)

    const result = await listInvoiceClientOptions()

    expect(mocks.from.mock.calls).toEqual([['clients'], ['clients']])
    expect(query.select).toHaveBeenCalledWith('id, name')
    expect(query.is).toHaveBeenCalledWith('deleted_at', null)
    expect(query.order.mock.calls).toEqual([['name'], ['id'], ['name'], ['id']])
    expect(range.mock.calls).toEqual([
      [0, 499],
      [500, 999],
    ])
    expect(result.unavailable).toBe(false)
    expect(result.options).toHaveLength(501)
    expect(result.options.at(-1)).toEqual({ value: 'only-in-directory', label: 'Sin facturas' })
  })
})
