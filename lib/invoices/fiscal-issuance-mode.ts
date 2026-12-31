/** Backoffice prepares internal drafts; fiscal issuance is handled externally.
 * Re-enabling requires a coordinated, reviewed database migration and deployment.
 */
export const FISCAL_ISSUANCE_ENABLED: boolean = false
export const FISCAL_ISSUANCE_DISABLED_MESSAGE =
  'Emisión fiscal desactivada. La gestoría debe emitir la factura fuera del Backoffice.'

export function assertFiscalIssuanceEnabled(): void {
  if (!FISCAL_ISSUANCE_ENABLED) throw new Error(FISCAL_ISSUANCE_DISABLED_MESSAGE)
}
