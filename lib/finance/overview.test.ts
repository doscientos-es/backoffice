// @vitest-environment node

import { createClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { getCommandCenterMetrics } from './command-center'
import { getExpensesPage, getFinanceKpis, parseExpenseListSearchParams } from './queries'

const requests: URL[] = []
const expenses = Array.from({ length: 27 }, (_, i) => ({
  id: String(i),
  expense_date: '2026-03-04',
  category: 'service',
  status: 'paid',
  vendor: 'Luz',
  currency: i === 26 ? 'USD' : 'EUR',
  subtotal: i === 26 ? null : 0.1,
  tax_amount: i === 26 ? null : 0.02,
  total: i === 26 ? 8 : 0.12,
  project_id: i < 2 ? 'project-1' : null,
}))

// Use the real PostgREST builder with an isolated, read-only transport.
const db = createClient('https://local.example.test', 'local-test-key', {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: {
    fetch: async (input) => {
      const url = new URL(String(input))
      requests.push(url)
      const params = url.searchParams
      const table = url.pathname.split('/').at(-1)
      const rows =
        table === 'expenses'
          ? expenses
          : table === 'invoices' && params.has('issue_date')
            ? [{ total: 121, subtotal: 100 }]
            : []
      const offset = Number(params.get('offset') || 0)
      const limit = Math.min(25, Number(params.get('limit') || 1000))
      const page = rows.slice(offset, offset + limit)
      return new Response(JSON.stringify(page), {
        status: 200,
        headers: {
          'content-type': 'application/json',
          'content-range':
            (page.length ? `${offset}-${offset + page.length - 1}` : '*') + '/' + rows.length,
        },
      })
    },
  },
})
vi.mock('@/lib/supabase/server', () => ({ createServerClient: () => db }))
vi.mock('@/lib/logger', () => ({ scopedLogger: () => ({ error: vi.fn() }) }))

beforeEach(() => {
  requests.length = 0
})

describe('gastos y rentabilidad', () => {
  it('mantiene todos los filtros al sumar varias páginas y conserva las divisas por separado', async () => {
    const result = await getExpensesPage(
      parseExpenseListSearchParams({
        q: 'Luz',
        category: 'service',
        status: 'paid',
        year: '2026',
        page: '2',
        sort: 'total',
        dir: 'desc',
      }),
    )
    expect(result.expenses).toHaveLength(2)
    expect(result.totals).toEqual([
      { currency: 'EUR', subtotal: 2.6, tax: 0.52, total: 3.12 },
      { currency: 'USD', subtotal: null, tax: null, total: 8 },
    ])
    const amounts = requests.filter(
      (r) => r.searchParams.get('select') === 'currency,subtotal,tax_amount,total',
    )
    expect(amounts).toHaveLength(2)
    for (const url of amounts) {
      expect(url.searchParams.get('vendor')).toEqual('ilike.%Luz%')
      expect(url.searchParams.get('status')).toEqual('eq.paid')
      expect(url.searchParams.get('category')).toEqual('eq.service')
      expect(url.searchParams.getAll('expense_date')).toEqual(['gte.2026-01-01', 'lte.2026-12-31'])
      expect(url.searchParams.get('deleted_at')).toEqual('is.null')
    }
    expect(requests.some((r) => r.searchParams.get('select')?.includes('notes'))).toBe(false)
    expect(requests.filter((r) => r.pathname.endsWith('/projects'))).toHaveLength(0)
  })

  it('separa importes con impuestos, bases y otras monedas incluso con un límite del servidor', async () => {
    const summary = await getFinanceKpis('2026-03-01', '2026-03-31')
    expect(summary).toMatchObject({
      revenueMonth: 121,
      expenseMonth: 3.12,
      netMonth: 117.88,
      otherExpenses: [{ key: 'USD', total: 8 }],
    })
    expect(await getCommandCenterMetrics('2026-03-01', '2026-03-31')).toMatchObject({
      revenue: 100,
      directCosts: 0.2,
      fixedCosts: 2.4,
      invoiceCount: 1,
    })
  })
})
