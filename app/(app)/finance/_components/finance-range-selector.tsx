'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useTransition } from 'react'

import { Select } from '@/components/ui/select'
import { FINANCE_RANGE_OPTIONS, type FinanceRange } from '@/lib/finance/range'
import { cn } from '@/lib/utils'

export function FinanceRangeSelector({ current }: { current: FinanceRange }) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [pending, startTransition] = useTransition()

  const onSelect = (next: FinanceRange) => {
    const params = new URLSearchParams(searchParams.toString())
    // "quarter" is the default — omit the param to keep URLs clean
    if (next === 'quarter') params.delete('range')
    else params.set('range', next)
    const qs = params.toString()
    startTransition(() => {
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
    })
  }

  return (
    <div
      aria-busy={pending}
      className={cn('flex min-w-0 items-center gap-2 text-sm', pending && 'opacity-70')}
    >
      <span className="hidden text-muted-foreground sm:inline">Periodo</span>
      <Select
        aria-label="Rango temporal"
        value={current}
        onChange={(e) => onSelect(e.target.value as FinanceRange)}
        className="min-h-11 w-44 max-w-full bg-card text-sm sm:min-h-9"
      >
        {FINANCE_RANGE_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </Select>
    </div>
  )
}
