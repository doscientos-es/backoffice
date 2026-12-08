import { type NextRequest, NextResponse } from 'next/server'

import { requireUser } from '@/lib/auth'
import { getStorage } from '@/lib/storage'
import { createServerClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

const SIGNED_URL_TTL = 120

/** Download an immutable historical internal-document revision. */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; version: string }> },
): Promise<NextResponse> {
  let user: Awaited<ReturnType<typeof requireUser>>
  try {
    user = await requireUser()
  } catch {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const { id, version } = await params
  const versionNumber = Number(version)
  if (!/^[1-9][0-9]*$/.test(version) || versionNumber > 2_147_483_647) {
    return NextResponse.json({ error: 'Versión inválida' }, { status: 400 })
  }

  const supabase = await createServerClient()
  // This read is session-scoped: the revision policy checks the current
  // document's visibility and deletion status. There is no audit-payload fallback.
  const { data: revision, error: revisionError } = await supabase
    .from('internal_document_revisions')
    .select('storage_path, internal_documents!inner(visibility, deleted_at)')
    .eq('document_id', id)
    .eq('version', versionNumber)
    .maybeSingle()

  // Recheck the parent document before asking privileged Storage to sign.
  const document = revision?.internal_documents as unknown as {
    visibility: string
    deleted_at: string | null
  } | null
  if (
    revisionError ||
    !revision ||
    typeof revision.storage_path !== 'string' ||
    !document ||
    document.deleted_at ||
    (document.visibility !== 'all_team' && !['owner', 'admin'].includes(user.role))
  ) {
    return NextResponse.json({ error: 'Versión no disponible' }, { status: 404 })
  }

  const { url, error } = await getStorage().createSignedUrl(
    'internal-docs',
    revision.storage_path,
    SIGNED_URL_TTL,
    { download: true },
  )
  if (error || !url) {
    return NextResponse.json({ error: 'No se pudo generar la descarga' }, { status: 500 })
  }
  return NextResponse.redirect(url, { headers: { 'Cache-Control': 'private, no-store' } })
}
