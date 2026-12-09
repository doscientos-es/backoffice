import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const navigation = vi.hoisted(() => ({
  pathname: '/invoices',
  params: new URLSearchParams(),
  push: vi.fn(),
  prefetch: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({
    prefetch: navigation.prefetch,
    push: navigation.push,
    replace: navigation.replace,
    refresh: navigation.refresh,
  }),
  useSearchParams: () => navigation.params,
}))
vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: React.ComponentProps<'a'>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}))

import { ListPage } from './list-page'

describe('ListPage', () => {
  beforeEach(() => {
    navigation.push.mockReset()
    navigation.refresh.mockReset()
    navigation.replace.mockReset()
    navigation.params = new URLSearchParams()
  })
  afterEach(cleanup)

  it('does not navigate the row when an inner link is clicked', () => {
    render(
      <ListPage
        title="Facturas"
        empty="Sin facturas"
        columns={[
          { key: 'factura', label: 'Factura' },
          { key: 'cliente', label: 'Cliente' },
        ]}
        rows={[
          {
            id: 'invoice-1',
            href: '/invoices/invoice-1',
            cells: {
              factura: { content: 'FAC-001' },
              cliente: {
                content: (
                  <a key="client" href="/clients/client-1">
                    Cliente
                  </a>
                ),
              },
            },
          },
        ]}
      />,
    )

    fireEvent.click(screen.getByRole('link', { name: 'Cliente' }))

    expect(navigation.push).not.toHaveBeenCalled()
  })

  it('keeps wide tables scrollable on small screens without compressing columns', () => {
    const { container } = render(
      <ListPage
        title="Facturas"
        empty="Sin facturas"
        columns={[{ key: 'factura', label: 'Factura' }]}
        rows={[{ id: 'invoice-1', cells: { factura: { content: 'FAC-001' } } }]}
      />,
    )
    const table = container.querySelector('table')

    expect(table?.className).toContain('min-w-max')
    expect(table?.className).toContain('sm:min-w-full')
    expect(table?.parentElement?.className).toContain('overflow-x-auto')
    expect(table?.parentElement?.className).toContain('overscroll-x-contain')
  })

  it('exposes the actual sort direction and keeps the filters when changing it', () => {
    navigation.params = new URLSearchParams('status=issued&page=3')
    render(
      <ListPage
        title="Facturas"
        empty="Sin facturas"
        sortState={{ sort: 'total', dir: 'desc' }}
        columns={[
          { key: 'id', label: 'Número', sortKey: 'number' },
          { key: 'total', label: 'Importe', sortKey: 'total', align: 'right' },
        ]}
        rows={[{ id: 'one', cells: { id: { content: 'F-01' }, total: { content: '90 €' } } }]}
      />,
    )
    expect(screen.getByRole('columnheader', { name: 'Importe' }).getAttribute('aria-sort')).toBe(
      'descending',
    )
    expect(screen.getByRole('columnheader', { name: 'Número' }).hasAttribute('aria-sort')).toBe(
      false,
    )
    expect(screen.getByText('90 €').className).toContain('tabular-nums')
    fireEvent.click(screen.getByRole('button', { name: 'Importe' }))
    const [url] = navigation.replace.mock.calls[0]!
    const updated = new URL(url, 'https://example.test')
    expect(updated.searchParams.get('status')).toBe('issued')
    expect(updated.searchParams.get('dir')).toBe('asc')
    expect(updated.searchParams.has('page')).toBe(false)
  })

  it('keeps sorting available when a mobile summary replaces the table', () => {
    navigation.params = new URLSearchParams('status=issued&page=3')
    render(
      <ListPage
        title="Facturas"
        empty="Sin facturas"
        sortState={{ sort: 'total', dir: 'desc' }}
        columns={[
          { key: 'id', label: 'Número', sortKey: 'number' },
          { key: 'total', label: 'Importe', sortKey: 'total' },
        ]}
        rows={[{ id: 'one', cells: { id: { content: 'F-01' }, total: { content: '90 €' } } }]}
        mobileRow={() => <article>Factura F-01</article>}
      />,
    )
    expect(screen.getByRole('combobox', { name: 'Ordenar por' }).getAttribute('aria-label')).toBe(
      'Ordenar por',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar a orden ascendente' }))
    const [url] = navigation.replace.mock.calls[0]!
    const updated = new URL(url, 'https://example.test')
    expect(updated.searchParams.get('status')).toBe('issued')
    expect(updated.searchParams.get('sort')).toBe('total')
    expect(updated.searchParams.get('dir')).toBe('asc')
    expect(updated.searchParams.has('page')).toBe(false)
  })

  it('distinguishes an error from a blank list and offers a retry instead of export', () => {
    render(
      <ListPage
        title="Facturas"
        empty="Sin facturas"
        error="No se pudieron consultar las facturas."
        columns={[{ key: 'id', label: 'Número' }]}
        rows={[]}
        exportFilename="facturas"
      />,
    )
    expect(screen.getByRole('alert').textContent).toContain('No se pudo cargar la lista')
    expect(screen.queryByText('Sin facturas')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Exportar CSV' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(navigation.refresh).toHaveBeenCalledOnce()
  })

  it('recovers from an empty later page without losing the current sort', () => {
    navigation.params = new URLSearchParams('page=5&sort=total&dir=desc')
    render(
      <ListPage
        title="Facturas"
        empty="Sin facturas"
        columns={[{ key: 'id', label: 'Número' }]}
        pagination={{ page: 5, pageSize: 20, total: 3 }}
        rows={[]}
      />,
    )
    expect(screen.getByText('No hay registros en esta página')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Volver a la primera página' }))
    expect(navigation.replace).toHaveBeenCalledWith('/invoices?sort=total&dir=desc', {
      scroll: false,
    })
  })

  it('keeps bulk selection available on mobile cards and synchronized with the table', async () => {
    const onAction = vi.fn().mockResolvedValue(undefined)
    const { container } = render(
      <ListPage
        title="Leads"
        empty="Sin leads"
        columns={[{ key: 'name', label: 'Nombre' }]}
        rows={[
          { id: 'lead-1', cells: { name: { content: 'Contacto uno', value: 'Contacto uno' } } },
          { id: 'lead-2', cells: { name: { content: 'Contacto dos', value: 'Contacto dos' } } },
        ]}
        mobileRow={(row) => <article>{row.cells.name?.content}</article>}
        bulkActions={[{ label: 'Asignarme', onAction }]}
      />,
    )
    const article = screen.getByText('Contacto uno', { selector: 'article' })
    const mobile = article.parentElement!.parentElement!.parentElement!
    const table = container.querySelector('table')!

    fireEvent.click(within(mobile).getByRole('checkbox', { name: 'Seleccionar Contacto uno' }))
    expect(
      (
        within(table).getByRole('checkbox', {
          name: 'Seleccionar Contacto uno',
        }) as HTMLInputElement
      ).checked,
    ).toBe(true)
    const selectPage = within(mobile).getByRole('checkbox', {
      name: 'Seleccionar esta página',
    }) as HTMLInputElement
    expect(selectPage.indeterminate).toBe(true)
    fireEvent.click(selectPage)
    expect(screen.getByText('2 seleccionadas')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Asignarme' }))
    await waitFor(() => expect(onAction).toHaveBeenCalledWith(['lead-1', 'lead-2']))
    await waitFor(() => expect(selectPage.checked).toBe(false))
  })
})
