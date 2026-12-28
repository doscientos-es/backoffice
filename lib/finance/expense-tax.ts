import { z } from 'zod'

const decimal = z
  .number()
  .finite()
  .min(0)
  .refine(
    (value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.0001,
    'Usa hasta dos decimales',
  )

function calculatedTaxCents(base: number, rate: number) {
  return Math.round((Math.round(base * 100) * Math.round(rate * 100)) / 10000)
}

/** A supplier may round its VAT from unrounded unit prices. Keep the printed
 * tax amount, but allow at most one cent per taxable group and never change
 * the base or tax rate to force a match. */
export const ExpenseTaxBreakdown = z
  .array(
    z
      .object({
        description: z.string().trim().max(400).optional(),
        base: decimal.refine((value) => value <= 9_999_999_999.99),
        rate: decimal.refine((value) => value <= 100),
        tax_amount: decimal.refine((value) => value <= 9_999_999_999.99).optional(),
      })
      .refine(
        (line) => {
          if (line.tax_amount === undefined) return true
          const difference = Math.abs(
            Math.round(line.tax_amount * 100) - calculatedTaxCents(line.base, line.rate),
          )
          return difference === 0 || (line.base > 0 && line.rate > 0 && difference === 1)
        },
        {
          message: 'El IVA indicado solo puede diferir en un céntimo del calculado',
          path: ['tax_amount'],
        },
      ),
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
      sum +
      (line.tax_amount === undefined
        ? calculatedTaxCents(line.base, line.rate)
        : Math.round(line.tax_amount * 100)),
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

/** Recover the printed VAT from an explicitly supplied invoice total only
 * when a single taxable group makes the one-cent adjustment unambiguous.
 * Mixed-rate mismatches still require the exact declared VAT per group. */
export function reconcileExpenseTaxTotal(
  lines: readonly ExpenseTaxLine[],
  invoiceTotal?: number | null,
): ExpenseTaxLine[] | null {
  const validated = ExpenseTaxBreakdown.safeParse(lines)
  if (!validated.success) return null
  const result = validated.data
  const totals = expenseTaxTotals(result)
  if (invoiceTotal == null || totals.total === invoiceTotal) return result
  const line = result[0]
  if (
    result.length !== 1 ||
    !line ||
    line.tax_amount !== undefined ||
    Math.abs(Math.round(invoiceTotal * 100) - Math.round(totals.total * 100)) !== 1 ||
    !decimal.safeParse(invoiceTotal).success
  )
    return null
  const declared = (Math.round(invoiceTotal * 100) - Math.round(totals.subtotal * 100)) / 100
  const adjusted = ExpenseTaxBreakdown.safeParse([{ ...line, tax_amount: declared }])
  return adjusted.success && expenseTaxTotals(adjusted.data).total === invoiceTotal
    ? adjusted.data
    : null
}

/** Older MCP clients don't send tax_amount. Preserve declared VAT for each
 * monetary group that can still be matched, even when its description or
 * other groups change. Never guess which of duplicate groups had the adjustment. */
export function preserveDeclaredExpenseTax(
  previous: readonly ExpenseTaxLine[],
  supplied: readonly ExpenseTaxLine[],
): ExpenseTaxLine[] | null {
  const sameAmounts = (a: ExpenseTaxLine, b: ExpenseTaxLine) =>
    a.base === b.base && a.rate === b.rate
  const reconciled: ExpenseTaxLine[] = []
  for (const line of supplied) {
    if (line.tax_amount !== undefined) {
      reconciled.push(line)
      continue
    }
    const candidates = previous.filter((old) => sameAmounts(old, line))
    if (!candidates.some((old) => old.tax_amount !== undefined)) {
      reconciled.push(line)
      continue
    }
    const group = supplied.filter((next) => sameAmounts(next, line))
    const labelled = candidates.filter((old) => old.description === line.description)
    const matchingLabel = group.filter((next) => next.description === line.description)
    const matching =
      labelled.length === 1 && matchingLabel.length === 1
        ? labelled[0]
        : candidates.length === group.length &&
            candidates.every((old) => old.tax_amount === candidates[0]?.tax_amount)
          ? candidates[0]
          : undefined
    if (!matching) return null
    reconciled.push({ ...line, tax_amount: matching.tax_amount })
  }
  return reconciled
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
  const lines = reconcileExpenseTaxTotal(extracted, suggestion.total)
  if (!lines) {
    throw new Error(
      'El desglose detectado no coincide con el total. Revisa los importes desde Editar gasto.',
    )
  }
  return {
    subtotal: expenseTaxTotals(lines).subtotal,
    tax_rate: lines.length === 1 ? lines[0]!.rate : 0,
    tax_breakdown: lines,
  }
}
