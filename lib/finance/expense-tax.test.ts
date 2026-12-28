import { describe, expect, it } from 'vitest'

import {
  deductibleExpenseVat,
  ExpenseTaxBreakdown,
  expenseTaxTotals,
  reconcileExpenseTaxTotal,
  preserveDeclaredExpenseTax,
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

it('preserves documented one-cent rounding without changing the base or tax rate', () => {
  const ordinary = [{ base: 8.26, rate: 21 }]
  expect(expenseTaxTotals(ordinary).total).toBe(9.99)
  const reconciled = reconcileExpenseTaxTotal(ordinary, 10)
  expect(reconciled).toEqual([{ base: 8.26, rate: 21, tax_amount: 1.74 }])
  expect(expenseTaxTotals(reconciled!, 0)).toEqual({
    subtotal: 8.26,
    taxAmount: 1.74,
    total: 10,
    deductibleTax: 0,
    cost: 10,
  })
  expect(expenseTaxTotals(reconciled!, 50).deductibleTax).toBe(0.87)
  expect(reconcileExpenseTaxTotal(ordinary, 9.98)).toEqual([
    { base: 8.26, rate: 21, tax_amount: 1.72 },
  ])
  expect(
    resolveExpenseTaxSuggestion(
      { subtotal: 0, tax_rate: 21 },
      {
        subtotal: 8.26,
        tax_rate: 21,
        total: 10,
      },
    ).tax_breakdown,
  ).toEqual(reconciled)
})

it('rejects larger differences, malformed amounts, and ambiguous mixed VAT', () => {
  expect(reconcileExpenseTaxTotal([{ base: 8.26, rate: 21 }], 10.01)).toBeNull()
  expect(reconcileExpenseTaxTotal([{ base: 8.26, rate: 0 }], 8.27)).toBeNull()
  expect(
    reconcileExpenseTaxTotal(
      [
        { base: 8.26, rate: 21 },
        { base: 1, rate: 10 },
      ],
      11.1,
    ),
  ).toBeNull()
  expect(reconcileExpenseTaxTotal([{ base: 8.26, rate: 21, tax_amount: 1.74 }], 9.99)).toBeNull()
  for (const tax_amount of [1.71, 1.75, -1, 1.734]) {
    expect(ExpenseTaxBreakdown.safeParse([{ base: 8.26, rate: 21, tax_amount }]).success).toBe(
      false,
    )
  }
  expect(ExpenseTaxBreakdown.safeParse([{ base: 8.26, rate: 0, tax_amount: 0 }]).success).toBe(true)
  expect(ExpenseTaxBreakdown.safeParse([{ base: 8.26, rate: 0, tax_amount: 0.01 }]).success).toBe(
    false,
  )
  const mixed = [
    { base: 8.26, rate: 21, tax_amount: 1.74 },
    { base: 1, rate: 10 },
  ]
  expect(reconcileExpenseTaxTotal(mixed, 11.1)).toEqual(mixed)
})

it('preserves declared amounts per unchanged group even after other changes', () => {
  const rounded = { base: 8.26, rate: 21, description: 'Móvil', tax_amount: 1.74 }
  expect(
    preserveDeclaredExpenseTax([rounded], [{ base: 8.26, rate: 21, description: 'Telefonía' }]),
  ).toEqual([{ ...rounded, description: 'Telefonía' }])
  expect(
    preserveDeclaredExpenseTax(
      [rounded, { base: 5, rate: 10 }],
      [
        { base: 6, rate: 10 },
        { base: 8.26, rate: 21, description: 'Móvil' },
      ],
    ),
  ).toEqual([{ base: 6, rate: 10 }, rounded])
  expect(
    preserveDeclaredExpenseTax(
      [rounded],
      [
        { base: 8.26, rate: 21, description: 'Móvil' },
        { base: 8.26, rate: 21, description: 'Duplicada' },
      ],
    ),
  ).toBeNull()
  expect(
    preserveDeclaredExpenseTax(
      [rounded, { ...rounded, description: 'Otro', tax_amount: 1.73 }],
      [
        { base: 8.26, rate: 21 },
        { base: 8.26, rate: 21 },
      ],
    ),
  ).toBeNull()
})
