import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'

import {
  type HubTaskRow,
  type PendingItem,
  type ProjectProgress,
  buildPendingItems,
  groupTasksByProject,
  summarizeTasks,
} from './client-hub-model'

/**
 * Loads everything the shared client area shows. Reads go through the service
 * role (the visitor is anonymous), so every query filters on the client and on
 * the per-item `is_client_visible` flag explicitly.
 */

export type HubClient = {
  id: string
  displayName: string
  leadId: string | null
  language: unknown
  passwordHash: string | null
  isVisible: boolean
}

export type HubProject = {
  id: string
  name: string
  status: string
  startsAt: string | null
  endsAt: string | null
  token: string
  progress: ProjectProgress
}
export type HubProposal = {
  id: string
  number: string | null
  title: string | null
  total: number | null
  status: string
  token: string
}
export type HubInvoice = {
  id: string
  number: string | null
  total: number | null
  status: string
  issueDate: string | null
  dueDate: string | null
  token: string
}
export type HubNda = {
  id: string
  name: string
  status: string
  signedAt: string | null
  token: string
}
export type HubFile = {
  id: string
  name: string
  mimeType: string | null
  sizeBytes: number | null
  source: 'storage' | 'drive'
  driveUrl: string | null
}

export type ClientHubContent = {
  projects: HubProject[]
  proposals: HubProposal[]
  invoices: HubInvoice[]
  ndas: HubNda[]
  files: HubFile[]
  pending: PendingItem[]
}

type Row = Record<string, unknown>
const str = (value: unknown): string | null => (typeof value === 'string' ? value : null)
const num = (value: unknown): number | null => (value == null ? null : Number(value))

export async function findHubClient(token: string): Promise<HubClient | null> {
  const { data } = await createAdminClient()
    .from('clients')
    .select('id, name, label, lead_id, portal_password_hash, is_client_visible, leads(language)')
    .eq('portal_token', token)
    .is('deleted_at', null)
    .maybeSingle()
  if (!data) return null
  const row = data as unknown as Row & { leads: { language: unknown } | null }
  return {
    id: row.id as string,
    displayName: str(row.label)?.trim() || (row.name as string),
    leadId: str(row.lead_id),
    language: row.leads?.language ?? null,
    passwordHash: str(row.portal_password_hash),
    isVisible: row.is_client_visible === true,
  }
}

export async function loadHubContent(client: HubClient, today: string): Promise<ClientHubContent> {
  const admin = createAdminClient()
  const fileScope = client.leadId
    ? `client_id.eq.${client.id},lead_id.eq.${client.leadId}`
    : `client_id.eq.${client.id}`

  const [projects, proposals, invoices, ndas, files] = await Promise.all([
    admin
      .from('projects')
      .select('id, name, status, starts_at, ends_at, portal_token')
      .eq('client_id', client.id)
      .eq('is_client_visible', true)
      .not('portal_token', 'is', null)
      .neq('status', 'cancelled')
      .is('deleted_at', null)
      .order('created_at', { ascending: false }),
    admin
      .from('proposals')
      .select('id, number, title, total, status, portal_token')
      .eq('client_id', client.id)
      .eq('is_client_visible', true)
      .not('portal_token', 'is', null)
      .neq('status', 'draft')
      .is('deleted_at', null)
      .order('created_at', { ascending: false }),
    admin
      .from('invoices')
      .select('id, full_number, total, status, issue_date, due_date, portal_token')
      .eq('client_id', client.id)
      .eq('is_client_visible', true)
      .not('portal_token', 'is', null)
      .not('status', 'in', '(draft,cancelled)')
      .is('deleted_at', null)
      .order('issue_date', { ascending: false }),
    client.leadId
      ? admin
          .from('lead_ndas')
          .select('id, counterparty_name, status, signed_at, portal_token')
          .eq('lead_id', client.leadId)
          .in('status', ['pending', 'signed'])
          .is('deleted_at', null)
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [] as Row[] }),
    admin
      .from('attachments')
      .select('id, name, mime_type, size_bytes, source, web_view_link')
      .or(fileScope)
      .eq('is_client_visible', true)
      .is('deleted_at', null)
      .order('created_at', { ascending: false }),
  ])

  const projectRows = (projects.data ?? []) as Row[]
  const { data: taskData } = projectRows.length
    ? await admin
        .from('tasks')
        .select('project_id, title, client_title, status, due_date')
        .in(
          'project_id',
          projectRows.map((row) => row.id as string),
        )
        .eq('kind', 'task')
        .eq('is_client_visible', true)
        .is('deleted_at', null)
    : { data: [] }
  const tasksByProject = groupTasksByProject((taskData ?? []) as HubTaskRow[])

  const hubProjects = projectRows.map((row): HubProject => ({
    id: row.id as string,
    name: row.name as string,
    status: row.status as string,
    startsAt: str(row.starts_at),
    endsAt: str(row.ends_at),
    token: row.portal_token as string,
    progress: summarizeTasks(tasksByProject.get(row.id as string) ?? []),
  }))
  const hubProposals = ((proposals.data ?? []) as Row[]).map((row): HubProposal => ({
    id: row.id as string,
    number: str(row.number),
    title: str(row.title),
    total: num(row.total),
    status: row.status as string,
    token: row.portal_token as string,
  }))
  const hubInvoices = ((invoices.data ?? []) as Row[]).map((row): HubInvoice => ({
    id: row.id as string,
    number: str(row.full_number),
    total: num(row.total),
    status: row.status as string,
    issueDate: str(row.issue_date),
    dueDate: str(row.due_date),
    token: row.portal_token as string,
  }))
  const hubNdas = ((ndas.data ?? []) as Row[]).map((row): HubNda => ({
    id: row.id as string,
    name: row.counterparty_name as string,
    status: row.status as string,
    signedAt: str(row.signed_at),
    token: row.portal_token as string,
  }))
  const hubFiles = ((files.data ?? []) as Row[]).map((row): HubFile => ({
    id: row.id as string,
    name: row.name as string,
    mimeType: str(row.mime_type),
    sizeBytes: num(row.size_bytes),
    source: row.source === 'drive' ? 'drive' : 'storage',
    driveUrl: row.source === 'drive' ? str(row.web_view_link) : null,
  }))

  const pending = buildPendingItems(
    {
      proposals: hubProposals.map((item) => ({ ...item, href: `/p/proposal/${item.token}` })),
      invoices: hubInvoices.map((item) => ({ ...item, href: `/p/invoice/${item.token}` })),
      ndas: hubNdas.map((item) => ({ ...item, href: `/p/nda/${item.token}` })),
    },
    today,
  )

  return {
    projects: hubProjects,
    proposals: hubProposals,
    invoices: hubInvoices,
    ndas: hubNdas,
    files: hubFiles,
    pending,
  }
}
