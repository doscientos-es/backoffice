import { describe, expect, it } from 'vitest'

import { describeEvent } from './details'

describe('conversion details', () => {
  it('distinguishes a campaign keyword from an organic search', () => {
    expect(
      describeEvent({
        payload: { field: 'email', channel: 'phone', reason: '429' },
        utm_term: 'software',
        utm_content: null,
        landing_ref: null,
      }),
    ).toBe('Teléfono · Email · HTTP 429 · Término de campaña · software')
  })
  it('omits arbitrary values and link parameters', () => {
    expect(
      describeEvent({
        payload: { field: 'private', email: 'secret', target: '/contact?q=secret' },
        utm_term: null,
        utm_content: null,
        landing_ref: null,
      }),
    ).toBe('')
  })
})
