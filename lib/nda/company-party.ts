import type { SupabaseClient } from '@supabase/supabase-js'

import { formatAddress } from '@/lib/address'

type Supabase = Pick<SupabaseClient, 'from'>

export type CompanyParty = { name: string; nif: string | null; address: string | null }

/** Doscientos' own fiscal identity, from Ajustes → Empresa. */
export async function loadCompanyParty(supabase: Supabase): Promise<CompanyParty> {
  const { data } = await supabase
    .from('settings')
    .select(
      'company_name, company_nif, company_address_street, company_address_zip, company_address_city, company_address_province, company_address_country',
    )
    .eq('id', 1)
    .maybeSingle()
  if (!data) return { name: 'doscientos', nif: null, address: null }
  return {
    name: (data.company_name as string | null) || 'doscientos',
    nif: (data.company_nif as string | null) ?? null,
    address:
      formatAddress({
        street: data.company_address_street,
        zip: data.company_address_zip,
        city: data.company_address_city,
        province: data.company_address_province,
        country: data.company_address_country,
      }) || null,
  }
}
