import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  capturedListPageProps,
  getVerifactuOperationalHealth,
  listInvoiceClientOptions,
  listInvoices,
  requireUser,
} = vi.hoisted(() => ({
  capturedListPageProps: { current: null as unknown },
  getVerifactuOperationalHealth: vi.fn(),
  listInvoiceClientOptions: vi.fn(),
  listInvoices: vi.fn(),
  requireUser: vi.fn(),
}))

vi.mock('./invoices-list', () => ({
  InvoicesList: (props: unknown) => {
    capturedListPageProps.current = props
    return null
  },
}))
vi.mock('@/lib/auth', () => ({ requireUser }))
vi.mock('@/lib/invoices/queries', () => ({ listInvoices, listInvoiceClientOptions }))
vi.mock('@/lib/verifactu/health', () => ({ getVerifactuOperationalHealth }))

import InvoicesPage from './page'

function findEventHandlers(node: ReactNode): string[] {
  if (Array.isArray(node)) return node.flatMap(findEventHandlers)
  if (!isValidElement(node)) return []

  return Object.entries(node.props as Record<string, unknown>).flatMap(([name, value]) => {
    const ownHandler = /^on[A-Z]/.test(name) && typeof value === 'function' ? [name] : []
    return [...ownHandler, ...(name === 'children' ? findEventHandlers(value as ReactNode) : [])]
  })
}

describe('InvoicesPage', () => {
  beforeEach(() => {
    listInvoiceClientOptions.mockResolvedValue({ options: [], unavailable: false })
  })

  it('only passes serializable invoice cells to the client list', async () => {
    requireUser.mockResolvedValue({ id: 'user-1', role: 'owner' })
    listInvoices.mockResolvedValue({
      data: [
        {
          id: 'invoice-1',
          client_id: 'client-1',
          lead_id: 'lead-1',
          full_number: 'A-000001',
          idfact: null,
          concepts: ['Mantenimiento'],
          status: 'issued',
          verifactu_status: 'pending',
          total: 121,
          issue_date: '2026-09-01',
          due_date: null,
          client_name: 'Cliente de prueba',
        },
      ],
      count: 1,
      stats: {
        pendingTotal: 121,
        pendingCount: 1,
        overdueTotal: 0,
        overdueCount: 0,
        paidMonthTotal: 0,
        verifactuKoCount: 0,
      },
      error: null,
    })
    getVerifactuOperationalHealth.mockResolvedValue({
      queueAvailable: true,
      pending: 0,
      retrying: 0,
      blocked: 0,
      diagnostic: { status: 'passed', ranAt: null },
      certificate: { status: 'ok', expiresAt: null, daysRemaining: null },
    })

    renderToStaticMarkup(await InvoicesPage({ searchParams: Promise.resolve({}) }))

    expect(listInvoices).toHaveBeenLastCalledWith(
      expect.objectContaining({ sort: 'created_at', dir: 'desc' }),
    )

    const props = capturedListPageProps.current as {
      rows: Array<{ cells: Record<string, { content: ReactNode }> }>
      columns: Array<{ key: string }>
      filters: Array<{ key: string }>
      searchPlaceholder: string
    }
    const visibleKeys = ['n', 'cliente', 'conceptos', 'estado', 'verifactu', 'importe', 'emision']
    expect(props.columns.map((column) => column.key)).toEqual(visibleKeys)
    expect(props.filters.map((filter) => filter.key)).toContain('origin')
    expect(props.searchPlaceholder).toContain('IDFACT')
    expect(props.rows).toHaveLength(1)
    expect(Object.keys(props.rows[0]?.cells ?? {})).toEqual(visibleKeys)
    expect(
      findEventHandlers(Object.values(props.rows[0]?.cells ?? {}).map((cell) => cell.content)),
    ).toEqual([])
  })

  it('does not render the synthetic AEAT diagnostic card in the summary', async () => {
    requireUser.mockResolvedValue({ id: 'user-1', role: 'owner' })
    listInvoices.mockResolvedValue({
      data: [],
      count: 0,
      stats: {
        pendingTotal: 0,
        pendingCount: 0,
        overdueTotal: 0,
        overdueCount: 0,
        paidMonthTotal: 0,
        verifactuKoCount: 0,
      },
      error: null,
    })
    getVerifactuOperationalHealth.mockResolvedValue({
      queueAvailable: true,
      pending: 0,
      retrying: 0,
      blocked: 0,
      diagnostic: { status: 'passed', ranAt: null },
      certificate: { status: 'ok', expiresAt: null, daysRemaining: null },
    })

    await InvoicesPage({ searchParams: Promise.resolve({}) })

    const props = capturedListPageProps.current as { summary: ReactElement }
    const summaryMarkup = renderToStaticMarkup(props.summary)
    expect(summaryMarkup).not.toContain('Diagnóstico AEAT')
    expect(summaryMarkup).not.toContain('Suite sintética obligatoria')
    expect(summaryMarkup).not.toContain('Vigente')
  })

  it('offers clients without invoices and filters by ID from the URL', async () => {
    const clientId = 'c3aa9ba7-8538-456a-8f21-c5c18cc14e47'
    requireUser.mockResolvedValue({ id: 'user-test', role: 'owner' })
    listInvoiceClientOptions.mockResolvedValue({
      options: [{ value: clientId, label: 'Cliente sin facturas' }],
      unavailable: false,
    })
    listInvoices.mockResolvedValue({
      data: [],
      count: 0,
      stats: {
        pendingTotal: 0,
        pendingCount: 0,
        overdueTotal: 0,
        overdueCount: 0,
        paidMonthTotal: 0,
        verifactuKoCount: 0,
      },
      error: null,
    })
    getVerifactuOperationalHealth.mockResolvedValue({
      queueAvailable: true,
      pending: 0,
      retrying: 0,
      blocked: 0,
      certificate: { status: 'ok', expiresAt: null, daysRemaining: null },
    })

    renderToStaticMarkup(
      await InvoicesPage({ searchParams: Promise.resolve({ client: clientId }) }),
    )
    expect(listInvoices).toHaveBeenLastCalledWith(expect.objectContaining({ clientId }))
    expect(capturedListPageProps.current).toMatchObject({
      filteredEmpty: 'Este cliente aún no tiene facturas.',
      filters: expect.arrayContaining([
        {
          key: 'client',
          label: 'Cliente',
          searchable: true,
          toolbar: true,
          options: [{ value: clientId, label: 'Cliente sin facturas' }],
        },
      ]),
    })

    renderToStaticMarkup(
      await InvoicesPage({ searchParams: Promise.resolve({ client: clientId, status: 'paid' }) }),
    )
    expect(capturedListPageProps.current).toMatchObject({ filteredEmpty: undefined })

    renderToStaticMarkup(
      await InvoicesPage({ searchParams: Promise.resolve({ client: 'no-es-un-uuid' }) }),
    )
    expect(listInvoices).toHaveBeenLastCalledWith(expect.objectContaining({ clientId: undefined }))
  })
})
