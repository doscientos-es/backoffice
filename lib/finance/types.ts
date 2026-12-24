import type {
  ExpenseCategory,
  ExpensePaymentSource,
  ExpenseRecurrence,
  ExpenseStatus,
} from './helpers'

export const EXPENSE_LIST_PAGE_SIZE = 25

export type MemberContribution = {
  memberId: string
  memberName: string
  currency: string
  total: number
}

export type FinanceKpis = {
  revenueMonth: number
  expenseMonth: number
  otherExpenses: Array<{ key: string; total: number | null }>
  netMonth: number
  margin: number | null
  // Real cash collected via the payment gateway within the range.
  cashCollected: number
  // All-time outstanding amount on issued/overdue invoices (total minus confirmed payments).
  pendingCollection: number
}

export type FinanceDetails = {
  topCategories: [ExpenseCategory, number][]
  recentExpenses: Pick<
    ExpenseListItem,
    'id' | 'vendor' | 'category' | 'total' | 'expense_date' | 'currency'
  >[]
  recentInvoices: InvoiceRow[]
  memberContributions: MemberContribution[]
}

type InvoiceRow = {
  id: string
  full_number: string | null
  total: number
  issue_date: string
  client_name: string | null
}

export type ExpenseListItem = {
  id: string
  /** Internal optimistic-concurrency token. */
  version: number
  vendor: string
  category: ExpenseCategory
  status: ExpenseStatus
  total: number
  expense_date: string
  recurrence: ExpenseRecurrence
  // Only requested in full for edit or duplicate operations.
  description: string | null
  due_date: string | null
  paid_at: string | null
  currency: string
  subtotal: number
  tax_rate: number
  vendor_nif: string | null
  invoice_reference: string | null
  project_id: string | null
  notes: string | null
  payment_source: ExpensePaymentSource
  paid_by_member_id: string | null
}

/**
 * A previously used vendor with its most recent fiscal data, used to power
 * the vendor/NIF autocomplete in the expense form.
 */
export type VendorSuggestion = {
  vendor: string
  vendor_nif: string | null
  category: ExpenseCategory
  payment_source: ExpensePaymentSource
}

export const EXPENSE_SORT_COLUMNS = [
  'vendor',
  'expense_date',
  'category',
  'status',
  'subtotal',
  'tax_amount',
  'total',
] as const

export type ExpenseListParams = {
  sort: string
  dir: 'asc' | 'desc'
  year: string | null
  category: ExpenseCategory | null
  status: ExpenseStatus | null
  q: string
  page: number
}

export type ExpenseListResult = {
  expenses: Array<
    Pick<
      ExpenseListItem,
      | 'id'
      | 'vendor'
      | 'expense_date'
      | 'currency'
      | 'category'
      | 'status'
      | 'payment_source'
      | 'paid_by_member_id'
    > & {
      subtotal: number | null
      tax_amount: number | null
      total: number | null
    }
  >
  count: number
  totals: Array<{
    currency: string
    subtotal: number | null
    tax: number | null
    total: number | null
  }> | null
  years: string[]
  error: string | null
}

export type ExpenseProjectOption = {
  id: string
  name: string
  clientName: string | null
}

export type ExpenseTeamMemberOption = {
  id: string
  name: string
  avatar_url: string | null
  github_handle: string | null
}

type ExpenseDetailProject = {
  id: string
  name: string
  clientName: string | null
}

type ExpenseDetail = {
  id: string
  /** Internal optimistic-concurrency token. */
  version: number
  vendor: string
  description: string | null
  category: ExpenseCategory
  status: ExpenseStatus
  recurrence: ExpenseRecurrence
  expense_date: string
  due_date: string | null
  paid_at: string | null
  currency: string
  subtotal: number
  tax_rate: number
  tax_amount: number
  tax_breakdown: import('./expense-tax').ExpenseTaxLine[] | null
  vat_deductible_percent: number
  total: number
  vendor_nif: string | null
  invoice_reference: string | null
  project_id: string | null
  notes: string | null
  payment_source: ExpensePaymentSource
  paid_by_member_id: string | null
  paid_by_member_name: string | null
  project: ExpenseDetailProject | null
}

export type ExpenseDetailResult = {
  expense: ExpenseDetail
  projectOptions: ExpenseProjectOption[]
}
