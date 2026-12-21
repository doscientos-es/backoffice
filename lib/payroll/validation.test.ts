import { describe, expect, it } from 'vitest'

import { isPayrollPdf, PayrollDocument, PayrollIban, PayrollTerms } from './validation'
describe('payroll inputs', () => {
  it('distinguishes known gross from unconfirmed employer cost; rejects invalid net and missing gross', () => {
    expect(
      PayrollTerms.safeParse({ effectiveMonth: '2026-12-01', gross: '1000', net: '800', cost: '' })
        .success,
    ).toBe(true)
    expect(
      PayrollTerms.safeParse({ effectiveMonth: '2026-12-01', gross: 1000, net: 1100 }).success,
    ).toBe(false)
    expect(
      PayrollTerms.safeParse({ effectiveMonth: '2026-12-01', gross: 1000, cost: 900 }).success,
    ).toBe(false)
    expect(PayrollTerms.safeParse({ effectiveMonth: '2026-12-01', gross: null }).success).toBe(
      false,
    )
    expect(PayrollTerms.safeParse({ effectiveMonth: '2026-12-02', gross: 1000 }).success).toBe(
      false,
    )
  })
  it('rejects link without actual cost and invalid IBAN', () => {
    expect(
      PayrollDocument.safeParse({
        period: '2026-12-01',
        gross: 1000,
        net: 800,
        expenseId: '00000000-0000-0000-0000-000000000001',
      }).success,
    ).toBe(false)
    expect(PayrollIban.safeParse('not an iban').success).toBe(false)
  })
  it('requires a PDF signature and content type', async () => {
    expect(
      await isPayrollPdf(new File(['%PDF-fake'], 'test.pdf', { type: 'application/pdf' })),
    ).toBe(true)
    expect(await isPayrollPdf(new File(['no pdf'], 'test.pdf', { type: 'application/pdf' }))).toBe(
      false,
    )
  })
})
