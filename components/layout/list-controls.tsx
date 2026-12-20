'use client'

import { IconButton } from '@doscientos/ui/icon-button'
import { ChevronLeft, ChevronRight, Download, Search, SlidersHorizontal, X } from 'lucide-react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState, useTransition } from 'react'

import { startNavProgress } from '@/components/layout/nav-progress'
import { Button } from '@/components/ui/button'
import { EntityCombobox } from '@/components/ui/entity-combobox'
import { Input } from '@/components/ui/input'
import { type AvatarMember, MemberAvatar } from '@/components/ui/member-avatar'
import { Select } from '@/components/ui/select'
import { cn } from '@/lib/utils'

import { SavedViewsControl } from './saved-views-control'
import { TablePopover, useTablePhone } from './table-settings'

type FilterOption = { value: string; label: string; avatar?: AvatarMember }

export type FilterConfig = {
  key: string
  label: string
  options: FilterOption[]
  emptyLabel?: string
  searchable?: boolean
  toolbar?: boolean
  display?: 'select' | 'avatars'
}
export type SavedViewsConfig = { storageKey: string; filterKeys: string[] }
type Pagination = { page: number; pageSize: number; total: number }

export type ListControlsProps = {
  searchKey?: string
  searchPlaceholder?: string
  filters?: FilterConfig[]
  pagination?: Pagination
  className?: string
  presentation?: 'default' | 'panel'
  mobileInline?: boolean
  onExport?: () => void
  savedViews?: SavedViewsConfig
  settings?: ReactNode
  sortHint?: ReactNode
}

