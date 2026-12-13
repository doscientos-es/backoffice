// Keep the stored key for old sales, saved filters and analytics.
export const MENOS_LIOS_SALE_PRODUCT = 'abaco'

/** Products that can be selected when closing a sale. Services can stay unclassified. */
export const LEAD_SALE_PRODUCTS = [{ value: MENOS_LIOS_SALE_PRODUCT, label: 'Menos Líos' }] as const

export type LeadSaleProduct = (typeof LEAD_SALE_PRODUCTS)[number]['value']

export function parseLeadSaleProduct(value: unknown): LeadSaleProduct | null {
  return LEAD_SALE_PRODUCTS.find((product) => product.value === value)?.value ?? null
}

export function leadSaleProductLabel(value: unknown): string | null {
  return LEAD_SALE_PRODUCTS.find((product) => product.value === value)?.label ?? null
}
