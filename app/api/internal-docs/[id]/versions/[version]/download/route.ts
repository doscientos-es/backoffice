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
  if (!Number.isSafeInteger(versionNumber) || versionNumber < 1) {
    return NextResponse.json({ error: 'Versión inválida' }, { status: 400 })
  }

  const supabase = await createServerClient()
  const [{ data: doc, error: docError }, { data: events, error: eventError }] = await Promise.all([
    supabase
      .from('internal_documents')
      .select('id, category, visibility, deleted_at')
      .eq('id', id)
      .maybeSingle(),
    supabase
      .from('internal_document_events')
      .select('payload')
      .eq('document_id', id)
      .eq('action', 'file_replaced')
      .order('created_at', { ascending: false }),
  ])

  if (docError || eventError || !doc || doc.deleted_at) {
    return NextResponse.json({ error: 'Documento no encontrado' }, { status: 404 })
  }
  if ((doc.visibility as string) === 'admins_only' && !['owner', 'admin'].includes(user.role)) {
    return NextResponse.json({ error: 'Sin permiso' }, { status: 403 })
  }

  const matchingEvent = (events ?? []).find((event) => {
    const payload = (event.payload as Record<string, unknown> | null) ?? {}
    const from = (payload.from as Record<string, unknown> | undefined) ?? {}
    return Number(from.version) === versionNumber
  })
  const payload = (matchingEvent?.payload as Record<string, unknown> | undefined) ?? {}
  const from = (payload.from as Record<string, unknown> | undefined) ?? {}
  const storagePath = typeof from.storage_path === 'string' ? from.storage_path : null
  const expectedPrefix = `${String(doc.category)}/${id}/`
  if (!storagePath || !storagePath.startsWith(expectedPrefix) || storagePath.includes('..')) {
    return NextResponse.json({ error: 'Versión no disponible' }, { status: 404 })
  }

  const { url, error } = await getStorage().createSignedUrl(
    'internal-docs',
    storagePath,
    SIGNED_URL_TTL,
    { download: true },
  )
  if (error || !url) {
    return NextResponse.json({ error: 'No se pudo generar la descarga' }, { status: 500 })
  }
  return NextResponse.redirect(url)
}
