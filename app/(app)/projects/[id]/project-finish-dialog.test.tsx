import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ refresh: vi.fn(), setProjectFinished: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }))
vi.mock('sileo', () => ({ sileo: { success: vi.fn() } }))
vi.mock('../actions', () => ({ setProjectFinished: mocks.setProjectFinished }))

import { ProjectFinishDialog } from './project-finish-dialog'

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

it.each([
  { finished: false, label: 'Finalizar proyecto' },
  { finished: true, label: 'Reabrir proyecto' },
])('requires explicit confirmation to $label', async ({ finished, label }) => {
  mocks.setProjectFinished.mockResolvedValue({ ok: true })
  render(
    <ProjectFinishDialog projectId="demo" version={3} finished={finished} unpaidInvoices={1} />,
  )

  fireEvent.click(screen.getByRole('button', { name: label }))
  const dialog = within(await screen.findByRole('dialog', { name: label }))
  expect(mocks.setProjectFinished).not.toHaveBeenCalled()
  if (!finished) {
    expect(dialog.getByText(/factura pendiente de cobro/)).toBeTruthy()
    expect(dialog.getByText(/el desarrollo ha terminado/)).toBeTruthy()
  }

  fireEvent.click(dialog.getByRole('button', { name: label }))
  await waitFor(() => {
    expect(mocks.setProjectFinished).toHaveBeenCalledWith({
      id: 'demo',
      expectedVersion: 3,
      finished: !finished,
    })
  })
})
