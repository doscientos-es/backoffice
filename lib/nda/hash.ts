import { createHash } from 'node:crypto'

import type { NdaDocument } from './clauses'

/** JSON with sorted keys: Postgres jsonb does not preserve key order, so the hash must not depend on it. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`
  }
  return JSON.stringify(value)
}

/** SHA-256 fingerprint of the NDA text, stored at issue time and again at signing. */
export function hashNdaDocument(document: NdaDocument): string {
  return createHash('sha256').update(canonicalJson(document)).digest('hex')
}
