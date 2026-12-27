import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { useFormDirty } from '@/lib/hooks/use-form-dirty'

import { ProjectLeadPicker } from './project-lead-picker'

const leads = [
  {
    id: 'aaa11111-1111-4111-8111-111111111111',
    name: 'José Gómez',
    company: 'Andamios Alfa',
    email: 'jose@alfa.example',
    phone: '600 111 111',
  },
  {
    id: 'bbb22222-2222-4222-8222-222222222222',
    name: 'José Gómez',
    company: 'Estructuras Beta',
    email: 'jose@beta.example',
    phone: '600 222 222',
  },
]
function Form({ defaultValue = '' }: { defaultValue?: string }) {
  const { formRef, isDirty } = useFormDirty<HTMLFormElement>()
  return (
    <form ref={formRef} aria-label="Proyecto">
      <label htmlFor="lead">Lead</label>
      <ProjectLeadPicker id="lead" leads={leads} defaultValue={defaultValue} />
      <button type="submit" disabled={!isDirty}>
        Guardar
      </button>
    </form>
  )
}
describe('ProjectLeadPicker', () => {
  it('requires an actual selection instead of accepting arbitrary search text', () => {
    render(<Form />)
    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: 'Un contacto sin seleccionar' },
    })
    expect((screen.getByRole('form') as HTMLFormElement).checkValidity()).toBe(false)
  })
  it('searches name and company together without accents and submits the selected ID', async () => {
    render(<Form />)
    const input = screen.getByRole('combobox', { name: 'Lead' })
    fireEvent.focus(input)
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(screen.getAllByRole('option')).toHaveLength(2)
    expect(screen.getByText('jose@alfa.example · 600 111 111')).toBeDefined()
    fireEvent.change(input, { target: { value: 'jose beta' } })
    expect(screen.getAllByRole('option')).toHaveLength(1)
    fireEvent.click(screen.getByRole('option', { name: /Estructuras Beta/ }))
    expect(new FormData(screen.getByRole('form') as HTMLFormElement).get('lead_id')).toBe(
      leads[1]?.id,
    )
    expect(screen.getByText('jose@beta.example')).toBeDefined()
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Guardar' }) as HTMLButtonElement).disabled).toBe(
        false,
      ),
    )
  })
  it('keeps existing lead selection and allows clearing it', () => {
    render(<Form defaultValue={leads[0]?.id} />)
    const form = screen.getByRole('form') as HTMLFormElement
    expect(new FormData(form).get('lead_id')).toBe(leads[0]?.id)
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar selección' }))
    expect(new FormData(form).get('lead_id') ?? '').toBe('')
  })
  it('shows no-results feedback and searches email as well as company', () => {
    render(<Form />)
    const input = screen.getByRole('combobox')
    fireEvent.focus(input)
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.change(input, { target: { value: 'jose@alfa' } })
    expect(screen.getAllByRole('option')).toHaveLength(1)
    fireEvent.change(input, { target: { value: 'inexistente' } })
    expect(screen.getByText('No hay leads que coincidan')).toBeDefined()
  })
})
