import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { DocumentSigningDialog } from './document-signing-dialog'

const { toDataURL } = vi.hoisted(() => ({ toDataURL: vi.fn() }))
vi.mock('qrcode', () => ({ toDataURL }))
afterEach(() => {
  toDataURL.mockReset()
  vi.unstubAllGlobals()
})

it('copies and encodes the same signing portal opened on this device', async () => {
  toDataURL.mockResolvedValue('data:image/png;base64,AAAA')
  const writeText = vi.fn().mockResolvedValue(undefined)
  const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  try {
    const path = '/p/nda/example'
    render(<DocumentSigningDialog path={path} documentLabel="el acuerdo" />)
    expect(toDataURL).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Abrir para firmar/ }))
    const link = screen.getByRole('link', { name: /Firmar aquí/ })
    expect(link.getAttribute('href')).toBe(path)
    expect(link.getAttribute('target')).toBe('_blank')
    await screen.findByRole('img', { name: /Código QR/ })
    const expected = new URL(path, window.location.origin).href
    expect(toDataURL).toHaveBeenCalledWith(expected, expect.objectContaining({ margin: 4 }))
    fireEvent.click(screen.getByRole('button', { name: 'Copiar enlace' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expected))
  } finally {
    if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard)
    else Reflect.deleteProperty(navigator, 'clipboard')
  }
})

it('leaves direct signing available if the QR cannot load', async () => {
  toDataURL.mockRejectedValue(new Error('simulated'))
  render(
    <DocumentSigningDialog
      path="/p/proposal/example?firma=1"
      documentLabel="la propuesta"
      hasPassword
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: /Abrir para firmar/ }))
  await screen.findByText(/No se pudo generar el QR/)
  expect(screen.getByRole('link', { name: /Firmar aquí/ }).getAttribute('href')).toBe(
    '/p/proposal/example?firma=1',
  )
  expect(screen.getByText(/pide la contraseña/)).toBeDefined()
})
