import { describe, expect, it, vi } from 'vitest'

import { matchingRows, readList } from '@/lib/supabase/read-list'

import { formatAmount, groupAmounts, sumMoney } from './list-totals'

describe('totales de listados', () => {
  it('suma importes positivos, abonos y ceros por divisa sin mezclar ausencias', () => {
    const rows = [
      { currency: 'EUR', value: '10.05' },
      { currency: 'USD', value: 3 },
      { currency: 'EUR', value: -10.04 },
      { currency: 'EUR', value: null },
    ]
    expect(
      groupAmounts(
        rows,
        (r) => r.currency,
        (r) => r.value,
      ),
    ).toEqual([
      { key: 'EUR', total: 0.01 },
      { key: 'USD', total: 3 },
    ])
    expect(sumMoney([null], (value) => value)).toBeNull()
    expect(sumMoney([0], (value) => value)).toBe(0)
    expect(formatAmount(null)).toBe('—')
    expect(formatAmount(10, 'USD')).not.toContain('€')
  })

  it('reutiliza una página completa y recorre todas las coincidencias si hay un límite', async () => {
    const page = { data: [1, 2], count: 2, error: null }
    const load = vi.fn(async (from: number) => ({
      data: [1, 2, 3, 4, 5].slice(from, from + 2),
      count: 5,
      error: null,
    }))
    expect(await matchingRows(page, load)).toEqual([1, 2])
    expect(load).not.toHaveBeenCalled()
    expect(await matchingRows({ ...page, count: 5 }, load)).toEqual([1, 2, 3, 4, 5])
    expect(load.mock.calls.map(([from]) => from)).toEqual([0, 2, 4])
  })

  it('no muestra un parcial ni un cero si hay un error o cambia el conjunto', async () => {
    const partial = { data: [1], count: 2, error: null }
    for (const result of [
      { data: [], count: 2, error: null },
      { data: [2], count: 4, error: null },
      { data: null, count: null, error: { message: 'Error' } },
    ]) {
      const rows = await readList(async (from) => (from ? result : partial))
      expect(rows.data).toBeNull()
      expect(rows.error).toBeTruthy()
    }
  })
})
