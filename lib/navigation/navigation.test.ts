import { describe, expect, it } from 'vitest'

import { NAVIGATION_GROUPS, visibleNavigationGroups } from './navigation'

const routes = (groups: typeof NAVIGATION_GROUPS) =>
  groups.flatMap((group) => group.items.map((item) => item.href))

describe('navigation', () => {
  it('shows expense and received invoice shortcuts only to finance roles', () => {
    for (const href of ['/finance/expenses', '/finance/received-invoices']) {
      expect(routes(visibleNavigationGroups('owner'))).toContain(href)
      expect(routes(visibleNavigationGroups('accountant'))).toContain(href)
      expect(routes(visibleNavigationGroups('member'))).not.toContain(href)
      expect(routes(visibleNavigationGroups('delivery'))).not.toContain(href)
    }
  })

  it('shows SEO only to marketing roles', () => {
    expect(routes(visibleNavigationGroups('owner'))).toContain('/marketing/seo')
    expect(routes(visibleNavigationGroups('admin'))).toContain('/marketing/seo')
    expect(routes(visibleNavigationGroups('member'))).not.toContain('/marketing/seo')
    expect(routes(visibleNavigationGroups('accountant'))).not.toContain('/marketing/seo')
  })

  it('keeps recovery and newsletter routes in the shared navigation', () => {
    expect(routes(NAVIGATION_GROUPS)).toEqual(
      expect.arrayContaining(['/leads/recovery', '/marketing/newsletters']),
    )
  })

  it('keeps general settings out of the main navigation but exposes the team shortcut', () => {
    expect(routes(NAVIGATION_GROUPS)).not.toContain('/settings')
    expect(routes(NAVIGATION_GROUPS)).toContain('/settings/team')
  })

  it('hides admin-only routes for collaborators', () => {
    const visible = routes(visibleNavigationGroups('member'))
    expect(visible).not.toContain('/vault')
    expect(visible).not.toContain('/invoices')
    expect(visible).not.toContain('/settings/team')
    expect(visible).toContain('/leads/recovery')
  })

  it('shows a single commercial directory while retaining fiscal access for non-CRM roles', () => {
    expect(routes(visibleNavigationGroups('owner'))).toContain('/leads')
    expect(routes(visibleNavigationGroups('owner'))).not.toContain('/clients')
    expect(routes(visibleNavigationGroups('accountant'))).toContain('/clients')
    expect(routes(visibleNavigationGroups('delivery'))).toContain('/clients')
  })
})

