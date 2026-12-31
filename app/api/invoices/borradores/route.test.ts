import { beforeEach, describe, expect, it, vi } from 'vitest'

const { requireRole, range, eq, is } = vi.hoisted(() => ({
  requireRole: vi.fn(),
  range: vi.fn(),
  eq: vi.fn(),
  is: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ requireRole }))
vi.mock('@/lib/supabase/server', () => ({
  createServerClient: async () => ({
    from: () => ({ select: () => ({ eq }) }),
  }),
}))

import { GET } from './route'

describe('internal draft CSV', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    requireRole.mockResolvedValue({})
    eq.mockReturnValue({ is })
    is.mockReturnValue({ order: () => ({ range }) })
  })

  it('exports only drafts, with confirmed cash and distinct line items without duplicate totals', async () => {
    range.mockResolvedValue({
      data: [
        {
          id: 'draft-id',
          created_at: '2026-12-31T12:00:00Z',
          operation_date: '2026-12-31',
          due_date: null,
          subtotal: 100,
          tax_amount: 21,
          total: 121,
          currency: 'EUR',
          clients: { name: '=Formula', nif: 'B00000000' },
          invoice_items: [
            { position: 2, description: 'B', quantity: 1, unit_price: 40, vat_rate: 21 },
            { position: 1, description: 'A', quantity: 1, unit_price: 60, vat_rate: 21 },
          ],
          invoice_payments: [
            { amount: 10, status: 'confirmed' },
            { amount: 111, status: 'pending' },
          ],
        },
      ],
    })
    const response = await GET()
    expect(response.status).toBe(200)
    expect(eq).toHaveBeenCalledWith('status', 'draft')
    expect(is).toHaveBeenCalledWith('deleted_at', null)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    const body = await response.text()
    expect(body).toContain('BORRADOR — NO FISCAL')
    expect(body).toContain("'=Formula")
    expect(body).toContain('"100","21","121","10","EUR"')
    expect(body.match(/"121"/g)).toHaveLength(1)
    expect(body.indexOf('"A"')).toBeLessThan(body.indexOf('"B"'))
  })

  it('denies a non-admin before querying data', async () => {
    requireRole.mockRejectedValue(new Error('forbidden'))
    expect((await GET()).status).toBe(403)
    expect(eq).not.toHaveBeenCalled()
  })
})
