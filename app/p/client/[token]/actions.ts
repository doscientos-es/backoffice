'use server'

import { unlockPortalResource } from '@/lib/portal/access'

type ActionResult = { ok: true } | { ok: false; error: string }

export async function unlockClientPortal(input: unknown): Promise<ActionResult> {
  return unlockPortalResource('clients', input)
}
