import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => '/settings/team',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('./actions', () => ({
  deactivateMember: vi.fn(),
  deleteMember: vi.fn(),
  inviteTeamMember: vi.fn(),
  reactivateMember: vi.fn(),
  resendInvite: vi.fn(),
  toggleLeadsAssignable: vi.fn(),
  updateMemberRole: vi.fn(),
}))
vi.mock('../actions', () => ({ updateMemberProfile: vi.fn() }))

import { InviteMemberDialog } from './invite-form'
import { type MemberRow, MembersTable } from './members-table'

const member: MemberRow = {
  id: 'maria',
  name: 'María García',
  email: 'maria@example.test',
  role: 'member',
  access_scope: 'assigned',
  created_at: '2026-07-14',
  deleted_at: null,
  avatar_url: null,
  github_handle: null,
  job_title: 'Comercial',
  phone: null,
  contact_email: null,
  email_alias: null,
  leads_assignable: true,
  lastSignIn: null,
  confirmed: true,
}

afterEach(cleanup)

describe('team management', () => {
  it('opens the member summary from the row and keeps management controls in the drawer', async () => {
    render(<MembersTable members={[member]} actorId="admin" actorRole="admin" />)

    const table = within(screen.getByRole('table'))
    expect(table.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Miembro',
      'Rol',
      'Estado',
    ])
    expect(table.queryByRole('combobox')).toBeNull()
    expect(table.queryByRole('button', { name: /reparto/ })).toBeNull()
    expect(table.getByRole('button', { name: /María García/ }).getAttribute('aria-haspopup')).toBe(
      'dialog',
    )

    fireEvent.click(table.getByRole('button', { name: /María García/ }))

    const drawer = within(await screen.findByRole('dialog', { name: 'María García' }))
    expect(drawer.getByRole('combobox', { name: 'Rol' })).toHaveProperty('value', 'member')
    expect(
      drawer.getByRole('button', { name: /reparto automático/ }).getAttribute('aria-pressed'),
    ).toBe('true')
    expect(drawer.getByRole('link', { name: 'Abrir ficha' }).getAttribute('href')).toBe(
      '/team/maria',
    )
  })

  it('searches names without accents and matches email addresses', () => {
    render(
      <MembersTable
        members={[member, { ...member, id: 'rafa', name: 'Rafael', email: 'rafa@example.test' }]}
        actorId="admin"
        actorRole="admin"
      />,
    )
    const filter = screen.getByRole('searchbox', { name: 'Buscar por nombre o correo' })

    fireEvent.change(filter, { target: { value: 'garcia' } })
    expect(screen.getByRole('button', { name: /María García/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Rafael/ })).toBeNull()

    fireEvent.change(filter, { target: { value: 'rafa@example.test' } })
    expect(screen.getByRole('button', { name: /Rafael/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /María García/ })).toBeNull()
  })

  it('opens the invitation form from the header button', async () => {
    render(<InviteMemberDialog actorRole="admin" />)
    expect(screen.queryByRole('textbox', { name: /Email/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Invitar miembro' }))

    const dialog = within(await screen.findByRole('dialog', { name: 'Invitar miembro' }))
    expect(dialog.getByRole('textbox', { name: /Email/ })).toBeTruthy()
    expect(dialog.getByRole('button', { name: 'Enviar invitación' })).toBeTruthy()
  })
})
