'use client'

import { useEffect, useState } from 'react'

import type { LeadInteraction, LeadListItem } from '@/lib/leads/types'

type Activity = { interactions: LeadInteraction[] } | { error: true }
type Result = Activity | { loading: true }

export function useRecentLeadActivity(lead: LeadListItem, open: boolean): Result {
  const [result, setResult] = useState<{ key: string; activity: Activity } | null>(null)
  const id = lead.id
  const key = `${id}:${lead.version}:${lead.updated_at}`
  const deferred = lead.activityDeferred === true
  const cached = result?.key === key ? result.activity : null

  useEffect(() => {
    if (!open || !deferred || cached) return
    const controller = new AbortController()

    async function load() {
      try {
        const response = await fetch(`/api/leads/${encodeURIComponent(id)}/recent-activity`, {
          signal: controller.signal,
          cache: 'no-store',
        })
        if (!response.ok) throw new Error('No se pudo cargar la actividad')
        const { interactions } = (await response.json()) as { interactions: LeadInteraction[] }
        if (!controller.signal.aborted) setResult({ key, activity: { interactions } })
      } catch {
        if (!controller.signal.aborted) setResult({ key, activity: { error: true } })
      }
    }

    void load()
    return () => controller.abort()
  }, [open, deferred, cached, id, key])

  return deferred ? (cached ?? { loading: true }) : { interactions: lead.recent_interactions }
}
