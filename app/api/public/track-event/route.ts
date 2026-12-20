import { type NextRequest, NextResponse } from 'next/server'

import {
  clientIp,
  isLikelyBot,
  PublicTrackEventInput,
  recordConversionEvent,
} from '@/lib/integrations/conversion-events'
import { isAllowedLandingOrigin, landingCorsHeaders } from '@/lib/integrations/landing-cors'
import { distributedRateLimit } from '@/lib/ratelimit'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Eventos por IP y minuto. Generoso: una visita normal manda 2-4. */
const RATE_LIMIT = 60

/** Cortafuegos contra payloads absurdos enviados a mano. */
const MAX_BODY_BYTES = 4096

export function OPTIONS(request: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: landingCorsHeaders(request.headers.get('origin')),
  })
}

/**
 * POST /api/public/track-event
 *
 * Eventos intermedios de la landing (page_view, calculator_used, …). La landing
 * los manda con `navigator.sendBeacon` y cuerpo `text/plain` a propósito: es un
 * content-type de la lista segura de CORS, así que el navegador no dispara
 * preflight y la petición sale sin bloquear el hilo principal ni el render.
 *
 * Siempre responde 204: el cliente no lee la respuesta y un error de tracking
 * jamás debe verse en la landing. Los descartes (bot, origen, validación) se
 * cuentan como silencio, no como fallo.
 */
export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin')
  const cors = landingCorsHeaders(origin)
  const noop = new NextResponse(null, { status: 204, headers: cors })

  if (origin && !isAllowedLandingOrigin(origin)) return noop

  // Los crawlers no ejecutan JS, así que aquí solo llegan clientes fabricados.
  if (isLikelyBot(request.headers.get('user-agent'))) return noop

  const ip = clientIp(request)
  if (!(await distributedRateLimit(`public-track:${ip}`, RATE_LIMIT)).success) return noop

  const body = await request.text()
  if (!body || body.length > MAX_BODY_BYTES) return noop

  let raw: unknown
  try {
    raw = JSON.parse(body)
  } catch {
    return noop
  }

  const parsed = PublicTrackEventInput.safeParse(raw)
  if (!parsed.success) return noop

  await recordConversionEvent(parsed.data, {
    ip,
    userAgent: request.headers.get('user-agent'),
  })

  return noop
}
