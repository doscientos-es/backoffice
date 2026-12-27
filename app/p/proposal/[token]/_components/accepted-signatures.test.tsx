import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { AcceptedSignatures, type AcceptedSignaturesData } from './accepted-signatures'

const signatures: AcceptedSignaturesData = {
  client: {
    name: 'Cliente de prueba',
    role: 'Gerente',
    date: '2026-12-24T12:02:00Z',
    drawing: { version: 1, strokes: [[{ x: 125, y: 80 }]] },
  },
  provider: {
    name: 'Responsable de prueba',
    role: 'Director',
    date: '2026-12-22T09:10:00Z',
    drawing: { version: 1, strokes: [[{ x: 220, y: 60 }]] },
  },
}

describe('AcceptedSignatures', () => {
  it('displays the two recorded drawings and their respective dates', () => {
    const markup = renderToStaticMarkup(
      <AcceptedSignatures signatures={signatures} language="es" />,
    )
    expect(markup).toContain('Responsable de prueba')
    expect(markup).toContain('Cliente de prueba')
    expect(markup).toContain('M 220 60 h 0.01')
    expect(markup).toContain('M 125 80 h 0.01')
    expect(markup).toContain('9:10 UTC')
    expect(markup).toContain('12:02 UTC')
  })

  it('labels a later countersignature with its own date', () => {
    const markup = renderToStaticMarkup(
      <AcceptedSignatures
        signatures={{
          ...signatures,
          provider: { ...signatures.provider!, date: '2026-12-27T09:10:00Z' },
          countersigned: true,
        }}
        language="es"
      />,
    )
    expect(markup).toContain('Contrafirmada el')
    expect(markup).toContain('2026-12-27T09:10:00Z')
    expect(markup).toContain('2026-12-24T12:02:00Z')
    expect(markup).not.toContain('Emitida el')
  })

  it('keeps the typed client signature when there are no recorded drawings', () => {
    const markup = renderToStaticMarkup(
      <AcceptedSignatures
        signatures={{ client: { ...signatures.client, drawing: null }, provider: null }}
        language="es"
      />,
    )
    expect(markup).toContain('Cliente de prueba')
    expect(markup).toContain('Esta versión no tiene una firma de Doscientos registrada.')
    expect(markup).not.toContain('<svg')
  })
})
