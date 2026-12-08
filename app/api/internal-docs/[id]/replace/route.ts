import { type NextRequest, NextResponse } from 'next/server'

import { requireUser } from '@/lib/auth'
import { indexInternalDocument } from '@/lib/internal-documents'
import { scopedLogger } from '@/lib/logger'
import { INTERNAL_DOC_MAX_SIZE_BYTES } from '@/lib/schemas/internal-doc'
import { getStorage } from '@/lib/storage'
import { createAdminClient } from '@/lib/supabase/admin'
import { createServerClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

const log = scopedLogger('internal-documents.replace')

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 200) || 'archivo'
}

// These responses prove the call did not commit. A transport/API gateway error
// can be ambiguous, so do not delete a possibly-current object in that case.
function definitelyNotCommitted(code: string | undefined) {
  return code === 'PGRST202' || (code != null && /^(22|23|40|42)[A-Z0-9]{3}$/.test(code))
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  let user: Awaited<ReturnType<typeof requireUser>>
  try {
    user = await requireUser()
  } catch {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  if (!['owner', 'admin', 'member'].includes(user.role)) {
    return NextResponse.json({ error: 'Sin permiso' }, { status: 403 })
  }

  const { id } = await params
  const supabase = await createServerClient()
  const { data: doc, error: fetchError } = await supabase
    .from('internal_documents')
    .select('id, category, storage_path, version, visibility, deleted_at')
    .eq('id', id)
    .maybeSingle()

  if (fetchError || !doc || doc.deleted_at) {
    return NextResponse.json({ error: 'Documento no encontrado' }, { status: 404 })
  }

  if ((doc.visibility as string) === 'admins_only' && !['owner', 'admin'].includes(user.role)) {
    return NextResponse.json({ error: 'Sin permiso' }, { status: 403 })
  }

  let formData: FormData
  try {
    formData = await req.formData()
  } catch {
    return NextResponse.json({ error: 'FormData inválido' }, { status: 400 })
  }

  const file = formData.get('file')
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: 'Archivo requerido' }, { status: 400 })
  }
  if (file.size > INTERNAL_DOC_MAX_SIZE_BYTES) {
    return NextResponse.json({ error: 'El archivo supera el límite de 50 MB' }, { status: 413 })
  }

  const oldVersion = Number(doc.version)
  const nextVersion = oldVersion + 1
  const safeFilename = sanitizeFilename(file.name || 'archivo')
  // An individual upload never shares its path with another request, including retries.
  // Category can change independently of the document. Keep every revision\n  // under the immutable document namespace so old versions remain addressable.\n  const newPath = `documents/${String(doc.id)}/v${nextVersion}-${crypto.randomUUID()}-${safeFilename}`
  const storage = getStorage()
  const admin = createAdminClient()
  const bytes = await file.arrayBuffer()
  const { error: storageError } = await storage.upload('internal-docs', newPath, bytes, {
    contentType: file.type || 'application/octet-stream',
  })

  if (storageError) {
    return NextResponse.json({ error: storageError }, { status: 500 })
  }

  const { data: committed, error: dbError } = await admin.rpc('replace_internal_document_file', {
    p_document_id: doc.id,
    p_actor_id: user.id,
    p_expected_version: oldVersion,
    p_expected_path: doc.storage_path,
    p_expected_category: doc.category,
    p_new_path: newPath,
    p_filename: safeFilename,
    p_mime_type: file.type || null,
    p_size_bytes: file.size,
  })

  if (dbError || committed !== true) {
    if ((!dbError && committed === false) || definitelyNotCommitted(dbError?.code)) {
      const cleanup = await storage.remove('internal-docs', [newPath])
      if (cleanup.error) log.warn({ documentId: id }, 'could not remove uncommitted upload')
    }
    if (!dbError && committed === false) {
      return NextResponse.json(
        { error: 'El documento ha cambiado. Recarga la página y vuelve a intentarlo.' },
        { status: 409 },
      )
    }
    log.error({ documentId: id, errorCode: dbError?.code }, 'could not confirm file replacement')
    return NextResponse.json(
      { error: 'No se pudo confirmar el reemplazo. Comprueba el documento antes de reintentar.' },
      { status: 500 },
    )
  }

  try {
    await indexInternalDocument({
      documentId: id,
      version: nextVersion,
      mimeType: file.type || null,
      bytes,
    })
  } catch {
    // The replacement is already committed. Indexing must not mask its success.
    log.warn({ documentId: id, version: nextVersion }, 'could not index replacement')
  }

  return NextResponse.json({ ok: true, version: nextVersion }, { status: 200 })
}
