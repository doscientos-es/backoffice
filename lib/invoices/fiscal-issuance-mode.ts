/** Controls VERI*FACTU remittance and operations that depend on its ledger. */
export const FISCAL_ISSUANCE_ENABLED: boolean = false
export const FISCAL_ISSUANCE_DISABLED_MESSAGE = 'La operativa de VERI*FACTU está desactivada.'

export function assertFiscalIssuanceEnabled(): void {
  if (!FISCAL_ISSUANCE_ENABLED) throw new Error(FISCAL_ISSUANCE_DISABLED_MESSAGE)
}