function FilterField({
  filter,
  value,
  onChange,
  inline,
}: {
  filter: FilterConfig
  value: string
  onChange: (value: string) => void
  inline: boolean
}) {
  const size = cn('h-10 min-w-0 text-sm md:h-9', inline ? 'hidden w-48 md:flex' : 'w-full')
  if (filter.searchable)
    return (
      <EntityCombobox
        items={filter.options.map((option) => ({ id: option.value, label: option.label }))}
        value={value}
        onChange={onChange}
        placeholder={`${filter.label}: ${filter.emptyLabel ?? 'todos'}`}
        aria-label={filter.label}
        className={size}
      />
    )
  return (
    <Select
      aria-label={filter.label}
      className={size}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">
        {inline ? `${filter.label}: ` : ''}
        {filter.emptyLabel ?? (inline ? 'todos' : 'Todos')}
      </option>
      {filter.options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </Select>
  )
}

/** Shared by URL-driven pages and by fully loaded, embedded tables. */
export function TableToolbar({
  query,
  onQuery,
  onCommit,
  filters = [],
  getValue,
  onFilter,
  onClear,
  hasActiveFilters,
  searchPlaceholder = 'Buscar…',
  className,
  presentation = 'panel',
  mobileInline,
  settings,
  sortHint,
  onExport,
  views,
  pending,
}: Omit<ListControlsProps, 'searchKey' | 'pagination' | 'savedViews'> & {
  query?: string
  onQuery: (value: string) => void
  onCommit?: () => void
  getValue: (key: string) => string
  onFilter: (key: string, value: string) => void
  onClear: () => void
  hasActiveFilters: boolean
  views?: ReactNode
  pending?: boolean
}) {
  const isPanel = presentation === 'panel'
  const isPhone = useTablePhone()
  const avatars = isPhone ? [] : filters.filter((f) => f.display === 'avatars')
  const fields = filters.filter((f) => f.display !== 'avatars')
  // Keep the search and filter entry point visible on phones. Desktop exposes at
  // most two intentionally promoted fields, with the remaining filters on demand.
  const inline = isPhone ? [] : fields.filter((f) => !isPanel || f.toolbar).slice(0, 2)
  const secondary = filters.filter((f) => !avatars.includes(f) && !inline.includes(f))
  const active = secondary.flatMap((filter) => {
    const value = getValue(filter.key)
    if (!value) return []
    const option = filter.options.find((item) => item.value === value)
    return [{ key: filter.key, label: option ? `${filter.label}: ${option.label}` : filter.label }]
  })
  return (
    <div
      className={cn(
        isPanel ? 'rounded-lg border border-border bg-card' : 'border-b border-border',
        className,
      )}
      aria-busy={pending}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-1.5 p-2 sm:gap-2 sm:p-3">
        {query !== undefined ? (
          <div
            className={cn(
              'relative min-w-0 sm:max-w-sm sm:min-w-48 sm:flex-1',
              mobileInline || isPhone ? 'min-w-28 flex-1' : 'w-full',
            )}
          >
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              value={query}
              onChange={(event) => onQuery(event.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return
                if (event.key === 'Enter') {
                  event.preventDefault()
                  onCommit?.()
                }
                if (event.key === 'Escape' && query) {
                  event.preventDefault()
                  event.stopPropagation()
                  onQuery('')
                }
              }}
              className="h-10 rounded-md bg-background/60 pr-10 pl-10! text-base shadow-none md:h-9 md:text-sm [&::-webkit-search-cancel-button]:hidden"
            />
            {query ? (
              <IconButton
                label="Limpiar búsqueda"
                variant="ghost"
                onPress={() => onQuery('')}
                className="absolute top-1/2 right-0 size-10 -translate-y-1/2 md:size-9"
              >
                <X className="size-4" />
              </IconButton>
            ) : null}
          </div>
        ) : null}

        {avatars.map((filter) => (
          <div
            key={filter.key}
            className="hidden h-11 max-w-full min-w-0 items-center gap-0.5 overflow-x-auto rounded-md border border-border bg-card px-1 md:flex md:h-9"
          >
            {filter.options.map((option) => {
              const selected = getValue(filter.key) === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  aria-label={(selected ? 'Quitar filtro de ' : 'Filtrar por ') + option.label}
                  title={option.label}
                  onClick={() => onFilter(filter.key, selected ? '' : option.value)}
                  className="grid size-10 shrink-0 place-items-center rounded-full focus-visible:ring-2 focus-visible:ring-ring md:size-8"
                >
                  <MemberAvatar
                    member={option.avatar ?? null}
                    size="sm"
                    className={cn(
                      'transition-opacity',
                      selected
                        ? 'ring-2 ring-primary ring-offset-2 ring-offset-background'
                        : 'opacity-75 hover:opacity-100',
                    )}
                  />
                </button>
              )
            })}
          </div>
        ))}
        {inline.map((filter) => (
          <FilterField
            key={filter.key}
            filter={filter}
            value={getValue(filter.key)}
            inline
            onChange={(value) => onFilter(filter.key, value)}
          />
        ))}
        {secondary.length ? (
          <TablePopover
            title="Filtrar el listado"
            active={active.length > 0}
            label={
              <>
                <SlidersHorizontal className="size-4" aria-hidden /> Filtros
                {active.length ? (
                  <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground tabular-nums">
                    {active.length}
                  </span>
                ) : null}
              </>
            }
          >
            <div className="space-y-3">
              {secondary.map((filter) => (
                <div key={filter.key} className="grid min-w-0 gap-1">
                  <span className="text-xs font-medium text-muted-foreground">{filter.label}</span>
                  <FilterField
                    filter={filter}
                    value={getValue(filter.key)}
                    inline={false}
                    onChange={(value) => onFilter(filter.key, value)}
                  />
                </div>
              ))}
              {hasActiveFilters ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-10 w-full md:h-9"
                  onClick={onClear}
                >
                  Limpiar filtros
                </Button>
              ) : null}
            </div>
          </TablePopover>
        ) : null}
        {views}
        {settings || onExport ? (
          <div className="ml-auto flex max-w-full items-center gap-1.5">
            {settings}
            {onExport ? (
              <IconButton
                label="Exportar CSV"
                variant="outline"
                className="size-10 rounded-md shadow-none md:size-9"
                onPress={onExport}
              >
                <Download className="size-4" />
              </IconButton>
            ) : null}
          </div>
        ) : null}
      </div>
      {active.length || sortHint || (hasActiveFilters && !query && !avatars.length) ? (
        <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto px-2 pb-2 sm:flex-wrap sm:px-3">
          {sortHint}
          {active.map((filter) => (
            <button
              type="button"
              key={filter.key}
              aria-label={`Quitar filtro ${filter.label}`}
              onClick={() => onFilter(filter.key, '')}
              className="inline-flex min-h-9 max-w-full shrink-0 items-center gap-1 rounded-md border border-primary/20 bg-primary/5 px-2 text-xs font-medium text-primary hover:bg-primary/10 md:min-h-7"
            >
              <span className="truncate">{filter.label}</span>
              <X className="size-3.5 shrink-0" aria-hidden />
            </button>
          ))}
          {hasActiveFilters ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-9 shrink-0 text-xs text-muted-foreground md:h-7"
              aria-label="Limpiar todos los filtros"
              onClick={onClear}
            >
              Limpiar todo
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

export function ListControls({
  searchKey = 'q',
  filters = [],
  pagination,
  savedViews,
  ...props
}: ListControlsProps) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [pending, start] = useTransition()
  const urlQuery = params.get(searchKey) ?? ''
  const [q, setQ] = useState(urlQuery)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const current = useRef(new URLSearchParams(params.toString()))
  const url = params.toString()
  useEffect(() => {
    current.current = new URLSearchParams(url)
  }, [url])
  useEffect(() => {
    if (!timer.current) setQ(urlQuery)
  }, [urlQuery])
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  const getValue = (key: string) => params.get(key) ?? ''
  const managed = [
    searchKey,
    ...filters.map((f) => f.key),
    ...(savedViews?.filterKeys ?? []),
  ].filter(Boolean)
  const hasActiveFilters = managed.some((key) => Boolean(getValue(key)))

  function navigate(next: URLSearchParams) {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    if (next.toString() === current.current.toString()) return
    current.current = next
    const href = next.size ? `${pathname}?${next}` : pathname
    startNavProgress(href)
    start(() => router.replace(href, { scroll: false }))
  }

  function commit(value: string, key?: string, filterValue?: string) {
    const next = new URLSearchParams(current.current)
    if (searchKey) {
      if (value) next.set(searchKey, value)
      else next.delete(searchKey)
    }
    if (key) {
      if (filterValue) next.set(key, filterValue)
      else next.delete(key)
    }
    next.delete('page')
    navigate(next)
  }

  function changeSearch(value: string) {
    setQ(value)
    if (timer.current) clearTimeout(timer.current)
    if (!value) {
      commit(value)
      return
    }
    timer.current = setTimeout(() => commit(value), 250)
  }

  function clear() {
    const next = new URLSearchParams(current.current)
    for (const key of [...managed, 'page']) next.delete(key)
    setQ('')
    navigate(next)
  }

  return (
    <>
      <TableToolbar
        {...props}
        presentation={props.presentation ?? 'default'}
        filters={filters}
        query={searchKey ? q : undefined}
        onQuery={changeSearch}
        onCommit={() => {
          if (q !== urlQuery) commit(q)
        }}
        getValue={getValue}
        onFilter={(key, value) => commit(q, key, value)}
        onClear={clear}
        hasActiveFilters={hasActiveFilters}
        pending={pending}
        views={
          savedViews ? (
            <SavedViewsControl
              config={savedViews}
              searchKey={searchKey}
              onSearchChange={setQ}
              hasActiveFilters={hasActiveFilters}
              navigate={navigate}
            />
          ) : null
        }
      />
      {pagination ? <ListPagination pagination={pagination} /> : null}
    </>
  )
}

export function ListPagination({
  pagination: { page, pageSize, total },
}: {
  pagination: Pagination
}) {
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const [pending, start] = useTransition()
  function go(target: number) {
    const next = new URLSearchParams(params.toString())
    if (target <= 1) next.delete('page')
    else next.set('page', String(target))
    const href = next.size ? `${pathname}?${next}` : pathname
    startNavProgress(href)
    start(() => router.replace(href, { scroll: false }))
  }
  return <TablePagination page={page} pageSize={pageSize} total={total} pending={pending} go={go} />
}

export function TablePagination({
  page,
  pageSize,
  total,
  pending,
  go,
}: Pagination & {
  pending?: boolean
  go: (page: number) => void
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const nav = useRef<HTMLElement>(null)
  const requested = useRef<number | null>(null)
  function move(target: number) {
    requested.current = target
    go(target)
  }
  useLayoutEffect(() => {
    if (requested.current !== page) return
    requested.current = null
    const panel = nav.current?.closest<HTMLElement>('[data-table-view]')
    const frame = panel?.closest('main')
    if (!panel || !frame || panel.getBoundingClientRect().top >= frame.getBoundingClientRect().top)
      return
    panel.scrollIntoView({ block: 'start', inline: 'nearest' })
    panel
      .querySelector<HTMLElement>('input[type=search], thead button')
      ?.focus({ preventScroll: true })
  }, [page])
  return (
    <nav
      ref={nav}
      aria-label="Paginación"
      aria-busy={pending}
      className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-3 py-2 text-xs text-muted-foreground tabular-nums sm:px-4"
    >
      <span role="status">
        {total === 0
          ? 'Sin resultados'
          : page > pages
            ? 'Página sin registros'
            : pages === 1
              ? total + (total === 1 ? ' registro' : ' registros')
              : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} de ${total}`}
      </span>
      {pages > 1 ? (
        <div className="flex items-center gap-1.5">
          <IconButton
            label="Página anterior"
            variant="outline"
            className="size-10 rounded-md md:size-8"
            isDisabled={pending || page <= 1}
            onPress={() => move(page - 1)}
          >
            <ChevronLeft className="size-4" />
          </IconButton>
          <span className="px-1">
            {page} / {pages}
          </span>
          <IconButton
            label="Página siguiente"
            variant="outline"
            className="size-10 rounded-md md:size-8"
            isDisabled={pending || page >= pages}
            onPress={() => move(page + 1)}
          >
            <ChevronRight className="size-4" />
          </IconButton>
        </div>
      ) : null}
    </nav>
  )
}
