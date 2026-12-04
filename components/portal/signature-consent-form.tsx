'use client'

import { SignaturePad, type SignatureValue } from '@doscientos/ui/signature-pad'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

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
  const feedback = useFormFeedback({ successResetMs: 0 })
  const [name, setName] = useState('')
  const [role, setRole] = useState('')
  const [drawing, setDrawing] = useState<SignatureValue | null>(null)
  const [accepted, setAccepted] = useState(false)

  async function submit() {
    if (name.trim().length < 3) return feedback.setError('Indica tu nombre completo')
    if (roleRequired && role.trim().length < 2) {
      return feedback.setError('Indica tu cargo o en calidad de qué firmas')
    }
    if (!accepted) return feedback.setError('Debes aceptar las condiciones para firmar')
    feedback.setPending()
    const result = await onSign({
      signer_name: name.trim(),
      signer_role: role.trim() || undefined,
      handwritten_signature: drawing ?? undefined,
    })
    if (!result.ok) return feedback.setError(result.error)
    feedback.setSuccess(successLabel)
    router.refresh()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label htmlFor="signer-name">Nombre completo</Label>
            <Input
              id="signer-name"
              autoComplete="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={feedback.pending}
              required
            />
          </div>
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label htmlFor="signer-role">{roleRequired ? 'Cargo' : 'Cargo (opcional)'}</Label>
            <Input
              id="signer-role"
              autoComplete="organization-title"
              placeholder={rolePlaceholder}
              value={role}
              onChange={(event) => setRole(event.target.value)}
              disabled={feedback.pending}
              required={roleRequired}
            />
          </div>
        </div>
        {withDrawing ? (
          <SignaturePad value={drawing} onChange={setDrawing} disabled={feedback.pending} />
        ) : null}
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 text-sm">
          <input
            type="checkbox"
            checked={accepted}
            onChange={(event) => setAccepted(event.target.checked)}
            disabled={feedback.pending}
            className="mt-0.5 size-4 shrink-0"
          />
          <span>{consent}</span>
        </label>
        <FormFeedback state={feedback.state} pendingLabel="Firmando…" />
        <Button className="w-full" onClick={submit} disabled={feedback.pending}>
          {feedback.pending ? 'Firmando…' : submitLabel}
        </Button>
      </CardContent>
    </Card>
  )
}
