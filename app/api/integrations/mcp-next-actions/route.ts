import { createClient } from '@supabase/supabase-js'
import { z } from 'zod'

import type { MemberRole } from '@/lib/auth'
import { getNextActions } from '@/lib/dashboard/next-actions'
import { publicEnv } from '@/lib/env'
import { can, ROLE_PERMISSIONS } from '@/lib/permissions'
import { distributedRateLimit } from '@/lib/ratelimit'

const schema = z
  .object({
    memberId: z.string().uuid().optional(),
    memberName: z.string().trim().min(1).max(120).optional(),
    date: z.string().date().optional(),
    availableMinutes: z.number().int().min(1).max(480).optional(),
    limit: z.number().int().min(1).max(20).optional(),
    delegateTo: z.string().trim().min(1).max(120).optional(),
    includeBusiness: z.boolean().default(false),
  })
  .strict()
  .refine((value) => !(value.memberId && value.memberName), 'Provide only one member selector')

const respond = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
const fail = (error: string, status: number) => respond({ status: 'error', error }, status)

export async function POST(request: Request) {
  const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token) return fail('Conecta el asistente con el backoffice.', 401)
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
  if (authError || !user) return fail('Vuelve a conectar el asistente.', 401)
  const { data: row, error: memberError } = await db
    .from('team_members')
    .select('id,name,role,email,onboarded_at')
    .eq('id', user.id)
    .is('deleted_at', null)
    .maybeSingle()
  if (memberError) return fail('No se pudo verificar el acceso.', 503)
  if (!row?.onboarded_at || !Object.hasOwn(ROLE_PERMISSIONS, row.role))
    return fail('Cuenta no activa.', 403)
  const actor = {
    id: row.id as string,
    name: row.name as string,
    role: row.role as MemberRole,
    email: row.email as string,
  }
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return fail('Parámetros de consulta no válidos.', 400)
  const input = parsed.data
  const rate = await distributedRateLimit(`mcp-next-actions:${user.id}`, 12, 60)
  if (!rate.success) return fail('Demasiadas consultas; vuelve a intentarlo en breve.', 429)
  // Only a verified full-catalog administrator may inspect other members or business data.
  const access = await db.rpc('can_use_mcp_full_catalog')
  if (access.error) return fail('No se pudo verificar el acceso al catálogo.', 503)
  const includeBusiness =
    input.includeBusiness && access.data === true && can(actor.role, 'team.manage')
  const otherRequested = (input.memberId && input.memberId !== actor.id) || input.memberName
  if ((otherRequested || input.delegateTo) && !includeBusiness)
    return fail('Solo puedes consultar tus propias prioridades.', 403)
  let member: { id: string; name: string; role: MemberRole; email?: string } = actor
  if (otherRequested) {
    let query = db
      .from('team_members')
      .select('id,name,role')
      .is('deleted_at', null)
      .not('onboarded_at', 'is', null)
    if (input.memberId) query = query.eq('id', input.memberId)
    else if (input.memberName)
      query = query.ilike('name', `%${input.memberName.replace(/[\\%_]/g, '\\$&')}%`)
    const { data, error } = await query.limit(11)
    if (error) return fail('No se pudo localizar el miembro.', 503)
    if (data?.length !== 1)
      return respond({
        status: 'needs_member_selection',
        members: (data ?? []).slice(0, 10).map(({ id, name }) => ({ id, name })),
      })
    const selected = data[0]
    if (!selected || !Object.hasOwn(ROLE_PERMISSIONS, selected.role))
      return fail('Rol no válido.', 403)
    member = { id: selected.id, name: selected.name, role: selected.role as MemberRole }
  }
  try {
    return respond({
      status: 'ok',
      ...(await getNextActions(db, {
        ...input,
        actor,
        member,
        includeBusiness,
        authEmail: user.email_confirmed_at ? user.email : null,
      })),
    })
  } catch {
    return fail('No se pudieron preparar las prioridades.', 503)
  }
}
