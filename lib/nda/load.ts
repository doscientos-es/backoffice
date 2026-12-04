import {
  type HandwrittenSignature,
  HandwrittenSignatureSchema,
} from '@/lib/proposals/handwritten-signature'
import { createAdminClient } from '@/lib/supabase/admin'

import { type NdaDocument, buildNda } from './clauses'
import { loadCompanyParty } from './company-party'

export type LoadedNda = {
  id: string
  status: 'pending' | 'signed' | 'void'
  signedAt: string | null
  signedName: string | null
  signedRole: string | null
  signedIp: string | null
  signedSignature: HandwrittenSignature | null
  /** SHA-256 of the text the counterparty signed (or will sign). */
  documentHash: string | null
  document: NdaDocument
}

/**
 * Loads an NDA by its public token (service role). NDAs issued after the text
 * snapshot existed return the frozen document; older ones are rebuilt from the
 * default template and the current company settings.
 */
export async function loadNdaByToken(token: string): Promise<LoadedNda | null> {
  const admin = createAdminClient()
  const { data: nda } = await admin
    .from('lead_ndas')
    .select(
      'id, status, signed_at, signed_name, signed_role, signed_ip, signed_signature, signed_document_hash, document, document_hash, counterparty_name, counterparty_nif, counterparty_address, representative_name, purpose, confidentiality_years, effective_date',
    )
    .eq('portal_token', token)
    .is('deleted_at', null)
    .maybeSingle()
  if (!nda || nda.status === 'void') return null

  const document =
    (nda.document as NdaDocument | null) ??
    buildNda({
      disclosing: await loadCompanyParty(admin),
      counterparty: {
        name: nda.counterparty_name as string,
        nif: nda.counterparty_nif as string | null,
        address: nda.counterparty_address as string | null,
        representative: nda.representative_name as string | null,
      },
      purpose: nda.purpose as string,
      confidentialityYears: Number(nda.confidentiality_years),
      effectiveDate: nda.effective_date as string,
    })

  return {
    id: nda.id as string,
    status: nda.status as LoadedNda['status'],
    signedAt: (nda.signed_at as string | null) ?? null,
    signedName: (nda.signed_name as string | null) ?? null,
    signedRole: (nda.signed_role as string | null) ?? null,
    signedIp: (nda.signed_ip as string | null) ?? null,
    signedSignature: HandwrittenSignatureSchema.safeParse(nda.signed_signature).data ?? null,
    documentHash:
      (nda.signed_document_hash as string | null) ?? (nda.document_hash as string | null) ?? null,
    document,
  }
}
