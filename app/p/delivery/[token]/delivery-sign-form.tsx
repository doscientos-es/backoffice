'use client'

import { SignatureConsentForm } from '@/components/portal/signature-consent-form'

import { signDeliveryNote } from './actions'

export function DeliverySignForm({ token, consent }: { token: string; consent: string }) {
  return (
    <SignatureConsentForm
      title="Firmar conformidad"
      consent={consent}
      submitLabel="Firmar albarán"
      successLabel="Albarán firmado"
      withDrawing={false}
      onSign={({ signer_name, signer_role }) =>
        signDeliveryNote(token, { signer_name, signer_role, accepts_terms: true })
      }
    />
  )
}
