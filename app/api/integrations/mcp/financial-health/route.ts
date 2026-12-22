import { createClient } from '@supabase/supabase-js'

import { publicEnv } from '@/lib/env'
import { getFinancialHealth, resolveFinancialHealthInput } from '@/lib/finance/health-query'
import { distributedRateLimit } from '@/lib/ratelimit'

export const dynamic = 'force-dynamic'
const respond = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })

/** The full OAuth catalog is exclusively for onboarded AAL2 owner/admin members. */
export async function GET(request: Request) {
  const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token) return respond({ error: 'Conecta el asistente con el backoffice.' }, 401)
  const db = createClient(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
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
  const rate = await distributedRateLimit(`mcp-financial-health:${user.id}`, 30, 60)
  if (!rate.success) return respond({ error: 'Demasiadas consultas.' }, 429)

  const query = new URL(request.url).searchParams
  let params: ReturnType<typeof resolveFinancialHealthInput>
  try {
    params = resolveFinancialHealthInput({
      from: query.get('from') ?? undefined,
      to: query.get('to') ?? undefined,
      months: query.has('months') ? Number(query.get('months')) : undefined,
      growth: query.has('growth') ? Number(query.get('growth')) : undefined,
    })
  } catch {
    return respond({ error: 'Rango, horizonte o crecimiento inválido.' }, 400)
  }
  try {
    return respond({ ok: true, data: await getFinancialHealth(db, params) })
  } catch {
    return respond({ error: 'No se pudo completar el informe financiero.' }, 503)
  }
}
