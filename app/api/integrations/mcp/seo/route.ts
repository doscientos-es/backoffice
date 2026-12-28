import { createClient } from '@supabase/supabase-js'

import { publicEnv } from '@/lib/env'
import { distributedRateLimit } from '@/lib/ratelimit'
import { getSeoReport } from '@/lib/seo/report'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const maxDuration = 60
const respond = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })

export async function GET(request: Request) {
  const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token) return respond({ error: 'Conecta el asistente con el backoffice.' }, 401)
  const db = createClient(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { Authorization: 'Bearer ' + token } },
    },
  )
  const {
    data: { user },
    error: authError,
  } = await db.auth.getUser(token)
  if (authError || !user) return respond({ error: 'Sesión no válida.' }, 401)
  const { data: authorized, error } = await db.rpc('can_use_mcp_full_catalog')
  if (error || authorized !== true)
    return respond({ error: 'Acceso de administración con MFA requerido.' }, 403)
  const rate = await distributedRateLimit('mcp-seo-report:' + user.id, 12, 60)
  if (!rate.success) return respond({ error: 'Demasiadas consultas.' }, 429)
  const query = new URL(request.url).searchParams
  const days = query.get('days') ?? '28'
  const audit = query.get('audit') ?? 'false'
  if (!['28', '90'].includes(days) || !['true', 'false'].includes(audit)) {
    return respond({ error: 'Periodo o auditoría inválidos.' }, 400)
  }
  try {
    return respond({
      ok: true,
      data: await getSeoReport(
        db,
        days === '90' ? 90 : 28,
        audit === 'true',
        'summary',
        createAdminClient(),
      ),
    })
  } catch {
    return respond({ error: 'No se pudo completar el informe SEO.' }, 503)
  }
}
