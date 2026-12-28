import { unstable_cache } from 'next/cache'

import { serverEnv } from '@/lib/env'

export const uptimeConfigured = () => Boolean(serverEnv().UPTIMEROBOT_API_KEY)

export const landingUptime = unstable_cache(
  async () => {
    const response = await fetch('https://api.uptimerobot.com/v3/monitors', {
      headers: { Authorization: 'Bearer ' + serverEnv().UPTIMEROBOT_API_KEY },
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
      redirect: 'error',
    })
    if (!response.ok) throw new Error('UptimeRobot unavailable')
    const payload = (await response.json()) as { data?: { url: string; status: string }[] }
    const monitor = payload.data?.find((item) => {
      try {
        return ['doscientos.es', 'www.doscientos.es'].includes(
          new URL(item.url).hostname.toLowerCase(),
        )
      } catch {
        return false
      }
    })
    if (!monitor || typeof monitor.status !== 'string')
      throw new Error('Landing monitor unavailable')
    // Only expose the fixed monitor status; do not expose other monitors or IDs.
    const status = monitor.status.toUpperCase()
    if (!['UP', 'DOWN', 'PAUSED', 'PENDING', 'UNKNOWN', 'SEEMS_DOWN'].includes(status))
      return { status: 'UNKNOWN', checkedAt: new Date().toISOString() }
    return { status, checkedAt: new Date().toISOString() }
  },
  ['seo-landing-uptime-v1'],
  { revalidate: 300 },
)
