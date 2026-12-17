import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./actions', () => ({
  acceptProposal: vi.fn(),
  rejectProposal: vi.fn(),
  trackSignIntent: vi.fn(async () => undefined),
}))

import { acceptProposal, trackSignIntent } from './actions'
import { ProposalActions } from './proposal-actions'

const accept = vi.mocked(acceptProposal)
const signIntent = vi.mocked(trackSignIntent)
const props = {
  token: '12345678-1234-4123-8123-123456789abc',
  documentRevision: 2,
  clientCapacity: 'business' as const,
  needsFiscal: false,
  signerPrefill: 'Ana Gómez',
  legalTerms: '1. Condiciones de contratación',
  fiscalPrefill: {
    name: '',
    nif: '',
    billing_address: '',
    contact_person: '',
    email: '',
    phone: '',
  },
}

describe('ProposalActions', () => {
  beforeEach(() => {
    accept.mockReset()
    accept.mockResolvedValue({ ok: true })
    signIntent.mockClear()
  })

  it('reviews the commercial summary, preserves typed details and keeps the annex in one drawer', async () => {
    render(
      <div data-proposal-response>
        <ProposalActions
          {...props}
          review={{
            title: 'Portal de prova',
            number: 'P-DEMO-1',
            total: '1.210 €',
            totalLabel: 'Importe inicial con IVA',
            validUntil: '28 dic 2026',
            deposit: '363 €',
            recurringCharges: [{ label: 'Al mes', amount: '29,00 €' }],
            floatingTotal: '1.000 €',
            floatingTotalLabel: 'Inversión sin IVA',
          }}
        />
      </div>,
    )

    const shortcut = screen.getAllByRole('button', { name: 'Revisa y firma' }).at(-1)!
    fireEvent.click(shortcut)
    let dialog = screen.getByRole('dialog', { name: 'Revisa y firma' })
    expect(within(dialog).getByText('Portal de prova')).toBeDefined()
    expect(within(dialog).getByText('363 €')).toBeDefined()
    expect(accept).not.toHaveBeenCalled()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Añadir firma' }))
    dialog = screen.getByRole('dialog', { name: 'Firma y aceptación' })
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Nombre completo/i }), {
      target: { value: 'Nom de prova' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ver propuesta' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    fireEvent.click(screen.getAllByRole('button', { name: 'Revisa y firma' })[0]!)
    fireEvent.click(screen.getByRole('button', { name: 'Añadir firma' }))
    fireEvent.click(screen.getByRole('button', { name: 'Leer el anexo contractual completo' }))
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Volver a la firma' }))
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: /Nombre completo/i }).value).toBe(
      'Nom de prova',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Firmar y aceptar propuesta' }))

    await waitFor(() => expect(accept).toHaveBeenCalledOnce())
    expect(accept.mock.calls[0]?.[1]).toMatchObject({
      signer_name: 'Nom de prova',
      accepts_terms: true,
    })
    expect(accept.mock.calls[0]?.[1]).not.toHaveProperty('handwritten_signature')
    expect(
      await screen.findByRole('link', { name: 'Descargar la propuesta firmada' }),
    ).toBeDefined()
  })

  it.each([false, true])(
    'shows the recurring price at the final consumer action (drawing: %s)',
    (draw) => {
      render(
        <ProposalActions
          {...props}
          clientCapacity="consumer"
          review={{
            title: 'Manteniment de prova',
            number: 'P-DEMO-2',
            total: '0,00 €',
            totalLabel: 'Importe inicial con IVA',
            recurringCharges: [{ label: 'Al mes', amount: '29,00 €' }],
            hasPaymentObligation: true,
            floatingTotal: '0,00 €',
            floatingTotalLabel: 'Inversión sin IVA',
          }}
        />,
      )
      fireEvent.click(screen.getAllByRole('button', { name: 'Revisa y firma' })[0]!)
      const review = screen.getByRole('dialog', { name: 'Revisa y firma' })
      expect(within(review).getByText('29,00 €')).toBeDefined()
      fireEvent.click(within(review).getByRole('button', { name: 'Añadir firma' }))
      if (draw) {
        fireEvent.click(screen.getByRole('checkbox', { name: /Acepto la propuesta/i }))
        fireEvent.click(screen.getByRole('button', { name: 'Dibujar firma' }))
        expect(screen.getByRole('dialog', { name: 'Dibujar firma' })).toBeDefined()
      }
      const button = screen.getByRole('button', { name: 'Firmar con obligación de pago' })
      const price = document.getElementById(button.getAttribute('aria-describedby') ?? '')
      expect(price?.textContent).toContain('Precio con IVA')
      expect(price?.textContent).toContain('Inicial:0,00 €')
      expect(price?.textContent).toContain('Al mes:29,00 €')
      expect(accept).not.toHaveBeenCalled()
    },
  )

  it('does not confirm or lose the draft when the acceptance request cannot be confirmed', async () => {
    accept.mockRejectedValueOnce(new Error('offline'))
    render(<ProposalActions {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Firmar y aceptar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Firmar y aceptar propuesta' }))

    expect(await screen.findByText(/No se ha podido confirmar la respuesta/)).toBeDefined()
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: /Nombre completo/i }).value).toBe(
      'Ana Gómez',
    )
    expect(screen.queryByRole('link', { name: 'Descargar la propuesta firmada' })).toBeNull()
  })

  it('tells the team when the signature form is opened', () => {
    render(<ProposalActions {...props} />)

    fireEvent.click(screen.getByRole('button', { name: 'Firmar y aceptar' }))

    expect(signIntent).toHaveBeenCalledWith(props.token)
  })

  it('requires an explicit electronic signature before accepting a proposal', async () => {
    render(<ProposalActions {...props} />)

    fireEvent.click(screen.getByRole('button', { name: 'Firmar y aceptar' }))
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.getByText(/Esta propuesta es para una empresa o profesional/)).toBeDefined()
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.getByText(/Al firmar, confirmo que puedo representar al cliente/)).toBeDefined()
    const form = screen.getByRole('textbox', { name: /Nombre completo/i }).closest('form')!
    fireEvent.submit(form)
    expect(accept).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Firmar y aceptar propuesta' }))

    await waitFor(() =>
      expect(accept).toHaveBeenCalledWith(
        props.token,
        {
          signer_name: 'Ana Gómez',
          signer_role: undefined,
          accepts_terms: true,
          client_capacity: 'business',
          consumer_early_start: false,
        },
        undefined,
        2,
        'es',
      ),
    )
    expect(await screen.findByText('Propuesta firmada y aceptada. Gracias.')).toBeDefined()
    expect(
      screen.getByRole('link', { name: 'Descargar la propuesta firmada' }).getAttribute('href'),
    ).toBe(`/p/proposal/${props.token}/pdf?lang=es`)
    expect(screen.getByRole('link', { name: 'Ver los siguientes pasos' })).toBeDefined()
  })

  it.each([false, true])('accepts after drawing (cleared: %s)', async (cleared) => {
    render(<ProposalActions {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Firmar y aceptar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Dibujar firma' }))
    const drawStep = screen.getByRole('dialog', { name: 'Dibujar firma' })
    expect(within(drawStep).queryByRole('textbox')).toBeNull()
    const pad = within(drawStep).getByRole('group', { name: 'Firma manuscrita' })
    vi.spyOn(pad, 'getBoundingClientRect').mockReturnValue({
      left: 10,
      top: 20,
      width: 300,
      height: 120,
      right: 310,
      bottom: 140,
      x: 10,
      y: 20,
      toJSON: () => ({}),
    })
    fireEvent.pointerDown(pad, { pointerId: 1, pointerType: 'touch', clientX: 40, clientY: 40 })
    fireEvent.pointerUp(pad, { pointerId: 1, pointerType: 'touch', clientX: 70, clientY: 60 })
    if (cleared) {
      fireEvent.click(screen.getByRole('button', { name: 'Borrar firma' }))
      expect(
        screen.getByRole<HTMLButtonElement>('button', { name: 'Firmar y aceptar propuesta' })
          .disabled,
      ).toBe(true)
      fireEvent.click(screen.getByRole('button', { name: 'Volver a los datos' }))
    }
    fireEvent.click(screen.getByRole('button', { name: 'Firmar y aceptar propuesta' }))

    await waitFor(() => expect(accept).toHaveBeenCalledTimes(1))
    const sent = accept.mock.calls[0]?.[1]
    if (cleared) expect(sent).not.toHaveProperty('handwritten_signature')
    else
      expect(sent).toHaveProperty('handwritten_signature', {
        version: 1,
        strokes: [
          [
            { x: 60, y: 40 },
            { x: 120, y: 80 },
          ],
        ],
      })
  })

  it.each([false, true])(
    'records a consumer early-start request only when checked: %s',
    async (early) => {
      render(<ProposalActions {...props} clientCapacity="consumer" />)

      fireEvent.click(screen.getByRole('button', { name: 'Firmar y aceptar' }))
      expect(screen.queryByRole('radio')).toBeNull()
      const [earlyStart, terms] = screen.getAllByRole('checkbox')
      if (early) fireEvent.click(earlyStart as HTMLElement)
      fireEvent.click(terms as HTMLElement)
      fireEvent.click(screen.getByRole('button', { name: 'Firmar y aceptar propuesta' }))

      await waitFor(() =>
        expect(accept).toHaveBeenCalledWith(
          props.token,
          expect.objectContaining({ client_capacity: 'consumer', consumer_early_start: early }),
          undefined,
          2,
          'es',
        ),
      )
    },
  )

  it('keeps the explicit consumer declaration separate from early start', async () => {
    render(<ProposalActions {...props} clientCapacity="consumer" />)
    fireEvent.click(screen.getByRole('button', { name: 'Firmar y aceptar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Firmar y aceptar propuesta' }))
    expect(await screen.findByText(/Debes aceptar las condiciones/)).toBeDefined()
    expect(accept).not.toHaveBeenCalled()
  })

  it('lets the signer review the full contractual annex before accepting', () => {
    render(<ProposalActions {...props} />)

    fireEvent.click(screen.getByRole('button', { name: 'Firmar y aceptar' }))
    expect(screen.queryByRole('link', { name: 'Descargar la propuesta en PDF' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Leer el anexo contractual completo' }))

    expect(screen.getByRole('dialog').textContent).toContain('Condiciones de contratación')
    expect(screen.getByRole('link', { name: 'Descargar la propuesta en PDF' })).toBeDefined()
  })

  it('requires the client capacity to be selected', async () => {
    render(<ProposalActions {...props} clientCapacity={null} />)

    fireEvent.click(screen.getByRole('button', { name: 'Firmar y aceptar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Firmar y aceptar propuesta' }))

    expect(
      await screen.findByText('Indica si contratas como empresa/profesional o como consumidor.'),
    ).toBeDefined()
    expect(accept).not.toHaveBeenCalled()
  })

  it('preserves the consumer selection on proposals without a configured capacity', async () => {
    render(<ProposalActions {...props} clientCapacity={null} />)
    fireEvent.click(screen.getByRole('button', { name: 'Firmar y aceptar' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Particular (consumidor)' }))
    fireEvent.click(screen.getAllByRole('checkbox')[1] as HTMLElement)
    fireEvent.click(screen.getByRole('button', { name: 'Firmar y aceptar propuesta' }))
    await waitFor(() =>
      expect(accept).toHaveBeenCalledWith(
        props.token,
        expect.objectContaining({ client_capacity: 'consumer', consumer_early_start: false }),
        undefined,
        2,
        'es',
      ),
    )
  })
})
