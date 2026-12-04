import type { SupabaseClient } from '@supabase/supabase-js'

import {
  type HandwrittenSignature,
  HandwrittenSignatureSchema,
} from '@/lib/proposals/handwritten-signature'

/** Personal handwritten signature of a team member (Ajustes), or null when not saved. */
export async function loadMemberSignature(
  supabase: Pick<SupabaseClient, 'from'>,
  memberId: string,
): Promise<HandwrittenSignature | null> {
  const { data } = await supabase
    .from('team_member_signatures')
    .select('signature')
    .eq('member_id', memberId)
    .maybeSingle()
  const parsed = HandwrittenSignatureSchema.safeParse(data?.signature)
  return parsed.success ? parsed.data : null
}
