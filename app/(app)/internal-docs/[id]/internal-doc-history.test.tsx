import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import { type InternalDocEvent, InternalDocHistory } from './internal-doc-history'

it('shows downloads only for events linked to retained revisions', () => {
  const event: InternalDocEvent = {
    id: 'legacy',
    action: 'file_replaced',
    actorName: 'Persona de prueba',
    created_at: '2026-12-07T10:00:00Z',
    payload: { from: { version: 1 }, to: { version: 2 } },
  }

  render(
    <InternalDocHistory
      documentId="doc-1"
      events={[event, { ...event, id: 'retained', downloadableVersion: 2 }]}
    />,
  )

  expect(screen.queryByRole('link', { name: 'Descargar v1' })).toBeNull()
  expect(screen.getByRole('link', { name: 'Descargar v2' }).getAttribute('href')).toBe(
    '/api/internal-docs/doc-1/versions/2/download',
  )
})
