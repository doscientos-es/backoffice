'use client'

import { ArrowDown, ArrowDownUp, ArrowUp } from 'lucide-react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

import type { ListColumn } from './list-page'
import { startNavProgress } from './nav-progress'

export function useListSort() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()

  function changeSort(sortKey: string, dir: 'asc' | 'desc') {
    const next = new URLSearchParams(params.toString())
    next.set('sort', sortKey)
    next.set('dir', dir)
    next.delete('page')
    startNavProgress()
    router.replace(`${pathname}?${next}`, { scroll: false })
  }

  return { params, changeSort }
}

export function ListColumnHeader({
  column,
  direction,
  onSort,
}: {
  column: ListColumn
  direction: 'ascending' | 'descending' | undefined
  onSort: (key: string, dir: 'asc' | 'desc') => void
}) {
  const sortKey = column.sortKey
  if (!sortKey) return column.label
  const ascending = direction === 'ascending'
  const Icon = direction ? (ascending ? ArrowUp : ArrowDown) : ArrowDownUp
  return (
    <button
      type="button"
      onClick={() => onSort(sortKey, ascending ? 'desc' : 'asc')}
      className="inline-flex min-h-10 items-center gap-1.5 rounded-sm text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary md:min-h-7"
    >
      {column.label}
      <Icon aria-hidden className={direction ? 'size-3.5 text-primary' : 'size-3 opacity-60'} />
    </button>
  )
}
