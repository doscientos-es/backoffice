'use server'

import { z } from 'zod'

import { defineAction } from '@/lib/actions/define-action'
import { type NdaDocument, buildNda } from '@/lib/nda/clauses'
import { loadCompanyParty } from '@/lib/nda/company-party'
import { hashNdaDocument } from '@/lib/nda/hash'
import { loadLeadFiscalIdentity } from '@/lib/nda/lead-fiscal'
import { loadMemberSignature } from '@/lib/nda/member-signature'
import { createServerClient } from '@/lib/supabase/server'

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => value || null)

const CreateNdaInput = z.object({
  leadId: z.string().uuid(),
  counterpartyName: z.string().trim().min(2, 'Indica el nombre de la empresa o persona').max(160),
  counterpartyNif: optionalText(32),
  counterpartyAddress: optionalText(300),
  representativeName: optionalText(120),
  representativeRole: optionalText(120),
  purpose: z.string().trim().min(5, 'Describe la finalidad del acuerdo').max(500),
  confidentialityYears: z.coerce.number().int().min(1).max(10),
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha no válida'),
  clauses: z
    .array(
      z.object({
        title: z.string().trim().min(2, 'Cada cláusula necesita un título').max(120),
        body: z.string().trim().min(5, 'Cada cláusula necesita texto').max(4000),
      }),
    )
    .min(1, 'El NDA necesita al menos una cláusula')
    .max(40)
    .optional(),
})

export const createNda = defineAction<typeof CreateNdaInput, { token: string }>({
  name: 'leads.nda.create',
  schema: CreateNdaInput,
  roles: ['owner', 'admin', 'member'],
  revalidate: (_payload, input) => [`/leads/${input.leadId}/nda`],
  handler: async (input, { user }) => {
    const supabase = await createServerClient()
    // Fiscal data we already hold is the source of truth; the form only asks for what is missing.
    const [fiscal, company] = await Promise.all([
      loadLeadFiscalIdentity(supabase, input.leadId),
      loadCompanyParty(supabase),
    ])
    const counterpartyNif = input.counterpartyNif ?? fiscal?.nif ?? null
    const counterpartyAddress = input.counterpartyAddress ?? fiscal?.address ?? null

    // The rendered text is frozen with the NDA: it is what the counterparty will sign.
    const document: NdaDocument = {
      ...buildNda({
        disclosing: company,
        counterparty: {
          name: input.counterpartyName,
          nif: counterpartyNif,
          address: counterpartyAddress,
          representative: input.representativeName,
          representativeRole: input.representativeRole,
        },
        purpose: input.purpose,
        confidentialityYears: input.confidentialityYears,
        effectiveDate: input.effectiveDate,
        clauses: input.clauses,
      }),
      issuer: {
        name: user.name,
        role: user.jobTitle,
        issuedAt: new Date().toISOString(),
        drawing: await loadMemberSignature(supabase, user.id),
      },
    }

    const { data, error } = await supabase
      .from('lead_ndas')
      .insert({
        lead_id: input.leadId,
        counterparty_name: input.counterpartyName,
        counterparty_nif: counterpartyNif,
        counterparty_address: counterpartyAddress,
        representative_name: input.representativeName,
        purpose: input.purpose,
        confidentiality_years: input.confidentialityYears,
        effective_date: input.effectiveDate,
        document,
        document_hash: hashNdaDocument(document),
        created_by: user.id,
      })
      .select('portal_token')
      .single()
    if (error || !data) throw new Error(error?.message ?? 'No se pudo crear el NDA')
    return { token: data.portal_token as string }
  },
})

const VoidNdaInput = z.object({ id: z.string().uuid(), leadId: z.string().uuid() })

/** Voids a pending NDA so its public link stops working. Signed NDAs stay. */
export const voidNda = defineAction({
  name: 'leads.nda.void',
  schema: VoidNdaInput,
  roles: ['owner', 'admin', 'member'],
  revalidate: (_payload, input) => [`/leads/${input.leadId}/nda`],
  handler: async (input) => {
    const supabase = await createServerClient()
    const { data, error } = await supabase
      .from('lead_ndas')
      .update({ status: 'void' })
      .eq('id', input.id)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle()
    if (error) throw new Error(error.message)
    if (!data) throw new Error('Solo se pueden anular NDAs pendientes de firma')
  },
})
