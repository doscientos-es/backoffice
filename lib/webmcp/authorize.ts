'use server'

import { z } from 'zod'

import { getCurrentUser, hasMfaAccess } from '@/lib/auth'

import { availableSections, sections } from './pilot'

const inputSchema = z.strictObject({ userId: z.uuid(), section: sections.optional() })

// Recheck the live member and MFA on every invocation, not only at layout render.
export async function authorizeWebMcp(input: unknown) {
  const parsed = inputSchema.safeParse(input)
  if (process.env.WEBMCP_PILOT !== 'true' || !parsed.success) return null
  const result = await getCurrentUser()
  if (!result.ok || !result.user.onboardedAt || result.user.id !== parsed.data.userId) return null
  const user = result.user
  if ((user.role === 'owner' || user.role === 'admin') && !(await hasMfaAccess(user.id)))
    return null
  const allowed = availableSections(user.role)
  if (parsed.data.section && !allowed.some(({ href }) => href === parsed.data.section)) return null
  return allowed
}
