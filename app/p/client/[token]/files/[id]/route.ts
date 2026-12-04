import { type NextRequest, NextResponse } from 'next/server'

import { getCurrentUser } from '@/lib/auth'
import { isPortalUnlocked } from '@/lib/portal/access'
import { findHubClient } from '@/lib/portal/client-hub'
import { getStorage } from '@/lib/storage'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

/** Signed URL TTL in seconds (2 minutes – enough to follow the redirect). */
const SIGNED_URL_TTL = 120

/**
 * Downloads a file shared in the client area. The visitor is anonymous, so the
 * route re-checks everything the page checks: the client area is enabled and
 * unlocked, and the file belongs to that client (or its lead) and is shared.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string; id: string }> },
): Promise<NextResponse> {
  const { token, id } = await params
  const notFound = () => NextResponse.json({ error: 'Archivo no encontrado' }, { status: 404 })

  const client = await findHubClient(token)
  if (!client) return notFound()
  if (!(await getCurrentUser()).ok) {
    if (!client.isVisible) return notFound()
    if (!(await isPortalUnlocked(token, client.passwordHash))) {
      return NextResponse.json({ error: 'Acceso protegido' }, { status: 401 })
    }
  }

  const scope = client.leadId
    ? `client_id.eq.${client.id},lead_id.eq.${client.leadId}`
    : `client_id.eq.${client.id}`
  const { data: file } = await createAdminClient()
    .from('attachments')
    .select('storage_path, name')
    .eq('id', id)
    .or(scope)
    .eq('is_client_visible', true)
    .is('deleted_at', null)
    .maybeSingle()
  if (!file?.storage_path) return notFound()

  const { url, error } = await getStorage().createSignedUrl(
    'documents',
    file.storage_path as string,
    SIGNED_URL_TTL,
    { download: file.name as string },
  )
  if (error || !url) {
    return NextResponse.json({ error: 'No se pudo generar la descarga' }, { status: 500 })
  }
  return NextResponse.redirect(url)
}
