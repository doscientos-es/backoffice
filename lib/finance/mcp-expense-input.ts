import { z } from 'zod'

import {
  ExpenseCategory,
  ExpensePaymentSource,
  ExpenseRecurrence,
  ExpenseStatus,
} from '@/lib/schemas/expense'

export const cents = z
  .number()
  .min(0)
  .refine(
    (value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.0001,
    'Usa hasta dos decimales',
  )

export const ExpenseFields = z.object({
  vendor: z.string().trim().min(1).max(160),
  expense_date: z.string().date(),
  due_date: z.string().date().nullable(),
  paid_at: z.string().date().nullable(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  subtotal: cents.refine((value) => value <= 9_999_999_999.99),
  tax_rate: cents.refine((value) => value <= 100),
  category: ExpenseCategory,
  status: ExpenseStatus,
  recurrence: ExpenseRecurrence,
  payment_source: ExpensePaymentSource,
  paid_by_member_id: z.string().uuid().nullable(),
  project_id: z.string().uuid().nullable(),
  vendor_nif: z.string().trim().min(1).max(20).nullable(),
  invoice_reference: z.string().trim().min(1).max(80).nullable(),
  description: z.string().trim().max(400).nullable(),
  notes: z.string().trim().max(4000).nullable(),
})

export const ImportExpenseFields = ExpenseFields.omit({
  paid_at: true,
  status: true,
  recurrence: true,
}).partial()

export const CompleteInvoiceFields = ImportExpenseFields.required({
  vendor: true,
  expense_date: true,
  currency: true,
  subtotal: true,
  tax_rate: true,
})

export const requiredInvoiceFields = [
  'vendor',
  'expense_date',
  'currency',
  'subtotal',
  'tax_rate',
] as const
