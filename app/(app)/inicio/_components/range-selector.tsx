'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useTransition } from 'react'

import type { DashboardRange } from '@/lib/dashboard/types'
import { cn } from '@/lib/utils'

const OPTIONS: { value: DashboardRange; label: string }[] = [
  { value: '7d', label: '7d' },
  { value: '30d', label: '30d' },
  { value: '90d', label: '90d' },
  { value: 'ytd', label: 'Año' },
]

export function RangeSelector({ current }: { current: DashboardRange }) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [pending, startTransition] = useTransition()

  const onSelect = (next: DashboardRange) => {
    const params = new URLSearchParams(searchParams.toString())
    if (next === '30d') params.delete('range')
    else params.set('range', next)
    const qs = params.toString()
    startTransition(() => {
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
    })
  }

  return (
    <fieldset
      aria-busy={pending}
      aria-label="Rango temporal"
      className={cn(
        'inline-flex min-h-11 items-center rounded-lg border bg-card p-0.5 text-xs sm:min-h-9',
        pending && 'opacity-70',
      )}
    >
      {OPTIONS.map((opt) => {
        const active = opt.value === current
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(opt.value)}
            className={cn(
              'min-h-10 rounded-md px-3 py-1 font-medium transition-colors sm:min-h-7',
              active
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {opt.label}
          </button>
        )
      })}
    </fieldset>
  )
}
