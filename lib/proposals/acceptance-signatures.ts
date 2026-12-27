import type { PortalLanguage } from '@/lib/portal/language'

import { HandwrittenSignatureSchema, ProviderSignatureSchema } from './handwritten-signature'

export function readAcceptanceDrawings(snapshot: unknown) {
  const evidence = snapshot as {
    handwritten_signature?: unknown
    provider_signature?: unknown
  } | null
  return {
    client: HandwrittenSignatureSchema.safeParse(evidence?.handwritten_signature).data ?? null,
    provider: ProviderSignatureSchema.safeParse(evidence?.provider_signature).data ?? null,
  }
}

export function providerIssueDate(snapshot: unknown, sentAt: unknown, acceptedAt: string) {
  const stored = (snapshot as { provider_issued_at?: unknown } | null)?.provider_issued_at
  const date = stored ?? sentAt
  return typeof date === 'string' && Date.parse(date) <= Date.parse(acceptedAt) ? date : null
}

export function formatSignatureDate(value: string, language: PortalLanguage) {
  return new Intl.DateTimeFormat(`${language}-${language === 'en' ? 'GB' : 'ES'}`, {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(new Date(value))
}
