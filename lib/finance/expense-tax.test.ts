import { describe, expect, it } from 'vitest'

import {
  deductibleExpenseVat,
  ExpenseTaxBreakdown,
  expenseTaxTotals,
  resolveExpenseTaxSuggestion,
} from './expense-tax'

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
  it('rounds deductible VAT from integer cents', () => {
    expect(deductibleExpenseVat(2.01, 50)).toBe(1.01)
  })
  it('rejects invalid breakdowns', () => {
    expect(ExpenseTaxBreakdown.safeParse([]).success).toBe(false)
    expect(ExpenseTaxBreakdown.safeParse([{ base: 1.001, rate: 21 }]).success).toBe(false)
    expect(ExpenseTaxBreakdown.safeParse([{ base: 1, rate: 101 }]).success).toBe(false)
  })
})

it('replaces an existing single-rate expense with extracted mixed-rate groups, without reusing its old rate', () => {
  const current = { subtotal: 100, tax_rate: 21 }
  const groups = [
    { base: 100, rate: 10 },
    { base: 25, rate: 21 },
  ]
  expect(
    resolveExpenseTaxSuggestion(current, {
      subtotal: 125,
      tax_rate: null,
      tax_breakdown: groups,
      total: 140.25,
    }),
  ).toEqual({
    subtotal: 125,
    tax_rate: 0,
    tax_breakdown: groups,
  })
  expect(() =>
    resolveExpenseTaxSuggestion(current, {
      subtotal: 125,
      tax_rate: null,
      tax_breakdown: groups,
      total: 151.25,
    }),
  ).toThrow()
  expect(resolveExpenseTaxSuggestion(current, { subtotal: 125, tax_rate: null })).toEqual({
    ...current,
    tax_breakdown: null,
  })
})

it('keeps a single tax line with exactly rounded VAT after OCR', () => {
  const resolved = resolveExpenseTaxSuggestion(
    { subtotal: 0, tax_rate: 21 },
    { subtotal: 21.5, tax_rate: 21, total: 26.02 },
  )
  expect(resolved.tax_breakdown).toEqual([{ base: 21.5, rate: 21 }])
  expect(expenseTaxTotals(resolved.tax_breakdown!)).toMatchObject({ total: 26.02, taxAmount: 4.52 })
})
