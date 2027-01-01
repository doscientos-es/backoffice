import { redirect } from 'next/navigation'
import { cache } from 'react'

import { scopedLogger } from '@/lib/logger'
import { can, type PermissionKey } from '@/lib/permissions'
import { hasTrustedMfaDevice } from '@/lib/security/trusted-mfa-device'
import { createServerClient } from '@/lib/supabase/server'

const log = scopedLogger('auth')

export type MemberRole =
  | 'owner'
  | 'admin'
  | 'member'
  | 'sales'
  | 'delivery'
  | 'accountant'
  | 'viewer'
export type AccessScope = 'all' | 'assigned'

export type CurrentUser = {
  id: string
  email: string
  name: string
  role: MemberRole
  accessScope: AccessScope
  avatarUrl: string | null
  emailAlias: string | null
  githubHandle: string | null
  onboardedAt: string | null
  jobTitle: string | null
  phone: string | null
  contactEmail: string | null
}

type AuthFailureReason = 'no_session' | 'no_team_member' | 'team_member_deleted' | 'db_error'

export type AuthResult = { ok: true; user: CurrentUser } | { ok: false; reason: AuthFailureReason }

/**
 * Resolve the authenticated user + their team_member row.
 * Returns a discriminated result so callers can distinguish between
 * "no session" and "session but unauthorized" — never silent nulls.
 */
// React.cache deduplicates the session/member lookup across the layout and the
// page rendered in the same request. This is especially important in the app
// shell, where both call requireUser independently.
export const getCurrentUser = cache(async (): Promise<AuthResult> => {
  const supabase = await createServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false, reason: 'no_session' }

  const { data: member, error } = await supabase
    .from('team_members')
    .select(
      'id, name, email, role, access_scope, avatar_url, email_alias, github_handle, onboarded_at, deleted_at, job_title, phone, contact_email',
    )
    .eq('id', user.id)
    .maybeSingle()

  if (error) {
    log.error({ err: error, userId: user.id }, 'team_members lookup failed')
    return { ok: false, reason: 'db_error' }
  }
  if (!member) {
    log.warn({ userId: user.id, email: user.email }, 'session without team_member row')
    return { ok: false, reason: 'no_team_member' }
  }
  if (member.deleted_at) {
    return { ok: false, reason: 'team_member_deleted' }
  }

  return {
    ok: true,
    user: {
      id: member.id as string,
      email: member.email as string,
      name: member.name as string,
      role: member.role as MemberRole,
      accessScope: (member.access_scope as AccessScope | null) ?? 'assigned',
      avatarUrl: (member.avatar_url as string | null) ?? null,
      emailAlias: (member.email_alias as string | null) ?? null,
      githubHandle: (member.github_handle as string | null) ?? null,
      onboardedAt: (member.onboarded_at as string | null) ?? null,
      jobTitle: (member.job_title as string | null) ?? null,
      phone: (member.phone as string | null) ?? null,
      contactEmail: (member.contact_email as string | null) ?? null,
    },
  }
})

export interface RequireUserOptions {
  /**
   * When `true`, skip the "must complete onboarding" check. Used inside
   * the `/onboarding` route itself to avoid an infinite redirect loop.
   */
  allowUnonboarded?: boolean
}

/**
 * Guard for Server Components. On failure redirects to /login with an
 * `error` query param so the login page can render actionable feedback.
 * Pending-onboarding users are redirected to `/onboarding` unless
 * `allowUnonboarded` is set.
 */
export async function requireUser(opts?: RequireUserOptions): Promise<CurrentUser> {
  const result = await getCurrentUser()
  if (!result.ok) {
    if (result.reason === 'no_session') redirect('/login')
    redirect(`/login?error=${result.reason}`)
  }
  if (!opts?.allowUnonboarded && !result.user.onboardedAt) {
    redirect('/onboarding')
  }
  return result.user
}

/**
 * Guard for Server Components that require one of the given roles.
 */
export async function requireRole(roles: MemberRole[]): Promise<CurrentUser> {
  const u = await requireUser()
  if (!roles.includes(u.role)) redirect('/inicio?error=forbidden')
  if (u.role === 'owner' || u.role === 'admin') await requireAal2(u.id)
  return u
}

/**
 * Guard for Server Components that only checks the user's role. MFA is
 * challenged by the app-level dialog so navigation stays on the current page.
 */
export async function requirePageRole(roles: MemberRole[]): Promise<CurrentUser> {
  const u = await requireUser()
  if (!roles.includes(u.role)) redirect('/inicio?error=forbidden')
  return u
}

/** Guard for Server Actions and Route Handlers that require a permission. */
export async function requirePermission(permission: PermissionKey): Promise<CurrentUser> {
  const user = await requireUser()
  if (!can(user.role, permission)) redirect('/inicio?error=forbidden')
  if (user.role === 'owner' || user.role === 'admin') await requireAal2(user.id)
  return user
}

/** Guard for Server Components; administrative MFA is challenged by the app shell. */
export async function requirePagePermission(permission: PermissionKey): Promise<CurrentUser> {
  const user = await requireUser()
  if (!can(user.role, permission)) redirect('/inicio?error=forbidden')
  return user
}

/**
 * Require MFA access for administrative work. A current Supabase AAL2 session
 * always qualifies; a browser trusted after an AAL2 challenge qualifies for a
 * limited period. The security settings page uses requireUser(), so an admin
 * at aal1 can still enroll TOTP instead of being locked out.
 */
async function requireAal2(userId: string): Promise<void> {
  if (!(await hasMfaAccess(userId))) redirect('/settings/security')
}

/** Returns whether the current Supabase session has completed its MFA challenge. */
export async function hasAal2Session(options?: { totpWithinSeconds: number }): Promise<boolean> {
  const supabase = await createServerClient()
  const {
    data: { session },
  } = await supabase.auth.getSession()
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel(
    session?.access_token,
  )
  if (error || data?.currentLevel !== 'aal2') return false
  if (!options) return true

  const now = Math.floor(Date.now() / 1000)
  return data.currentAuthenticationMethods.some(
    (method) =>
      typeof method !== 'string' &&
      (method.method === 'totp' || method.method === 'mfa/totp') &&
      method.timestamp <= now &&
      method.timestamp >= now - options.totpWithinSeconds,
  )
}

/** Returns whether the session or the current browser's trusted MFA grant allows admin work. */
export async function hasMfaAccess(userId: string): Promise<boolean> {
  return (await hasAal2Session()) || hasTrustedMfaDevice(userId)
}

/**
 * Returns true only for roles that can see billing/financial data (owner, admin).
 * members and viewers should not see revenue, expenses, or accounts-receivable figures.
 */
export function canViewFinance(role: MemberRole): boolean {
  return can(role, 'finance.read')
}
