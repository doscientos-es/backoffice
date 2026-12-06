'use client'

import { SignaturePad, type SignatureValue } from '@doscientos/ui/signature-pad'
import { useRouter } from 'next/navigation'
import { useId, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { FormFeedback, useFormFeedback } from '@/components/ui/form-feedback'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export type SignerSubmission = {
  signer_name: string
  signer_role: string | undefined
  handwritten_signature: SignatureValue | undefined
}

type Props = {
  title: string
  /** Legal text the signer accepts by ticking the checkbox. */
  consent: string
  submitLabel: string
  successLabel: string
  /** The role/capacity is mandatory when the signer binds a company. */
  roleRequired?: boolean
  rolePlaceholder?: string
  /** Offers the handwritten signature pad, as in proposals. */
  withDrawing?: boolean
  onSign: (submission: SignerSubmission) => Promise<{ ok: true } | { ok: false; error: string }>
}

/**
 * Public signing form shared by every portal document (NDA, delivery notes…):
 * signer identity, optional handwritten signature, consent and feedback.
 */
export function SignatureConsentForm({
  title,
  consent,
  submitLabel,
  successLabel,
  roleRequired = false,
  rolePlaceholder,
  withDrawing = true,
  onSign,
}: Props) {
  const router = useRouter()
  const fieldId = useId()
  const submissionLock = useRef(false)
  const [signed, setSigned] = useState(false)
  const feedback = useFormFeedback({ successResetMs: 0 })
  const [name, setName] = useState('')
  const [role, setRole] = useState('')
  const [drawing, setDrawing] = useState<SignatureValue | null>(null)
  const [accepted, setAccepted] = useState(false)

  async function submit() {
    if (submissionLock.current) return
    if (name.trim().length < 3) return feedback.setError('Indica tu nombre completo')
    if (roleRequired && role.trim().length < 2) {
      return feedback.setError('Indica tu cargo o en calidad de qué firmas')
    }
    if (!accepted) return feedback.setError('Debes aceptar las condiciones para firmar')
    submissionLock.current = true
    feedback.setPending()
    try {
      const result = await onSign({
        signer_name: name.trim(),
        signer_role: role.trim() || undefined,
        handwritten_signature: drawing ?? undefined,
      })
      if (!result.ok) {
        submissionLock.current = false
        return feedback.setError(result.error)
      }
    } catch {
      submissionLock.current = false
      return feedback.setError(
        'No se pudo confirmar la firma. Puedes volver a intentarlo o recargar para comprobar su estado.',
      )
    }
    setSigned(true)
    feedback.setSuccess(successLabel)
    router.refresh()
  }

  const disabled = signed || feedback.pending

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label htmlFor={`${fieldId}-name`}>Nombre completo</Label>
              <Input
                id={`${fieldId}-name`}
                autoComplete="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                disabled={disabled}
                required
              />
            </div>
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label htmlFor={`${fieldId}-role`}>
                {roleRequired ? 'Cargo' : 'Cargo (opcional)'}
              </Label>
              <Input
                id={`${fieldId}-role`}
                autoComplete="organization-title"
                placeholder={rolePlaceholder}
                value={role}
                onChange={(event) => setRole(event.target.value)}
                disabled={disabled}
                required={roleRequired}
              />
            </div>
          </div>
          {withDrawing ? (
            <SignaturePad value={drawing} onChange={setDrawing} disabled={disabled} />
          ) : null}
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 text-sm">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(event) => setAccepted(event.target.checked)}
              disabled={disabled}
              className="mt-0.5 size-4 shrink-0"
            />
            <span>{consent}</span>
          </label>
          <FormFeedback state={feedback.state} pendingLabel="Firmando…" />
          {signed ? null : (
            <Button type="submit" className="w-full" disabled={disabled}>
              {feedback.pending ? 'Firmando…' : submitLabel}
            </Button>
          )}
        </form>
      </CardContent>
    </Card>
  )
}
