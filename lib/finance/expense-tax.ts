import { z } from 'zod'

const decimal = z
  .number()
  .finite()
  .min(0)
  .refine(
    (value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.0001,
    'Usa hasta dos decimales',
  )

export const ExpenseTaxBreakdown = z
  .array(
    z.object({
      description: z.string().trim().max(400).optional(),
      base: decimal.refine((value) => value <= 9_999_999_999.99),
      rate: decimal.refine((value) => value <= 100),
    }),
  )
  .min(1)
  .max(20)

export type ExpenseTaxLine = z.infer<typeof ExpenseTaxBreakdown>[number]

export function deductibleExpenseVat(taxAmount: number, deductiblePercent = 100) {
  return (
    Math.round((Math.round(taxAmount * 100) * Math.round(deductiblePercent * 100)) / 10000) / 100
  )
}

export function expenseTaxTotals(lines: readonly ExpenseTaxLine[], deductiblePercent = 100) {
  const baseCents = lines.reduce((sum, line) => sum + Math.round(line.base * 100), 0)
  const taxCents = lines.reduce(
    (sum, line) =>
      sum + Math.round((Math.round(line.base * 100) * Math.round(line.rate * 100)) / 10000),
    0,
  )
  const deductibleCents = Math.round(deductibleExpenseVat(taxCents / 100, deductiblePercent) * 100)
  return {
    subtotal: baseCents / 100,
    taxAmount: taxCents / 100,
    total: (baseCents + taxCents) / 100,
    deductibleTax: deductibleCents / 100,
    cost: (baseCents + taxCents - deductibleCents) / 100,
  }
}

export function parseExpenseTaxBreakdown(value: unknown): ExpenseTaxLine[] | null {
  const parsed = ExpenseTaxBreakdown.safeParse(value)
  return parsed.success ? parsed.data : null
}

/** An extraction only replaces monetary fields when the complete tax group is known. */
export function resolveExpenseTaxSuggestion(
  current: { subtotal: number; tax_rate: number; tax_breakdown?: ExpenseTaxLine[] | null },
  suggestion: {
    subtotal: number | null
    tax_rate: number | null
    tax_breakdown?: ExpenseTaxLine[] | null
    total?: number | null
  },
) {
  const extracted = suggestion.tax_breakdown?.length
    ? suggestion.tax_breakdown
    : suggestion.subtotal !== null && suggestion.tax_rate !== null
      ? [{ base: suggestion.subtotal, rate: suggestion.tax_rate }]
      : null
  if (!extracted)
    return {
      subtotal: current.subtotal,
      tax_rate: current.tax_rate,
      tax_breakdown: current.tax_breakdown ?? null,
    }
  const lines = ExpenseTaxBreakdown.parse(extracted)
  const totals = expenseTaxTotals(lines)
  if (suggestion.total != null && totals.total !== suggestion.total) {
    throw new Error(
      'El desglose detectado no coincide con el total. Revisa los importes desde Editar gasto.',
    )
  }
  return {
    subtotal: totals.subtotal,
    tax_rate: lines.length === 1 ? lines[0]!.rate : 0,
    tax_breakdown: lines,
  }
}
