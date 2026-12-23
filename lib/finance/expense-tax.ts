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
      base: decimal.refine((value) => value <= 9_999_999_999.99),
      rate: decimal.refine((value) => value <= 100),
    }),
  )
  .min(1)
  .max(20)

export type ExpenseTaxLine = z.infer<typeof ExpenseTaxBreakdown>[number]

export function expenseTaxTotals(lines: readonly ExpenseTaxLine[], deductiblePercent = 100) {
  const baseCents = lines.reduce((sum, line) => sum + Math.round(line.base * 100), 0)
  const taxCents = lines.reduce(
    (sum, line) =>
      sum + Math.round((Math.round(line.base * 100) * Math.round(line.rate * 100)) / 10000),
    0,
  )
  const deductibleCents = Math.round((taxCents * Math.round(deductiblePercent * 100)) / 10000)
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
