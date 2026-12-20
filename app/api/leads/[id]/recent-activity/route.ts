import { NextResponse } from 'next/server'
import { z } from 'zod'

import { getCurrentUser } from '@/lib/auth'
import { getLeadRecentActivity } from '@/lib/leads/queries'
import { scopedLogger } from '@/lib/logger'
import { can } from '@/lib/permissions'

const log = scopedLogger('leads.recent-activity')
const leadId = z.string().uuid()
const headers = { 'Cache-Control': 'private, no-store' }

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getCurrentUser()
  if (!auth.ok) return NextResponse.json({ error: 'No autenticado' }, { status: 401, headers })
  if (!can(auth.user.role, 'leads.read'))
    return NextResponse.json({ error: 'Sin permiso' }, { status: 403, headers })

  const parsed = leadId.safeParse((await params).id)
  if (!parsed.success)
    return NextResponse.json({ error: 'Lead no encontrado' }, { status: 404, headers })

  try {
    const interactions = await getLeadRecentActivity(parsed.data)
    if (!interactions)
      return NextResponse.json({ error: 'Lead no encontrado' }, { status: 404, headers })
    return NextResponse.json({ interactions }, { headers })
  } catch (error) {
    log.error({ err: error }, 'recent_activity_failed')
    return NextResponse.json({ error: 'No se pudo cargar la actividad' }, { status: 500, headers })
  }
}
