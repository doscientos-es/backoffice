import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const preview = vi.hoisted(() =>
  vi.fn(async (_id: string): Promise<string | null> => 'https://storage.example/preview'),
)
vi.mock('./actions', () => ({ previewInternalDoc: preview }))

import { InternalDocRowActions } from './internal-doc-row-actions'

describe('InternalDocRowActions', () => {
  it('links directly to the protected download route', () => {
    render(<InternalDocRowActions id="doc-1" name="Guía.pdf" mimeType="application/pdf" />)

    const download = screen.getByRole('link', { name: 'Descargar Guía.pdf' })
    expect(download.getAttribute('href')).toBe('/api/internal-docs/doc-1/download')
    expect(download.hasAttribute('download')).toBe(true)
  })

  it('opens a dialog with a preview of the selected document', async () => {
    render(<InternalDocRowActions id="doc-1" name="Guía.pdf" mimeType="application/zip" />)

    expect(preview).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Vista previa Guía.pdf' }))

    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(await screen.findByText('Preview no disponible para este tipo de archivo.')).toBeTruthy()
    expect(preview).toHaveBeenCalledExactlyOnceWith('doc-1')
    expect(screen.getByText('application/zip')).toBeTruthy()
  })
  it('explains unavailable previews without leaking the storage path', async () => {
    preview.mockResolvedValueOnce(null)
    render(<InternalDocRowActions id="doc-2" name="Archivo" mimeType="application/pdf" />)
    fireEvent.click(screen.getByRole('button', { name: 'Vista previa Archivo' }))
    expect((await screen.findByRole('alert')).textContent).toContain('No se pudo abrir')
  })
})
