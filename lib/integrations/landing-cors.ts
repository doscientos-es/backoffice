import { serverEnv } from '@/lib/env'

const DEFAULT_ORIGINS = [
  'https://doscientos.es',
  'https://www.doscientos.es',
  'https://funnel.doscientos.es',
]

// Vercel-generated deployment and branch URLs for the Doscientos landing only.
// These origins grant access to public, rate-limited endpoints, not authentication.
const LANDING_PREVIEW_ORIGIN =
  /^https:\/\/docientos-landing-(?:[a-z0-9]{9}|git-[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)-pols-projects-87c3bab1\.vercel\.app$/

function normalizeOrigin(value: string) {
  return value
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .replace(/\/+$/, '')
    .toLowerCase()
}

export function isAllowedLandingOrigin(origin: string | null): boolean {
  const allowed = [...serverEnv().LANDING_ALLOWED_ORIGINS.split(','), ...DEFAULT_ORIGINS]
    .map(normalizeOrigin)
    .filter(Boolean)

  if (allowed.includes('*')) return true
  if (!origin) return false
  return allowed.includes(normalizeOrigin(origin)) || LANDING_PREVIEW_ORIGIN.test(origin)
}

export function landingCorsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
  if (origin && isAllowedLandingOrigin(origin)) headers['Access-Control-Allow-Origin'] = origin
  return headers
}
