import { fireEvent, render, screen } from '@testing-library/react'
import type { AnchorHTMLAttributes, ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { PasskeyStatusCard } from './passkey-status-card'

vi.mock('next/link', () => ({
  default: ({
    children,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & { children: ReactNode }) => (
    <a {...props}>{children}</a>
  ),
}))

vi.mock('./passkey-enrollment-form', () => ({
  PasskeyEnrollmentForm: ({ useVaultPassword }: { useVaultPassword: boolean }) => (
    <div>{useVaultPassword ? 'Formulario de la bóveda' : 'Formulario de Authenticator'}</div>
  ),
}))

describe('PasskeyStatusCard', () => {
  it('opens the enrollment flow from security settings', () => {
    render(<PasskeyStatusCard configured={false} />)

    expect(screen.getByText('Pendiente')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: /configurar biometría/i }))
    expect(screen.getByText('Formulario de Authenticator')).toBeDefined()
    expect(screen.queryByRole('button', { name: /passkey de la bóveda/i })).toBeNull()
  })

  it('explains the vault prerequisite without leaving the security setup flow', () => {
    render(<PasskeyStatusCard configured={false} vaultPasswordSet={false} />)

    fireEvent.click(screen.getByRole('button', { name: /añadir passkey de la bóveda/i }))
    expect(screen.getByText(/configura una contraseña maestra/i)).toBeDefined()
    expect(
      screen.getByRole('link', { name: /configurar contraseña maestra/i }).getAttribute('href'),
    ).toBe('/vault')
  })

  it('links to security settings when displayed elsewhere', () => {
    render(<PasskeyStatusCard configured={false} setupHref="/settings/security" />)

    expect(screen.getByRole('link', { name: /configurar biometría/i }).getAttribute('href')).toBe(
      '/settings/security',
    )
  })

  it('lets an account with an existing passkey enroll another one', () => {
    render(<PasskeyStatusCard configured vaultPasswordSet />)

    expect(screen.getByText('Configurada')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: /añadir otra passkey/i }))
    expect(screen.getByText('Formulario de Authenticator')).toBeDefined()
  })

  it('omits the enrollment action outside Security when a passkey is configured', () => {
    render(<PasskeyStatusCard configured setupHref="/settings/security" />)

    expect(screen.getByText('Configurada')).toBeDefined()
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
