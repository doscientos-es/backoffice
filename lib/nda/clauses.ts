import type { HandwrittenSignature } from '@/lib/proposals/handwritten-signature'

import { DEFAULT_NDA_CLAUSES, type NdaClauseTemplate } from './default-clauses'

type NdaParty = {
  name: string
  nif?: string | null
  address?: string | null
  representative?: string | null
  representativeRole?: string | null
}

export type NdaData = {
  disclosing: NdaParty
  counterparty: NdaParty
  purpose: string
  confidentialityYears: number
  effectiveDate: string
  /** Clauses to use. Defaults to the standard set. */
  clauses?: Pick<NdaClauseTemplate, 'title' | 'body'>[]
}

type NdaClause = { title: string; body: string }

export type NdaDocument = {
  title: string
  intro: string[]
  clauses: NdaClause[]
  /** Who signs for doscientos; it signs by issuing the NDA. */
  issuer?: {
    name: string
    role: string | null
    issuedAt: string
    /** Handwritten signature of the issuer, copied at issue time (like proposals). */
    drawing?: HandwrittenSignature | null
  }
}

function describeParty(party: NdaParty): string {
  const parts = [party.name.trim()]
  if (party.nif?.trim()) parts.push(`con NIF/CIF ${party.nif.trim()}`)
  if (party.address?.trim())
    parts.push(`y domicilio en ${party.address.trim().replaceAll('\n', ', ')}`)
  const base = parts.join(', ')
  const representative = party.representative?.trim()
  if (!representative) return base
  const role = party.representativeRole?.trim()
  return `${base}, representada por ${representative}${role ? `, en calidad de ${role}` : ''}`
}

function fillPlaceholders(text: string, values: Record<string, string>): string {
  return text.replace(/\{\{(\w+)\}\}/g, (match, key: string) => values[key] ?? match)
}

export function formatNdaDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00`)
  return new Intl.DateTimeFormat('es-ES', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

/**
 * Mutual NDA template. The same text is rendered on the public page and in the
 * PDF. Clauses are numbered here, so the editor only deals with titles/bodies.
 * The result is stored when the NDA is issued: later changes to the template or
 * to the company settings never alter an issued NDA.
 */
export function buildNda(data: NdaData): NdaDocument {
  const years = data.confidentialityYears
  const values = {
    finalidad: data.purpose.trim().replace(/[.\s]+$/, ''),
    plazo: years === 1 ? 'un (1) año' : `${years} años`,
  }
  const clauses = data.clauses ?? DEFAULT_NDA_CLAUSES
  return {
    title: 'Acuerdo de confidencialidad (NDA)',
    intro: [
      `En ${formatNdaDate(data.effectiveDate)}, de una parte, ${describeParty(data.disclosing)} (en adelante, «Doscientos»), y de otra parte, ${describeParty(data.counterparty)} (en adelante, la «Otra Parte»).`,
      'Ambas partes se reconocen capacidad legal suficiente para obligarse y acuerdan las siguientes cláusulas.',
    ],
    clauses: clauses.map((clause, index) => ({
      title: `${index + 1}. ${clause.title.trim()}`,
      body: fillPlaceholders(clause.body.trim(), values),
    })),
  }
}
