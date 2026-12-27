import { isValidIBAN } from 'ibantools'
import { z } from 'zod'

export const PayrollMonth = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])-01$/)
  .date()
export const PayrollAmount = z
  .union([z.number(), z.string().trim().min(1)])
  .pipe(z.coerce.number<string | number>().finite().min(0).max(9999999999.99))
  .refine(
    (value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.0001,
    'Usa hasta dos decimales',
  )
const optionalMoney = z.preprocess(
  (value) => (value === '' || value === null ? undefined : value),
  PayrollAmount.optional(),
)
export const PayrollTerms = z
  .object({
    effectiveMonth: PayrollMonth,
    gross: PayrollAmount,
    net: optionalMoney,
    cost: optionalMoney,
  })
  .refine(
    (value) =>
      (value.net === undefined || value.net <= value.gross) &&
      (value.cost === undefined || value.cost >= value.gross),
    'Comprueba bruto, neto y coste empresarial',
  )
export const PayrollDocument = z
  .object({
    period: PayrollMonth,
    gross: PayrollAmount.refine((value) => value > 0),
    net: PayrollAmount,
    cost: optionalMoney,
    expenseId: z.preprocess(
      (value) => (value === '' || value === null ? undefined : value),
      z.guid().optional(),
    ),
  })
  .refine(
    (value) =>
      value.net <= value.gross &&
      (value.cost === undefined || value.cost >= value.gross) &&
      (!value.expenseId || value.cost !== undefined),
    'Comprueba los importes y el gasto vinculado',
  )
export const PayrollIban = z
  .string()
  .transform((value) => value.replace(/\s/g, '').toUpperCase())
  .refine(isValidIBAN, 'IBAN inválido')
export const PAYROLL_BUCKET = 'private-payroll'
export const PAYROLL_MAX_BYTES = 3 * 1024 * 1024

export async function isPayrollPdf(file: File) {
  if (file.type !== 'application/pdf' || file.size < 5 || file.size > PAYROLL_MAX_BYTES)
    return false
  return new TextDecoder().decode(await file.slice(0, 5).arrayBuffer()) === '%PDF-'
}
