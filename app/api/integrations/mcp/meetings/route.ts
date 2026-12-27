import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'

import { publicEnv } from '@/lib/env'
import { CalendarEventConflictError } from '@/lib/google/calendar'
import { McpMeetingError, McpMeetingInput, scheduleMcpMeeting } from '@/lib/leads/mcp-meetings'
import { distributedRateLimit } from '@/lib/ratelimit'

const respond = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })

async function readLimitedBody(request: Request): Promise<string | null> {
  const reader = request.body?.getReader()
  if (!reader) return ''
  const chunks: Uint8Array[] = []
  let size = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > 12_000) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  const decoder = new TextDecoder()
  return chunks.map((chunk) => decoder.decode(chunk, { stream: true })).join('') + decoder.decode()
}

export async function POST(request: Request) {
  const memberToken = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  if (!memberToken) return respond({ error: 'No autorizado.' }, 401)
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  const limit = await distributedRateLimit(`mcp-meetings:${ip}`, 30, 60)
  if (!limit.success) return respond({ error: 'Demasiadas solicitudes.' }, 429)
  const client = createClient(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${memberToken}` } },
    },
  )
  const {
    data: { user: actor },
    error: authError,
  } = await client.auth.getUser(memberToken)
  if (authError || !actor) return respond({ error: 'No autorizado.' }, 401)
  const { data: authorized, error } = await client.rpc('can_use_mcp_full_catalog')
  if (error || authorized !== true) return respond({ error: 'No autorizado.' }, 403)
  const body = await readLimitedBody(request)
  if (body === null) return respond({ error: 'Solicitud demasiado grande.' }, 413)
  let json: unknown
  try {
    json = JSON.parse(body)
  } catch {
    return respond({ error: 'JSON inválido.' }, 400)
  }
  const input = McpMeetingInput.safeParse(json)
  if (!input.success) return respond({ error: 'Datos de reunión inválidos.' }, 400)
  try {
    const data = await scheduleMcpMeeting(input.data, actor.id, client)
    return respond({ ok: true, data })
  } catch (err) {
    if (err instanceof McpMeetingError) return respond({ error: err.message }, err.status)
    if (err instanceof CalendarEventConflictError) return respond({ error: err.message }, 409)
    return respond({ error: 'No se pudo crear la reunión.' }, 502)
  }
}
