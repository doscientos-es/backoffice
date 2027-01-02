import { scopedLogger } from '@/lib/logger'

const log = scopedLogger('page-timing')

export function reportPageDataTiming(
  route: 'leads.board' | 'leads.list' | 'leads.detail' | 'invoices.detail',
  startedAt: number,
  authenticatedAt: number,
) {
  if (process.env.NODE_ENV !== 'production') return

  const readyAt = performance.now()
  log.info(
    {
      route,
      region: process.env.VERCEL_REGION,
      authMs: Math.round(authenticatedAt - startedAt),
      dataMs: Math.round(readyAt - authenticatedAt),
      totalMs: Math.round(readyAt - startedAt),
    },
    'page_data_ready',
  )
}
