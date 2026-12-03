'use server'

import { isPortalUnlocked } from '@/lib/portal/access'
import { isExternalProposalViewer } from '@/lib/proposals/external-viewer'
import type { ProposalViewSurface } from '@/lib/proposals/record-client-view'
import { ProposalPortalToken } from '@/lib/schemas/proposal'
import { createAdminClient } from '@/lib/supabase/admin'

import { trackProposalView } from './_lib/track-view'

/** Called only after the client displays the unlocked document, never by GET/prefetch. */
export async function trackExternalProposalOpen(
  token: string,
  surface: ProposalViewSurface,
): Promise<void> {
  const parsed = ProposalPortalToken.safeParse(token)
  if (!parsed.success || (surface !== 'portal' && surface !== 'deck')) return

  if (!(await isExternalProposalViewer())) return

  const admin = createAdminClient()
  const { data: proposal } = await admin
    .from('proposals')
    .select(
      'id, number, title, lead_id, client_id, created_by, status, is_client_visible, portal_password_hash',
    )
    .eq('portal_token', parsed.data)
    .is('deleted_at', null)
    .maybeSingle()
  if (!proposal || proposal.status === 'draft' || proposal.is_client_visible === false) return
  if (!(await isPortalUnlocked(parsed.data, proposal.portal_password_hash))) return

  await trackProposalView({ proposal, isTeam: false, teamMemberId: null, surface })
}
