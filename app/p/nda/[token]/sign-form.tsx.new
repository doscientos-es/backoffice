'use client'

import { SignatureConsentForm } from '@/components/portal/signature-consent-form'

import { signNda } from './actions'

const NDA_CONSENT =
  'He leído el acuerdo, acepto sus términos y declaro tener facultades para obligar a la Otra Parte.'

export function SignNdaForm({ token }: { token: string }) {
  return (
    <SignatureConsentForm
      title="Firmar acuerdo"
      consent={NDA_CONSENT}
      submitLabel="Firmar acuerdo"
      successLabel="Acuerdo firmado"
      roleRequired
      rolePlaceholder="Administrador, apoderado, autónomo…"
      onSign={(submission) => signNda(token, { ...submission, accepts_terms: true })}
    />
  )
}
