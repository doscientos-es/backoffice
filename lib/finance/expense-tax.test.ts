import { describe, expect, it } from 'vitest'

import { ExpenseTaxBreakdown, expenseTaxTotals } from './expense-tax'

describe('expense VAT breakdown', () => {
  it('records a mixed VAT invoice as one expense even when nothing is deductible', () => {
    const lines = [
      { base: 100, rate: 10 },
      { base: 25, rate: 21 },
    ]
    expect(expenseTaxTotals(lines, 0)).toEqual({
      subtotal: 125,
      taxAmount: 15.25,
      total: 140.25,
      deductibleTax: 0,
      cost: 140.25,
    })
    expect(expenseTaxTotals(lines, 100).cost).toBe(125)
    expect(expenseTaxTotals(lines, 50).deductibleTax).toBe(7.63)
  })
  it('rejects invalid breakdowns', () => {
    expect(ExpenseTaxBreakdown.safeParse([]).success).toBe(false)
    expect(ExpenseTaxBreakdown.safeParse([{ base: 1.001, rate: 21 }]).success).toBe(false)
    expect(ExpenseTaxBreakdown.safeParse([{ base: 1, rate: 101 }]).success).toBe(false)
  })
})
