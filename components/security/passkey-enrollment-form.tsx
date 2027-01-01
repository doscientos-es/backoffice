'use client'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@doscientos/ui'
import { useState } from 'react'

import { beginVaultPasskeyRegistration } from '@/app/(app)/vault/actions'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { FormFeedback, useFormFeedback } from '@/components/ui/form-feedback'
import { Input } from '@/components/ui/input'
import { SubmitButton } from '@/components/ui/submit-button'
import { beginAccountPasskeyRegistration } from '@/lib/security/webauthn-actions'
import { registerPasskey } from '@/lib/security/webauthn-client'

import { MfaChallengeDialog } from './mfa-challenge-dialog'

export function PasskeyEnrollmentForm({
  useVaultPassword,
  onClose,
}: {
  useVaultPassword: boolean
  onClose: () => void
}) {
  const feedback = useFormFeedback()
  const [password, setPassword] = useState('')
  const [preparing, setPreparing] = useState(false)
  const [mfaOpen, setMfaOpen] = useState(false)
  const [registrationOptions, setRegistrationOptions] = useState<unknown>(null)

  async function prepareRegistration() {
    setPreparing(true)
    const started = useVaultPassword
      ? await beginVaultPasskeyRegistration({ password })
      : await beginAccountPasskeyRegistration()
    setPreparing(false)
    if (!started.ok) {
      feedback.setError(started.error)
      return
    }
    setRegistrationOptions(started.options)
  }

  async function confirmRegistration() {
    if (!registrationOptions) return

    feedback.setPending()
    const result = await registerPasskey(registrationOptions)
    if (!result.ok) {
      feedback.setError(result.error)
      setRegistrationOptions(null)
      return
    }
    feedback.setSuccess('Biometría activada')
    setTimeout(() => {
      onClose()
      window.location.reload()
    }, 500)
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (useVaultPassword) void prepareRegistration()
      }}
      className="flex flex-col gap-4"
    >
      {useVaultPassword ? (
        <Field>
          <FieldLabel htmlFor="passkey-password">Contraseña maestra de la bóveda</FieldLabel>
          <Input
            id="passkey-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            autoFocus
          />
        </Field>
      ) : null}
      <p className="text-xs text-muted-foreground">
        No recibimos tu huella, rostro ni PIN: el dispositivo solo confirma tu identidad mediante
        una clave criptográfica.
      </p>
      <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
        <FormFeedback state={feedback.state} successLabel="Activada" />
        {useVaultPassword ? (
          <SubmitButton isPending={preparing || feedback.pending} pendingLabel="Preparando…">
            Continuar
          </SubmitButton>
        ) : (
          <Button
            type="button"
            disabled={preparing || feedback.pending}
            onClick={() => setMfaOpen(true)}
          >
            Verificar con Authenticator
          </Button>
        )}
      </div>
      {mfaOpen ? (
        <MfaChallengeDialog
          open={mfaOpen}
          onOpenChange={setMfaOpen}
          onVerified={() => {
            setMfaOpen(false)
            void prepareRegistration()
          }}
        />
      ) : null}
      <Dialog
        open={registrationOptions !== null}
        onOpenChange={(open) => !open && !feedback.pending && setRegistrationOptions(null)}
      >
        <DialogContent showCloseButton={!feedback.pending}>
          <DialogHeader>
            <DialogTitle>Confirmar identidad</DialogTitle>
            <DialogDescription>
              Usa el método de autenticación disponible en este dispositivo para activar la
              biometría.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              disabled={feedback.pending}
              onClick={() => setRegistrationOptions(null)}
            >
              Cancelar
            </Button>
            <Button type="button" disabled={feedback.pending} onClick={confirmRegistration}>
              Guardar passkey
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  )
}
