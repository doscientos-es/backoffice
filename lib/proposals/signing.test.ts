import { expect, it } from 'vitest'

import { canSignProposal } from './signing'

it('offers the signing link only to visible pending proposals within their validity', () => {
  const today = new Date('2026-12-06T15:00:00Z')
  expect(canSignProposal('sent', true, null, today)).toBe(true)
  expect(canSignProposal('viewed', null, '2026-12-06', today)).toBe(true)
  expect(canSignProposal('sent', true, '2026-12-05', today)).toBe(false)
  expect(canSignProposal('sent', false, null, today)).toBe(false)
  for (const status of ['draft', 'expired', 'accepted', 'rejected']) {
    expect(canSignProposal(status, true, null, today)).toBe(false)
  }
})
