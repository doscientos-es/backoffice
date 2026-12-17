import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const { bulkMarkInvoicesPaid, capturedProps } = vi.hoisted(() => ({
  bulkMarkInvoicesPaid: vi.fn(),
  capturedProps: { current: null as unknown },
}))

vi.mock('./actions', () => ({ bulkMarkInvoicesPaid }))
vi.mock('@/components/layout/list-page', () => ({
  ListPage: (props: unknown) => {
    capturedProps.current = props
    return null
  },
}))

import type { ListPageProps } from '@/components/layout/list-page'

import { InvoicesList } from './invoices-list'

describe('InvoicesList', () => {
  it('runs the invoice bulk payment server action from the client boundary', async () => {
    bulkMarkInvoicesPaid.mockResolvedValue({ ok: true })

    render(<InvoicesList title="Facturas" empty="Sin facturas" columns={[]} rows={[]} />)

    const props = capturedProps.current as {
      bulkActions: Array<{ onAction: (ids: string[]) => Promise<void> }>
    }
    await props.bulkActions[0]?.onAction(['invoice-1'])

    expect(bulkMarkInvoicesPaid).toHaveBeenCalledWith({ ids: ['invoice-1'] })
  })
  it('keeps the invoice and client links separate on mobile', () => {
    render(<InvoicesList title="Facturas" empty="Sin facturas" columns={[]} rows={[]} />)
    const { mobileRow } = capturedProps.current as ListPageProps
    render(
      mobileRow?.({
        id: 'invoice-1',
        href: '/invoices/invoice-1',
        cells: {
          n: { content: 'F-001' },
          importe: { content: '90 €' },
          cliente: { content: <a href="/clients/client-1">Cliente de prueba</a> },
          estado: { content: 'Pendiente de cobro' },
        },
        rowActions: <button type="button">Más acciones</button>,
      }),
    )
    const card = within(screen.getByRole('article'))
    const invoice = card.getByRole('link', { name: 'F-001 90 €' })
    expect(invoice.getAttribute('href')).toBe('/invoices/invoice-1')
    expect(invoice.contains(card.getByRole('link', { name: 'Cliente de prueba' }))).toBe(false)
    expect(card.getByText('Pendiente de cobro')).toBeTruthy()
    expect(card.getByRole('button', { name: 'Más acciones' })).toBeTruthy()
  })
})
