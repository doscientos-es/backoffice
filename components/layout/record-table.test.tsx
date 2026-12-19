import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { formatAmount } from '@/lib/finance/list-totals'

import { RecordTable } from './record-table'

function report() {
  return render(
    <RecordTable
      title="Campañas"
      view="test-campaigns"
      pageSize={2}
      columns={[
        { key: 'name', label: 'Nombre' },
        { key: 'status', label: 'Estado', filter: true },
        { key: 'spend', label: 'Gasto', format: 'money', total: 'sum' },
        { key: 'leads', label: 'Leads', format: 'number', total: 'sum' },
        {
          key: 'cpl',
          label: 'Coste por lead',
          format: 'money',
          total: { numerator: 'spend', denominator: 'leads' },
        },
      ]}
      rows={[
        {
          id: 'a',
          cells: {
            name: { value: 'Álamo', content: <strong>Álamo</strong>, search: 'Córdoba' },
            status: 'Activa',
            spend: 30,
            leads: 2,
            cpl: 15,
          },
        },
        { id: 'b', cells: { name: 'Norte', status: 'Pausada', spend: 10, leads: 0, cpl: null } },
        { id: 'c', cells: { name: 'Sur', status: 'Activa', spend: 6, leads: 1, cpl: 6 } },
      ]}
    />,
  )
}

describe('RecordTable', () => {
  it('uses the entire filtered result and recalculates ratios instead of adding row ratios', () => {
    const { container } = report()
    const totals = () =>
      Array.from(container.querySelectorAll('tfoot tr > *'), (cell) => cell.textContent)
    expect(totals()).toEqual(['Total', '', formatAmount(46), '3', formatAmount(46 / 3)])
    expect(screen.queryByText('Sur')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }))
    expect(screen.getByText('Sur')).toBeDefined()
    expect(totals()[2]).toBe(formatAmount(46))
    fireEvent.click(screen.getByRole('button', { name: 'Filtros' }))
    const status = screen.getByRole('combobox', { name: 'Estado' })
    fireEvent.change(status, { target: { value: 'Activa' } })
    expect(totals()).toEqual(['Total filtrado', '', formatAmount(36), '3', formatAmount(12)])
    expect(container.querySelectorAll('tbody tr')).toHaveLength(2)
    fireEvent.change(status, { target: { value: 'Pausada' } })
    expect(totals()).toEqual(['Total filtrado', '', formatAmount(10), '0', '—'])
  })

  it('sorts numerically with missing values last, searches aliases and recovers from empty results', () => {
    const { container } = report()
    const visible = () =>
      Array.from(container.querySelectorAll('tbody td:first-child'), (cell) => cell.textContent)
    fireEvent.click(screen.getByRole('button', { name: 'Gasto' }))
    expect(visible()).toEqual(['Sur', 'Norte'])
    fireEvent.click(screen.getByRole('button', { name: 'Coste por lead' }))
    expect(visible()).toEqual(['Sur', 'Álamo'])
    fireEvent.click(screen.getByRole('button', { name: 'Coste por lead' }))
    expect(visible()).toEqual(['Álamo', 'Sur'])
    const search = screen.getByPlaceholderText('Buscar en la tabla…')
    fireEvent.change(search, { target: { value: 'cordoba' } })
    expect(visible()).toEqual(['Álamo'])
    fireEvent.change(search, { target: { value: 'xyz' } })
    expect(container.querySelector('tfoot')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    expect(visible()).toEqual(['Álamo', 'Sur'])
  })

  it('searches, filters and sorts recipient rows beyond the first 50', () => {
    const { container } = render(
      <RecordTable
        title="Actividad de destinatarios"
        view="test-newsletter-recipients"
        columns={[
          { key: 'name', label: 'Contacto' },
          { key: 'status', label: 'Envío', filter: true },
        ]}
        rows={Array.from({ length: 52 }, (_, index) => ({
          id: String(index),
          cells: {
            name:
              index === 51
                ? { value: 'Álvaro', content: 'Álvaro', search: 'equipo@example.test Girona' }
                : `Persona ${index}`,
            status: index === 51 ? 'Error' : 'Entregado',
          },
        }))}
      />,
    )
    expect(container.querySelectorAll('tbody tr')).toHaveLength(50)
    expect(screen.queryByText('Álvaro')).toBeNull()

    const search = screen.getByPlaceholderText('Buscar en la tabla…')
    fireEvent.change(search, { target: { value: 'girona' } })
    expect(container.querySelectorAll('tbody tr')).toHaveLength(1)
    expect(screen.getByText('Álvaro')).toBeDefined()
    fireEvent.change(search, { target: { value: '' } })

    fireEvent.click(screen.getByRole('button', { name: 'Filtros' }))
    const status = screen.getByRole('combobox', { name: 'Envío' })
    fireEvent.change(status, { target: { value: 'Error' } })
    expect(container.querySelectorAll('tbody tr')).toHaveLength(1)
    expect(screen.getByText('Álvaro')).toBeDefined()

    fireEvent.change(status, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Contacto' }))
    expect(container.querySelector('tbody td')?.textContent).toBe('Álvaro')
  })
})
