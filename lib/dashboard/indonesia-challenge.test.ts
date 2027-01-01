import { describe, expect, it } from 'vitest'

import { indonesiaDaysLeft, countIndonesiaClients } from './indonesia-challenge'

describe('Rumbo a Indonesia', () => {
  it('counts unique clients with a recurring net price of €349 after line discounts', () => {
    const base = { maintenance_options: null, maintenance_selected_plan_id: null }
    const monthly = {
      billing_cycle: 'monthly',
      quantity: 1,
      unit_price: 349,
      vat_rate: 21,
    } as const
    const oneTime = { ...monthly, billing_cycle: 'none' } as const
    const quarter = { ...monthly, billing_cycle: 'quarterly' } as const
    const closed = { ...base, lead_id: 'signed', proposal_items: [monthly, oneTime] }

    expect(
      countIndonesiaClients([
        closed,
        closed,
        { ...base, lead_id: 'one-time', proposal_items: [oneTime] },
        { ...base, lead_id: 'quarterly', proposal_items: [quarter] },
        {
          ...base,
          lead_id: 'discounted',
          proposal_items: [{ ...monthly, unit_price: 698, discount_percent: 50 }],
        },
      ]),
    ).toBe(2)
  })

  it('counts the last eligible day until midnight on 19 March in Madrid', () => {
    expect(indonesiaDaysLeft(new Date('2027-03-17T22:59:59Z'))).toBe(2)
    expect(indonesiaDaysLeft(new Date('2027-03-18T22:59:59Z'))).toBe(1)
    expect(indonesiaDaysLeft(new Date('2027-03-18T23:00:00Z'))).toBe(0)
    expect(indonesiaDaysLeft(new Date('2027-03-20T09:00:00Z'))).toBe(0)
  })
})
