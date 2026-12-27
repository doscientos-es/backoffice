'use server'

import { createHash } from 'node:crypto'

import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { z } from 'zod'

import type { NdaDocument } from '@/lib/nda/clauses'
import { hashNdaDocument } from '@/lib/nda/hash'
import { HandwrittenSignatureSchema } from '@/lib/proposals/handwritten-signature'
import { distributedRateLimit } from '@/lib/ratelimit'
import { PortalToken } from '@/lib/schemas/portal'
import { createAdminClient } from '@/lib/supabase/admin'

type ActionResult = { ok: true } | { ok: false; error: string }

const SignNdaInput = z.object({
  signer_name: z.string().trim().min(3, 'Escribe tu nombre completo').max(120),
  signer_role: z
    .string({
      error: (issue) =>
        issue.input === undefined ? 'Indica tu cargo o en calidad de qué firmas' : undefined,
    })
    .trim()
    .min(2, 'Indica tu cargo o en calidad de qué firmas')
    .max(120),
  accepts_terms: z.literal(true, { error: 'Debes aceptar el acuerdo' }),
  handwritten_signature: HandwrittenSignatureSchema.optional(),
})

/** Public: the counterparty signs the NDA (typed identity, optional handwritten mark, consent). */
export async function signNda(tokenInput: unknown, input: unknown): Promise<ActionResult> {
  const parsedToken = PortalToken.safeParse(tokenInput)
  if (!parsedToken.success) return { ok: false, error: 'Enlace no válido' }
  const parsed = SignNdaInput.safeParse(input)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos no válidos' }
  }
  const token = parsedToken.data
  const {
    signer_name: name,
    signer_role: role,
    handwritten_signature: handwrittenSignature,
  } = parsed.data

  const requestHeaders = await headers()
  const ip = requestHeaders.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
  const tokenKey = createHash('sha256').update(token).digest('hex').slice(0, 16)
  const limit = await distributedRateLimit(`nda-sign:${tokenKey}:${ip}`, 5, 600)
  if (!limit.success) return { ok: false, error: 'Demasiados intentos. Inténtalo más tarde.' }

  const admin = createAdminClient()
  const { data: current } = await admin
    .from('lead_ndas')
    .select('document, document_hash')
    .eq('portal_token', token)
    .eq('status', 'pending')
    .is('deleted_at', null)
    .maybeSingle()
  if (!current) return { ok: false, error: 'Este acuerdo ya está firmado o no está disponible' }

  // Sign the exact stored text: refuse if it no longer matches its issue-time fingerprint.
  let documentHash: string | null = null
  if (current.document) {
    documentHash = hashNdaDocument(current.document as NdaDocument)
    if (documentHash !== current.document_hash) {
      return { ok: false, error: 'No se pudo verificar el texto del acuerdo' }
    }
  }

  const { data, error } = await admin
    .from('lead_ndas')
    .update({
      status: 'signed',
      signed_at: new Date().toISOString(),
      signed_name: name,
      signed_role: role,
      signed_signature: handwrittenSignature ?? null,
      signed_ip: ip,
      signed_user_agent: requestHeaders.get('user-agent')?.slice(0, 300) ?? null,
      signed_document_hash: documentHash,
    })
    .eq('portal_token', token)
    .eq('status', 'pending')
    .is('deleted_at', null)
    .select('id, lead_id')
    .maybeSingle()
  if (error) return { ok: false, error: 'No se pudo registrar la firma' }
  if (!data) return { ok: false, error: 'Este acuerdo ya está firmado o no está disponible' }

  revalidatePath(`/p/nda/${token}`)
  revalidatePath(`/leads/${data.lead_id as string}/nda`)
  return { ok: true }
}
