'use client'

import { useEffect, useRef } from 'react'

import type { ProposalViewSurface } from '@/lib/proposals/record-client-view'

import { trackExternalProposalOpen } from '../view-action'

export function VisibleProposalOpen({
  token,
  surface,
}: {
  token: string
  surface: ProposalViewSurface
}) {
  const reported = useRef<string | null>(null)

  useEffect(() => {
    const key = `${surface}:${token}`
    const report = () => {
      if (document.visibilityState !== 'visible' || reported.current === key) return
      reported.current = key
      void trackExternalProposalOpen(token, surface).catch(() => undefined)
    }

    report()
    document.addEventListener('visibilitychange', report)
    return () => document.removeEventListener('visibilitychange', report)
  }, [token, surface])

  return null
}
