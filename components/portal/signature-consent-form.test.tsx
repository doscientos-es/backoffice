import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import { SignatureConsentForm } from './signature-consent-form'

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))

it('requires consent, preserves identity after connection errors and locks a confirmed signature', async () => {
  const onSign = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ ok: true })
  render(
    <SignatureConsentForm
      title="NDA de prueba"
      consent="Acepto el acuerdo."
      submitLabel="Firmar acuerdo"
      successLabel="Acuerdo firmado"
      roleRequired
      onSign={onSign}
    />,
  )
  const name = screen.getByLabelText('Nombre completo')
  const role = screen.getByLabelText('Cargo')
  const submit = screen.getByRole('button', { name: 'Firmar acuerdo' })
  fireEvent.change(name, { target: { value: 'Persona ficticia' } })
  fireEvent.change(role, { target: { value: 'Representante' } })
  fireEvent.click(submit)
  expect(onSign).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Acepto el acuerdo.' }))
  fireEvent.click(submit)
  await screen.findByText(/No se pudo confirmar la firma/)
  expect(name).toHaveProperty('value', 'Persona ficticia')
  fireEvent.click(submit)
  await screen.findByText('Acuerdo firmado')
  expect(onSign).toHaveBeenCalledTimes(2)
  expect(onSign).toHaveBeenLastCalledWith({
    signer_name: 'Persona ficticia',
    signer_role: 'Representante',
    handwritten_signature: undefined,
  })
  expect(refresh).toHaveBeenCalledOnce()
  expect(screen.queryByRole('button', { name: 'Firmar acuerdo' })).toBeNull()
})
