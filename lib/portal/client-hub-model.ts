/**
 * Pure rules of the shared client area (`/p/client/[token]`): task progress per
 * project and the list of things the client still has to do. No I/O here so the
 * rules are easy to test; `client-hub.ts` loads the rows and calls these.
 */

export type HubTaskRow = {
  project_id: string
  title: string
  client_title: string | null
  status: string
  due_date: string | null
}

export type ProjectProgress = {
  done: number
  total: number
  percent: number
  next: { title: string; dueDate: string | null } | null
}

/** Cancelled tasks are ignored. The next step is the first open task by due date. */
export function summarizeTasks(tasks: HubTaskRow[]): ProjectProgress {
  const active = tasks.filter((task) => task.status !== 'cancelled')
  const done = active.filter((task) => task.status === 'done').length
  const open = active
    .filter((task) => task.status !== 'done')
    .sort((a, b) => (a.due_date ?? '9999-12-31').localeCompare(b.due_date ?? '9999-12-31'))
  const first = open[0]
  return {
    done,
    total: active.length,
    percent: active.length === 0 ? 0 : Math.round((done / active.length) * 100),
    next: first
      ? { title: first.client_title?.trim() || first.title, dueDate: first.due_date }
      : null,
  }
}

export function groupTasksByProject(tasks: HubTaskRow[]): Map<string, HubTaskRow[]> {
  const grouped = new Map<string, HubTaskRow[]>()
  for (const task of tasks)
    grouped.set(task.project_id, [...(grouped.get(task.project_id) ?? []), task])
  return grouped
}

export type PendingKind = 'proposal' | 'invoice' | 'nda'
export type PendingItem = {
  kind: PendingKind
  id: string
  label: string
  href: string
  amount: number | null
  overdue: boolean
}

type ProposalInput = {
  id: string
  number: string | null
  title: string | null
  total: number | null
  status: string
  href: string
}
type InvoiceInput = {
  id: string
  number: string | null
  total: number | null
  status: string
  dueDate: string | null
  href: string
}
type NdaInput = { id: string; name: string; status: string; href: string }

/** Proposals awaiting an answer, unpaid invoices and NDAs awaiting a signature. */
export function buildPendingItems(
  input: { proposals: ProposalInput[]; invoices: InvoiceInput[]; ndas: NdaInput[] },
  today: string,
): PendingItem[] {
  const proposals = input.proposals
    .filter((proposal) => proposal.status === 'sent' || proposal.status === 'viewed')
    .map((proposal): PendingItem => ({
      kind: 'proposal',
      id: proposal.id,
      label: proposal.number ?? proposal.title ?? '',
      href: proposal.href,
      amount: proposal.total,
      overdue: false,
    }))
  const invoices = input.invoices
    .filter((invoice) => invoice.status === 'issued' || invoice.status === 'overdue')
    .map((invoice): PendingItem => ({
      kind: 'invoice',
      id: invoice.id,
      label: invoice.number ?? '',
      href: invoice.href,
      amount: invoice.total,
      overdue:
        invoice.status === 'overdue' || (invoice.dueDate !== null && invoice.dueDate < today),
    }))
  const ndas = input.ndas
    .filter((nda) => nda.status === 'pending')
    .map((nda): PendingItem => ({
      kind: 'nda',
      id: nda.id,
      label: nda.name,
      href: nda.href,
      amount: null,
      overdue: false,
    }))
  return [...invoices.sort((a, b) => Number(b.overdue) - Number(a.overdue)), ...proposals, ...ndas]
}
