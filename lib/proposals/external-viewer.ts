import { cookies } from 'next/headers'

import { getCurrentUser } from '@/lib/auth'

/** Whether a public link open should be attributed to an external visitor. */
export async function isExternalProposalViewer(): Promise<boolean> {
  const auth = await getCurrentUser()
  if (auth.ok) return false

  // A validated portal customer is authenticated but has no team member row.
  if (auth.reason === 'no_team_member') return true
  if (auth.reason !== 'no_session') return false

  // An expired session must not turn a staff visit into a buying signal.
  // Cookie names are used for telemetry only, never for document access.
  const cookieStore = await cookies()
  return !cookieStore.getAll().some(({ name }) => /^sb-.+-auth-token(?:\.\d+)?$/.test(name))
}
