import { describe, expect, it } from 'vitest'

import { documentSize, sizeTotals } from './list-size'

describe('document size totals', () => {
  it('adds original bytes once before rounding or converting units', () => {
    expect(sizeTotals([{ size_bytes: '768' }, { size_bytes: 256 }], true)).toEqual([
      { label: 'Total filtrado', values: { tamano: '1 KB' } },
    ])
    expect(documentSize(1.5 * 1024 ** 2)).toBe('1,5 MB')
  })
  it('distinguishes an empty file from missing data or failed projections', () => {
    expect(documentSize(null)).toBe('—')
    expect(documentSize(0)).toBe('0 B')
    expect(sizeTotals(null, false)[0]?.values.tamano).toBe('—')
    expect(sizeTotals([{ size_bytes: null }, { size_bytes: 10 }], false)[0]).toEqual({
      label: 'Tamaño conocido',
      values: { tamano: '10 B' },
    })
  })
})
