import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { requirePageRole } from '@/lib/auth'

import { AssistantSetup } from './assistant-setup'
import AssistantsPage from './page'

vi.mock('@/lib/auth', () => ({ requirePageRole: vi.fn() }))

describe('Conectar asistente', () => {
  it('checks ownership even on direct navigation', async () => {
    vi.mocked(requirePageRole).mockRejectedValueOnce(new Error('Unauthorized'))
    await expect(AssistantsPage()).rejects.toThrow('Unauthorized')
    expect(requirePageRole).toHaveBeenCalledWith(['owner'])
  })

  it('starts on Claude for iPad and copies only the public connector address', async () => {
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValueOnce(undefined)
    render(<AssistantSetup />)
    expect(screen.getByText(/iPad/)).toBeTruthy()
    expect(screen.getByRole('link').getAttribute('href')).toContain(
      'claude.ai/customize/connectors',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Copiar URL' }))
    expect(await screen.findByText('URL copiada')).toBeTruthy()
    expect(write).toHaveBeenCalledWith(screen.getByText(/^https:/).textContent)
    write.mockRestore()
  })

  it('allows manual copying and switches to the selected instructions', async () => {
    const write = vi
      .spyOn(navigator.clipboard, 'writeText')
      .mockRejectedValueOnce(new Error('blocked'))
    render(<AssistantSetup />)
    fireEvent.click(screen.getByRole('button', { name: 'Copiar URL' }))
    expect((await screen.findByRole('alert')).textContent).toContain('manualmente')
    expect(screen.getByText(/^https:/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'ChatGPT' }))
    expect(screen.getByRole('link').getAttribute('href')).toBe('https://chatgpt.com/')
    fireEvent.click(screen.getByRole('button', { name: 'Codex' }))
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText(/doscientos_mcp/)).toBeTruthy()
    write.mockRestore()
  })
})
