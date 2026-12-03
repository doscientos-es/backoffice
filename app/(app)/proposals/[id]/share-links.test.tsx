import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ShareLinks } from './share-links'

const originalShare = Object.getOwnPropertyDescriptor(navigator, 'share')
const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')

afterEach(() => {
  if (originalShare) Object.defineProperty(navigator, 'share', originalShare)
  else Reflect.deleteProperty(navigator, 'share')
  if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard)
  else Reflect.deleteProperty(navigator, 'clipboard')
})

describe('ShareLinks', () => {
  it('shares a link directly to the decision summary', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'share', { configurable: true, value: share })
    render(
      <ShareLinks
        token="example-token"
        proposalTitle="Proyecto"
        portalViewedAt={null}
        deckViewedAt={null}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Compartir enlace de resumen' }))
    await waitFor(() =>
      expect(share).toHaveBeenCalledWith({
        title: 'Proyecto',
        text: 'Te comparto resumen: Proyecto',
        url: `${window.location.origin}/p/proposal/example-token?view=summary`,
      }),
    )
  })

  it('shares the public proposal URL with its title using the native share sheet', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'share', { configurable: true, value: share })

    render(
      <ShareLinks
        token="public-token"
        proposalTitle="Automatización comercial"
        portalViewedAt={null}
        deckViewedAt={null}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Compartir enlace de propuesta' }))

    await waitFor(() =>
      expect(share).toHaveBeenCalledWith({
        title: 'Automatización comercial',
        text: 'Te comparto propuesta: Automatización comercial',
        url: `${window.location.origin}/p/proposal/public-token`,
      }),
    )
  })

  it('opens a private preview without changing the links that are copied or shared', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    try {
      render(
        <ShareLinks
          token="public-token"
          proposalTitle="Demo"
          portalViewedAt={null}
          deckViewedAt={null}
        />,
      )
      for (const button of screen.getAllByRole('button', {
        name: 'Vista previa en pestaña nueva',
      })) {
        fireEvent.click(button)
      }
      expect(open.mock.calls.map(([url]) => url)).toEqual([
        '/p/proposal/public-token?preview=1',
        '/p/proposal/public-token?view=summary&preview=1',
        '/deck/public-token?preview=1',
      ])
    } finally {
      open.mockRestore()
    }
  })

  it('does not allow sharing draft proposal links', () => {
    render(
      <ShareLinks
        token="public-token"
        proposalTitle="Borrador"
        portalViewedAt={null}
        deckViewedAt={null}
        isDraft
      />,
    )

    expect(screen.getByRole('button', { name: 'Compartir enlace de propuesta' })).toHaveProperty(
      'disabled',
      true,
    )
  })

  it('copies the proposal link when the native share API is unavailable', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Reflect.deleteProperty(navigator, 'share')
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    render(
      <ShareLinks
        token="public-token"
        proposalTitle="Automatización comercial"
        portalViewedAt={null}
        deckViewedAt={null}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Compartir enlace de propuesta' }))

    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/p/proposal/public-token`),
    )
  })
})
