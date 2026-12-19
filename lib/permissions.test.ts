import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { can, canCreateProject, ROLE_PERMISSIONS } from './permissions'

const migration = readFileSync(
  'supabase/migrations/20261004120100_role_permissions_and_scoped_rls.sql',
  'utf8',
)

describe('role permissions', () => {
  it('matches the permission bundles seeded by the database migration', () => {
    for (const [role, permissions] of Object.entries(ROLE_PERMISSIONS)) {
      const seed = migration.match(new RegExp(`\\('${role}', array\\[(.*?)\\]\\)`, 's'))?.[1]
      expect(seed, `missing SQL permission seed for ${role}`).toBeDefined()
      const sqlPermissions = [...(seed?.matchAll(/'([a-z.]+)'/g) ?? [])].map((match) => match[1])
      expect(sqlPermissions.sort(), `permission drift for ${role}`).toEqual([...permissions].sort())
    }
  })

  it('keeps delivery away from pricing and finance while granting operational delivery access', () => {
    expect(can('delivery', 'projects.write')).toBe(true)
    expect(can('delivery', 'tasks.write')).toBe(true)
    expect(can('delivery', 'proposals.prices')).toBe(false)
    expect(can('delivery', 'finance.read')).toBe(false)
  })

  it('distinguishes editing assigned projects from creating projects', () => {
    expect(can('delivery', 'projects.write')).toBe(true)
    expect(canCreateProject('delivery')).toBe(false)
    expect(canCreateProject('sales')).toBe(false)
    expect(canCreateProject('viewer')).toBe(false)
    expect(canCreateProject('accountant')).toBe(false)
    expect(canCreateProject('member')).toBe(true)
    expect(canCreateProject('admin')).toBe(true)
    expect(canCreateProject('owner')).toBe(true)
  })

  it('keeps proposal totals and maintenance prices behind the permission-checked view', () => {
    expect(migration).toContain(
      "'subtotal', 'tax_amount', 'total', 'maintenance_options', 'payment_terms'",
    )
    expect(migration).toContain(
      'p.subtotal, p.tax_amount, p.total,\n    p.maintenance_options, p.payment_terms',
    )
    expect(migration).toContain("public.has_permission('proposals.prices')")
    expect(migration).toContain('public.client_portal_proposal_prices')
    expect(migration).toContain('access.user_id = auth.uid()')
    expect(migration).toContain("and p.status <> 'draft'")
  })

  it('requires record scope in privileged RPC permission checks', () => {
    expect(migration).toContain('public.can_access_lead(p_lead_id)')
    expect(migration).toContain('public.can_access_project(p_project_id)')
    expect(migration).toContain('public.can_access_proposal(p_proposal_id)')
  })
})
