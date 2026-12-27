import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { action, refresh } = vi.hoisted(() => ({ action: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
vi.mock('../repository-actions', () => ({ linkProjectRepository: action }))

import { RepositoryLinkPanel } from './repository-link-panel'

const props = {
  projectId: 'project-1',
  version: 4,
  repository: null,
  syncMode: 'none',
  canEdit: true,
}
beforeEach(() => {
  action.mockReset().mockResolvedValue({ ok: true })
  refresh.mockReset()
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('GitHub unavailable')))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('RepositoryLinkPanel', () => {
  it('links a pasted URL even when GitHub suggestions are unavailable', async () => {
    render(<RepositoryLinkPanel {...props} />)
    fireEvent.change(
      await screen.findByPlaceholderText('https://github.com/organizacion/repositorio'),
      {
        target: { value: 'https://github.com/example/project' },
      },
    )
    fireEvent.submit(screen.getByRole('form', { name: 'Enlazar repositorio de GitHub' }))
    await waitFor(() =>
      expect(action).toHaveBeenCalledWith({
        projectId: 'project-1',
        expectedVersion: 4,
        repository: 'https://github.com/example/project',
      }),
    )
    expect(refresh).toHaveBeenCalled()
  })

  it('searches repositories, orders newest first and submits the selected URL', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          repos: [
            {
              id: 1,
              name: 'project',
              full_name: '202-ES/project',
              html_url: 'https://github.com/202-ES/project',
              created_at: '2025-01-01T10:00:00Z',
            },
            {
              id: 2,
              name: 'new-project',
              full_name: '202-ES/new-project',
              html_url: 'https://github.com/202-ES/new-project',
              created_at: '2026-12-27T10:00:00Z',
            },
          ],
        }),
      }),
    )
    render(<RepositoryLinkPanel {...props} />)

    const input = await screen.findByRole('combobox', { name: 'Repositorio de GitHub' })
    fireEvent.focus(input)
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    const options = await screen.findAllByRole('option')
    expect(options[0].textContent).toContain('202-ES/new-project')
    expect(options[1].textContent).toContain('202-ES/project')
    fireEvent.change(input, { target: { value: '202-es new' } })
    expect(screen.queryByRole('option', { name: /202-ES\/project/ })).toBeNull()
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(new FormData(input.closest('form')!).get('github_repo')).toBe(
      'https://github.com/202-ES/new-project',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Enlazar repositorio', exact: true }))
    await waitFor(() =>
      expect(action).toHaveBeenCalledWith({
        projectId: 'project-1',
        expectedVersion: 4,
        repository: 'https://github.com/202-ES/new-project',
      }),
    )
    expect(refresh).toHaveBeenCalled()
  })

  it('keeps custom URLs available when the repository search has no matches', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          repos: [{ id: 1, name: 'project', html_url: 'https://github.com/example/project' }],
        }),
      }),
    )
    render(<RepositoryLinkPanel {...props} />)
    const input = await screen.findByRole('combobox', { name: 'Repositorio de GitHub' })
    fireEvent.focus(input)
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.change(input, {
      target: { value: 'missing-repository' },
    })
    expect(await screen.findByText('No hay repositorios que coincidan')).toBeTruthy()
    fireEvent.keyDown(input, { key: 'Escape' })
    fireEvent.click(await screen.findByRole('button', { name: 'URL personalizada…' }))
    expect(
      await screen.findByPlaceholderText('https://github.com/organizacion/repositorio'),
    ).toBeTruthy()
  })

  it('does not change active synchronization or show editing to read-only users', () => {
    const { rerender } = render(
      <RepositoryLinkPanel
        {...props}
        repository="https://github.com/example/project"
        syncMode="bidirectional"
      />,
    )
    expect(screen.queryByRole('button', { name: 'Cambiar enlace' })).toBeNull()
    expect(screen.getByText(/Sincronización activa/)).toBeTruthy()
    rerender(<RepositoryLinkPanel {...props} canEdit={false} />)
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('keeps the form open on a failed write', async () => {
    action.mockResolvedValue({ ok: false, error: 'Version changed' })
    render(<RepositoryLinkPanel {...props} />)
    fireEvent.submit(screen.getByRole('form', { name: 'Enlazar repositorio de GitHub' }))
    await waitFor(() => expect(screen.getByText('Version changed')).toBeTruthy())
    expect(screen.getByPlaceholderText('https://github.com/organizacion/repositorio')).toBeTruthy()
    expect(refresh).not.toHaveBeenCalled()
  })
})
