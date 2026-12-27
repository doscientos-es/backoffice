export type ProjectLeadOption = {
  id: string
  name: string
  company?: string | null
  email?: string | null
  phone?: string | null
  alias?: string | null
}
import type { SupabaseClient } from '@supabase/supabase-js'

/** Load every authorized lead, including homonyms beyond Supabase's first page. */
export async function loadProjectLeadOptions(
  supabase: SupabaseClient,
): Promise<ProjectLeadOption[]> {
  const rows = new Map<string, ProjectLeadOption>()
  const pageSize = 500
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from('leads')
      .select('id, name, company, email, phone, alias')
      .is('deleted_at', null)
      .order('name')
      .order('id')
      .range(offset, offset + pageSize - 1)
    if (error) throw new Error('No se pudieron cargar los leads del proyecto.')
    const page = (data ?? []) as ProjectLeadOption[]
    for (const lead of page) rows.set(lead.id, lead)
    if (page.length < pageSize) return [...rows.values()]
  }
}
