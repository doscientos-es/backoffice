import { z } from 'zod'

import { getCurrentUser } from '@/lib/auth'
import { PAYROLL_BUCKET } from '@/lib/payroll/validation'
import { createServerClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user.ok || !user.user.onboardedAt) return new Response(null, { status: 401 })
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) return new Response(null, { status: 404 })
  const db = await createServerClient()
  const { data: document, error } = await db
    .from('payroll_documents')
    .select('storage_path,period')
    .eq('id', id)
    .maybeSingle()
  if (error || !document) return new Response(null, { status: 404 })
  const { data: pdf, error: downloadError } = await db.storage
    .from(PAYROLL_BUCKET)
    .download(document.storage_path)
  if (downloadError || !pdf) return new Response(null, { status: 404 })
  return new Response(await pdf.arrayBuffer(), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="nomina-${String(document.period).slice(0, 7)}.pdf"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
