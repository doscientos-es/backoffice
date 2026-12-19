'use client'

import { LoaderCircle } from 'lucide-react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'

import { Select } from '@/components/ui/select'

import type { MyDayScope } from './my-day-types'

export function MyDayScopeSelector({ scope }: { scope: MyDayScope }) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [pending, startTransition] = useTransition()
  const [selectedValue, setSelectedValue] = useState(scope.value)

  useEffect(() => {
    setSelectedValue(scope.value)
  }, [scope.value])

  function updateScope(value: string) {
    if (value === scope.value) return

    setSelectedValue(value)
    const params = new URLSearchParams(searchParams.toString())
    if (value) params.set('member', value)
    else params.delete('member')
    const query = params.toString()
    startTransition(() => {
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
    })
  }

  return (
    <div className="relative flex min-w-0 items-center gap-2">
      <label htmlFor="my-day-scope" className="text-xs font-medium text-muted-foreground">
        Ver
      </label>
      <Select
        id="my-day-scope"
        value={selectedValue}
        onChange={(event) => updateScope(event.target.value)}
        aria-label="Mostrar acciones de"
        aria-busy={pending}
        disabled={pending}
        className="min-h-11 w-auto max-w-[min(60vw,16rem)] min-w-0 bg-card text-sm sm:min-h-9"
      >
        <option value="">Mis tareas</option>
        <option value="team">Equipo completo</option>
        {scope.members.map((member) => (
          <option key={member.id} value={member.id}>
            {member.name}
          </option>
        ))}
      </Select>
      <span
        className="pointer-events-none absolute right-7 flex items-center gap-1 bg-card text-xs text-muted-foreground empty:hidden [&>span]:sr-only"
        aria-live="polite"
      >
        {pending ? (
          <>
            <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" />
            <span>Actualizando…</span>
          </>
        ) : null}
      </span>
    </div>
  )
}
