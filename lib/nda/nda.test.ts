import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'

import { buildNda } from './clauses'
import { hashNdaDocument } from './hash'
import { loadLeadFiscalIdentity } from './lead-fiscal'
import { renderNdaPdf } from './pdf'

const data = {
  disclosing: {
    name: 'Doscientos S.L.',
    nif: 'B12345678',
    address: 'Calle Mayor 1\n08001 Barcelona',
  },
  counterparty: { name: 'Acme S.A.', nif: 'A87654321', representative: 'José Antonio Gómez' },
  purpose: 'Evaluar una colaboración',
  confidentialityYears: 3,
  effectiveDate: '2026-10-27',
}

function fakeSupabase(row: Record<string, unknown> | null) {
  const query = {
    select: () => query,
    eq: () => query,
    is: () => query,
    maybeSingle: () => Promise.resolve({ data: row }),
  }
  return { from: () => query } as unknown as Parameters<typeof loadLeadFiscalIdentity>[0]
}

describe('loadLeadFiscalIdentity', () => {
  it('returns null when the lead has no billing record', async () => {
    expect(await loadLeadFiscalIdentity(fakeSupabase(null), 'lead')).toBeNull()
  })

  it('builds NIF and address from the stored billing data', async () => {
    const fiscal = await loadLeadFiscalIdentity(
      fakeSupabase({
        name: 'Acme S.A.',
        nif: ' A87654321 ',
        contact_person: null,
        billing_address_street: 'Calle Mayor 1',
        billing_address_zip: '08001',
        billing_address_city: 'Barcelona',
        billing_address_province: 'Barcelona',
        billing_address_country: 'ES',
      }),
      'lead',
    )
    expect(fiscal).toEqual({
      name: 'Acme S.A.',
      nif: 'A87654321',
      address: 'Calle Mayor 1\n08001 Barcelona\nBarcelona',
      contactPerson: null,
    })
  })

  it('leaves missing fiscal fields as null so the form asks for them', async () => {
    const fiscal = await loadLeadFiscalIdentity(
      fakeSupabase({ name: 'Acme S.A.', nif: '', billing_address_country: 'ES' }),
      'lead',
    )
    expect(fiscal?.nif).toBeNull()
    expect(fiscal?.address).toBeNull()
  })
})

describe('NDA', () => {
  it('fills the lead data into the fixed template', () => {
    const nda = buildNda(data)
    expect(nda.intro[0]).toContain('Acme S.A.')
    expect(nda.intro[0]).toContain('representada por José Antonio Gómez')
    expect(nda.intro[0]).toContain('27 de octubre de 2026')
    expect(nda.clauses[0]?.body).toContain('Evaluar una colaboración')
    expect(nda.clauses.find((c) => c.title.includes('Duración'))?.body).toContain('3 años')
    expect(JSON.stringify(nda)).not.toContain('{{')
  })

  it('numbers custom clauses and keeps unknown placeholders visible', () => {
    const nda = buildNda({
      ...data,
      clauses: [
        { title: 'Uno', body: 'Finalidad: {{finalidad}}.' },
        { title: 'Dos', body: 'Valor {{desconocido}}' },
      ],
    })
    expect(nda.clauses.map((c) => c.title)).toEqual(['1. Uno', '2. Dos'])
    expect(nda.clauses[0]?.body).toBe('Finalidad: Evaluar una colaboración.')
    expect(nda.clauses[1]?.body).toContain('{{desconocido}}')
  })

  it('hashes the document independently of key order', () => {
    const nda = buildNda(data)
    const reordered = JSON.parse(
      JSON.stringify({ clauses: nda.clauses, intro: nda.intro, title: nda.title }),
    )
    expect(hashNdaDocument(reordered)).toBe(hashNdaDocument(nda))
    expect(hashNdaDocument({ ...nda, intro: ['otro'] })).not.toBe(hashNdaDocument(nda))
  })

  it('prints the handwritten signatures of both parties', async () => {
    const drawing = {
      version: 1 as const,
      strokes: [
        [
          { x: 100, y: 150 },
          { x: 200, y: 90 },
          { x: 300, y: 160 },
        ],
      ],
    }
    const nda = {
      ...buildNda(data),
      issuer: { name: 'Pol', role: 'CEO', issuedAt: '2026-10-27T09:00:00Z', drawing },
    }
    const withInk = await renderNdaPdf(nda, {
      name: 'José Gómez',
      signedAt: '2026-10-28T10:00:00Z',
      drawing,
    })
    const withoutInk = await renderNdaPdf(buildNda(data), null)
    expect(withInk.length).toBeGreaterThan(withoutInk.length)
    expect((await PDFDocument.load(withInk)).getPageCount()).toBeGreaterThanOrEqual(1)
  })

  it('draws characters the standard font cannot encode without failing', async () => {
    const nda = buildNda({ ...data, counterparty: { name: 'Zażółć Łódź', nif: 'X1' } })
    const bytes = await renderNdaPdf(nda, {
      name: 'Łukasz Żak',
      role: 'Administrador',
      signedAt: '2026-10-28T23:30:00Z',
      documentHash: hashNdaDocument(nda),
    })
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThanOrEqual(1)
  })

  it('embeds a signing QR only in the pending PDF', async () => {
    const nda = buildNda(data)
    const url = 'https://firma.example.test/p/nda/synthetic'
    const pending = await renderNdaPdf(nda, null, null, url)
    const plainPending = await renderNdaPdf(nda, null)
    expect(pending.length).toBeGreaterThan(plainPending.length + 500)
    const signature = { name: 'Persona ficticia', signedAt: '2026-12-06T10:00:00Z' }
    const signed = await renderNdaPdf(nda, signature, null, url)
    const signedWithoutUrl = await renderNdaPdf(nda, signature)
    expect(signed.length).toBe(signedWithoutUrl.length)
  })

  it('renders a multi-page-safe PDF, signed or not', async () => {
    const nda = buildNda(data)
    for (const signature of [
      null,
      { name: 'José Antonio Gómez', signedAt: '2026-10-28T10:00:00Z' },
    ]) {
      const bytes = await renderNdaPdf(nda, signature)
      const pdf = await PDFDocument.load(bytes)
      expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1)
    }
  })
})
