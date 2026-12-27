import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'

import { loadProjectLeadOptions } from './lead-options'

describe('project lead options', () => {
  it('keeps leads after the first thousand available for searching', async () => {
    const rows = Array.from({ length: 1001 }, (_, index) => ({
      id: `lead-${index}`,
      name: 'Contacto',
      company: `Empresa ${index}`,
    }))
    const db = {
      from: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      range: vi.fn(async (start: number, end: number) => ({
        data: rows.slice(start, end + 1),
        error: null,
      })),
    }
    const options = await loadProjectLeadOptions(db as unknown as SupabaseClient)
    expect(options).toHaveLength(1001)
    expect(options.at(-1)?.company).toBe('Empresa 1000')
  })
})
