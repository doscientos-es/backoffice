import { describe, expect, it } from 'vitest'

import { assertFiscalIssuanceEnabled, FISCAL_ISSUANCE_ENABLED } from './fiscal-issuance-mode'

describe('Backoffice production issuance mode', () => {
  it('is disabled by default regardless of fiscal credentials', () => {
    expect(FISCAL_ISSUANCE_ENABLED).toBe(false)
    expect(() => assertFiscalIssuanceEnabled()).toThrow('La operativa de VERI*FACTU está desactivada')
  })
})
