import { formatAddress } from '@/lib/address'
import type { createServerClient } from '@/lib/supabase/server'

type Supabase = Awaited<ReturnType<typeof createServerClient>>

export type LeadFiscalIdentity = {
  name: string
  nif: string | null
  address: string | null
  contactPerson: string | null
}

/** Fiscal data already stored in the active billing record (client) of a lead, if any. */
export async function loadLeadFiscalIdentity(
  supabase: Supabase,
  leadId: string,
): Promise<LeadFiscalIdentity | null> {
  const { data } = await supabase
    .from('clients')
    .select(
      'name, nif, contact_person, billing_address_street, billing_address_zip, billing_address_city, billing_address_province, billing_address_country',
    )
    .eq('lead_id', leadId)
    .is('deleted_at', null)
    .maybeSingle()
  if (!data) return null

  const address = formatAddress({
    street: data.billing_address_street,
    zip: data.billing_address_zip,
    city: data.billing_address_city,
    province: data.billing_address_province,
    country: data.billing_address_country,
  })
  return {
    name: data.name as string,
    nif: (data.nif as string | null)?.trim() || null,
    address: address || null,
    contactPerson: (data.contact_person as string | null)?.trim() || null,
  }
}
