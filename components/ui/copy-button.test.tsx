import { act, fireEvent, render, screen } from '@testing-library/react'
import { sileo } from 'sileo'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { CopyButton } from './copy-button'

vi.mock('sileo', () => ({ sileo: { success: vi.fn(), error: vi.fn() } }))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('CopyButton', () => {
  it('can show a visible copy action without changing its accessible label', () => {
    render(<CopyButton text="Datos fiscales" label="Copiar información fiscal" showLabel />)

    const button = screen.getByRole('button', { name: 'Copiar información fiscal' })
    expect(button.textContent).toContain('Copiar')
    expect(button.className).toContain('gap-1.5')
  })

  it('copies the current value and resets the feedback after the most recent copy', async () => {
    vi.useFakeTimers()
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    render(<CopyButton text="Datos fiscales" successMessage="Datos copiados" showLabel />)
    const button = screen.getByRole('button', { name: 'Copiar' })

    await act(async () => {
      fireEvent.click(button)
    })
    expect(writeText).toHaveBeenCalledWith('Datos fiscales')
    expect(sileo.success).toHaveBeenCalledWith({ title: 'Datos copiados' })
    expect(button.textContent).toBe('Copiado')
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    await act(async () => {
      fireEvent.click(button)
    })
    act(() => {
      vi.advanceTimersByTime(500)
    })
    expect(button.textContent).toBe('Copiado')
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(button.textContent).toBe('Copiar')
  })

  it('reports clipboard failures without showing a success message', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error()) } })
    render(<CopyButton text="Datos fiscales" showLabel />)
    const button = screen.getByRole('button', { name: 'Copiar' })
    await act(async () => {
      fireEvent.click(button)
    })
    expect(sileo.error).toHaveBeenCalledWith({ title: 'No se pudo copiar' })
    expect(sileo.success).not.toHaveBeenCalled()
    expect(button.textContent).toBe('Copiar')
  })
})
