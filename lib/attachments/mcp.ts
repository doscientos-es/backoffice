import { createHash, randomUUID } from 'node:crypto'

import type { PermissionKey } from '@/lib/permissions'

// Only entities supported by the existing attachment model are accepted.
export const attachmentTargets = {
  expense: {
    table: 'expenses',
    column: 'expense_id',
    permission: 'finance.write',
    path: '/finance/expenses',
  },
  project: {
    table: 'projects',
    column: 'project_id',
    permission: 'projects.write',
    path: '/projects',
  },
  client: { table: 'clients', column: 'client_id', permission: 'clients.write', path: '/clients' },
  lead: { table: 'leads', column: 'lead_id', permission: 'leads.write', path: '/leads' },
  proposal: {
    table: 'proposals',
    column: 'proposal_id',
    permission: 'proposals.write',
    path: '/proposals',
  },
} as const satisfies Record<
  string,
  { table: string; column: string; permission: PermissionKey; path: string }
>

export type AttachmentTarget = keyof typeof attachmentTargets

/** Stable, scoped UUID. The existing attachment primary key serializes concurrent retries. */
export function attachmentIdentity(type: AttachmentTarget, entityId: string, documentHash: string) {
  const hex = createHash('sha256')
    .update(`mcp-attachment:v1:${type}:${entityId.toLowerCase()}:${documentHash}`)
    .digest('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

export function attachmentStoragePath(type: AttachmentTarget, entityId: string) {
  // A losing concurrent upload must not remove the winner's object.
  return `${type}/${entityId}/${randomUUID()}`
}
