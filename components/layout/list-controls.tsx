'use client'

import { Button as PopoverButton, PopoverContent, PopoverTrigger } from '@doscientos/ui'
import { ChevronLeft, ChevronRight, Download, Search, SlidersHorizontal, X } from 'lucide-react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { startNavProgress } from '@/components/layout/nav-progress'
import { Button } from '@/components/ui/button'
import { EntityCombobox } from '@/components/ui/entity-combobox'
import { Input } from '@/components/ui/input'
import { type AvatarMember, MemberAvatar } from '@/components/ui/member-avatar'
import { Select } from '@/components/ui/select'
import { cn } from '@/lib/utils'

import { SavedViewsControl } from './saved-views-control'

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

export type SavedViewsConfig = {
  /** Browser-only storage key. Views are local to the current device and browser. */
  storageKey: string
  /** URL parameters that define the saved filter state. */
  filterKeys: string[]
}

export type ListControlsProps = {
  searchKey?: string
  searchPlaceholder?: string
  filters?: FilterConfig[]
  pagination?: {
    page: number
    pageSize: number
    total: number
  }
  /** Override classes on the root container (e.g. to remove border-b). */
  className?: string
  /** Presentación visual del bloque de búsqueda y filtros. */
  presentation?: 'default' | 'panel'
  /** Keeps the search field beside the filters button on narrow screens. */
  mobileInline?: boolean
  /** Si se provee, muestra un botón "Exportar CSV" que llama este callback. */
  onExport?: () => void
  /** Optional browser-local saved filter views. */
  savedViews?: SavedViewsConfig
}

function updateParams(
  current: URLSearchParams,
  updates: Record<string, string | null>,
): URLSearchParams {
  const next = new URLSearchParams(current.toString())
  for (const [key, value] of Object.entries(updates)) {
    if (value == null || value === '') next.delete(key)
    else next.set(key, value)
  }
  return next
}

export function ListControls({
  searchKey = 'q',
  searchPlaceholder = 'Buscar…',
  filters = [],
  pagination,
  className,
  presentation = 'default',
  mobileInline = false,
  onExport,
  savedViews: savedViewsConfig,
}: ListControlsProps) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()

  const urlQ = params.get(searchKey) ?? ''
  const [q, setQ] = useState(urlQ)
  const managedFilterKeys = useMemo(
    () => [
      ...new Set([
        searchKey,
        ...filters.map((filter) => filter.key),
        ...(savedViewsConfig?.filterKeys ?? []),
      ]),
    ],
    [filters, savedViewsConfig?.filterKeys, searchKey],
  )

  const navigate = useCallback(
    (next: URLSearchParams) => {
      const query = next.toString()
      startNavProgress()
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
    },
    [pathname, router],
  )

  // Keep the latest router-related callbacks in a ref so the debounce effect
  // can depend only on `q` without re-creating the timeout on every render.
  const commitRef = useRef<(value: string) => void>(() => undefined)
  commitRef.current = (value: string) => {
    navigate(updateParams(params, { [searchKey]: value, page: null }))
  }

  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      if (q !== urlQ) commitRef.current(q)
    } else if (event.key === 'Escape' && q) {
      event.preventDefault()
      event.stopPropagation()
      setQ('')
    }
  }

  // Sync local input when the URL changes externally (back/forward, links).
  useEffect(() => {
    setQ(urlQ)
  }, [urlQ])

  // Debounce input → URL.
  useEffect(() => {
    if (q === urlQ) return
    const handle = setTimeout(() => commitRef.current(q), 250)
    return () => clearTimeout(handle)
  }, [q, urlQ])

  const setFilter = useCallback(
    (key: string, value: string) => {
      navigate(updateParams(params, { [key]: value || null, page: null }))
    },
    [navigate, params],
  )

  const setPage = useCallback(
    (page: number) => {
      navigate(updateParams(params, { page: page <= 1 ? null : String(page) }))
    },
    [navigate, params],
  )

  const clearFilters = useCallback(() => {
    const next = new URLSearchParams(params.toString())
    for (const key of [...managedFilterKeys, 'page']) next.delete(key)
    setQ('')
    navigate(next)
  }, [managedFilterKeys, navigate, params])

  const hasActiveFilters = managedFilterKeys.some((key) => Boolean(params.get(key)))
  const isPanel = presentation === 'panel'
  const avatarFilters = filters.filter((filter) => filter.display === 'avatars')
  const toolbarFilters = filters.filter(
    (filter) => filter.display !== 'avatars' && filter.searchable && filter.toolbar,
  )
  const secondaryFilters = filters.filter(
    (filter) => filter.display !== 'avatars' && !(filter.searchable && filter.toolbar),
  )
  const activeSecondaryFilters = secondaryFilters.flatMap((filter) => {
    const value = params.get(filter.key)
    if (!value) return []
    const option = filter.options.find((item) => item.value === value)
    return option ? [{ key: filter.key, label: `${filter.label}: ${option.label}` }] : []
  })
  const activeSecondaryFilterCount = secondaryFilters.filter((filter) =>
    Boolean(params.get(filter.key)),
  ).length

  const hasControls = searchKey || filters.length > 0
  const hasPagination = pagination && pagination.total > 0 && pagination.total > pagination.pageSize

  if (!hasControls && !hasPagination) return null

  const totalPages = pagination ? Math.max(1, Math.ceil(pagination.total / pagination.pageSize)) : 1
  const from = pagination ? (pagination.page - 1) * pagination.pageSize + 1 : 0
  const to = pagination ? Math.min(pagination.page * pagination.pageSize, pagination.total) : 0
  const savedViewsMenu = savedViewsConfig ? (
    <SavedViewsControl
      config={savedViewsConfig}
      searchKey={searchKey}
      onSearchChange={setQ}
      hasActiveFilters={hasActiveFilters}
      navigate={navigate}
    />
  ) : null

  if (isPanel) {
    return (
      <div className={cn('rounded-xl border border-border bg-card shadow-xs', className)}>
        <div className="flex flex-wrap items-center gap-2 p-3 sm:p-4">
          {searchKey ? (
            <div
              className={cn(
                'relative min-w-0 sm:w-auto sm:max-w-sm sm:min-w-60 sm:flex-1',
                mobileInline ? 'w-auto flex-1' : 'w-full',
              )}
            >
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="h-9 rounded-lg border-border bg-background pr-8 pl-10! text-sm shadow-xs focus-visible:ring-primary/25"
              />
              {q ? (
                <button
                  type="button"
                  onClick={() => setQ('')}
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                  aria-label="Limpiar búsqueda"
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>
          ) : null}

          {avatarFilters.map((filter) => {
            const selectedValue = params.get(filter.key) ?? ''
            return (
              <div
                key={filter.key}
                className="flex h-9 max-w-full min-w-0 items-center gap-1 overflow-x-auto rounded-lg border border-border bg-background px-1.5 shadow-xs"
              >
                {filter.options.map((option) => {
                  const isSelected = selectedValue === option.value
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={isSelected}
                      aria-label={
                        isSelected
                          ? `Quitar filtro de ${option.label}`
                          : `Filtrar por ${option.label}`
                      }
                      title={option.label}
                      onClick={() => setFilter(filter.key, isSelected ? '' : option.value)}
                      className="rounded-full focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                    >
                      <MemberAvatar
                        member={option.avatar ?? null}
                        size="sm"
                        className={cn(
                          'transition-all',
                          isSelected
                            ? 'ring-2 ring-primary ring-offset-2 ring-offset-background'
                            : 'opacity-60 hover:scale-105 hover:opacity-100',
                        )}
                      />
                    </button>
                  )
                })}
              </div>
            )
          })}

          {toolbarFilters.map((filter) => (
            <EntityCombobox
              key={filter.key}
              items={filter.options.map((option) => ({ id: option.value, label: option.label }))}
              value={params.get(filter.key) ?? ''}
              onChange={(value) => setFilter(filter.key, value)}
              placeholder={`${filter.label}: todos`}
              aria-label={filter.label}
              className="h-9 w-full min-w-0 text-sm sm:w-52"
            />
          ))}

          {secondaryFilters.length > 0 ? (
            <PopoverTrigger>
              <PopoverButton
                type="button"
                size="sm"
                variant="outline"
                className={cn(
                  'h-9 shrink-0',
                  activeSecondaryFilterCount > 0 && 'border-primary/30 bg-primary/5 text-primary',
                )}
              >
                <SlidersHorizontal className="size-3.5" />
                Filtros
                {activeSecondaryFilterCount > 0 ? (
                  <span className="rounded-full bg-primary px-1.5 py-px text-[10px] leading-4 text-primary-foreground">
                    {activeSecondaryFilterCount}
                  </span>
                ) : null}
              </PopoverButton>
              <PopoverContent
                placement="bottom start"
                className="w-[min(22rem,calc(100vw-2rem))] p-3"
              >
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">Filtrar el listado</p>
                    <p className="text-xs text-muted-foreground">
                      Acota los resultados por sus atributos.
                    </p>
                  </div>
                  {hasActiveFilters ? (
                    <Button type="button" variant="ghost" size="xs" onClick={clearFilters}>
                      Limpiar filtros
                    </Button>
                  ) : null}
                </div>
                <div className="space-y-2">
                  {secondaryFilters.map((filter) => {
                    const selectedValue = params.get(filter.key) ?? ''
                    return filter.searchable ? (
                      <div
                        key={filter.key}
                        className="grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-2"
                      >
                        <span className="text-xs font-medium text-muted-foreground">
                          {filter.label}
                        </span>
                        <EntityCombobox
                          items={filter.options.map((option) => ({
                            id: option.value,
                            label: option.label,
                          }))}
                          value={selectedValue}
                          onChange={(value) => setFilter(filter.key, value)}
                          placeholder={`${filter.label}: todos`}
                          aria-label={filter.label}
                          className="h-9 text-xs"
                        />
                      </div>
                    ) : (
                      <div
                        key={filter.key}
                        className="grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-2"
                      >
                        <span className="text-xs font-medium text-muted-foreground">
                          {filter.label}
                        </span>
                        <Select
                          value={selectedValue}
                          onChange={(event) => setFilter(filter.key, event.target.value)}
                          aria-label={filter.label}
                          className="h-9 text-xs"
                        >
                          <option value="">{filter.emptyLabel ?? 'Todos'}</option>
                          {filter.options.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </Select>
                      </div>
                    )
                  })}
                </div>
              </PopoverContent>
            </PopoverTrigger>
          ) : null}

          {savedViewsMenu}

          <div
            className={cn(
              'ml-auto flex shrink-0 items-center gap-1',
              mobileInline &&
                (pagination || onExport) &&
                'max-sm:ml-0 max-sm:basis-full max-sm:justify-end',
            )}
          >
            {hasActiveFilters ? (
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                onClick={clearFilters}
                aria-label="Limpiar todos los filtros"
                title="Limpiar filtros"
              >
                <X className="size-3.5" />
              </Button>
            ) : null}
            {onExport ? (
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                onClick={onExport}
                aria-label="Exportar CSV"
                title="Exportar CSV"
              >
                <Download className="size-3.5" />
              </Button>
            ) : null}
            {pagination ? (
              <>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {pagination.total === 0
                    ? 'Sin resultados'
                    : `${from}–${to} de ${pagination.total}`}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage(pagination.page - 1)}
                  aria-label="Página anterior"
                >
                  <ChevronLeft className="size-4" />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={pagination.page >= totalPages}
                  onClick={() => setPage(pagination.page + 1)}
                  aria-label="Página siguiente"
                >
                  <ChevronRight className="size-4" />
                </Button>
              </>
            ) : null}
          </div>
        </div>
        {activeSecondaryFilters.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-border/70 px-3 py-2 sm:px-4">
            <span className="mr-1 text-xs text-muted-foreground">Activos:</span>
            {activeSecondaryFilters.map((filter) => (
              <button
                key={filter.key}
                type="button"
                onClick={() => setFilter(filter.key, '')}
                aria-label={`Quitar filtro ${filter.label}`}
                className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/5 px-2 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                {filter.label}
                <X className="size-3" aria-hidden />
              </button>
            ))}
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <div className={cn('flex flex-col', 'border-b border-border', className)}>
      <div className={cn('flex flex-wrap items-center', 'gap-2 px-3 py-2')}>
        {searchKey ? (
          <div className={cn('relative w-full min-w-32 flex-1', 'sm:max-w-56')}>
            <Search
              className={cn(
                'pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground',
              )}
              aria-hidden
            />
            <Input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className={cn('text-sm', 'h-8 pl-10!')}
            />
            {q ? (
              <button
                type="button"
                onClick={() => setQ('')}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                aria-label="Limpiar búsqueda"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
          </div>
        ) : null}

        <div className={cn('flex min-w-0 flex-wrap items-center gap-2')}>
          {filters.map((f) => {
            const selectedValue = params.get(f.key) ?? ''

            if (f.display === 'avatars') {
              return (
                <div key={f.key} className={cn('flex items-center gap-1')}>
                  <span className="mr-0.5 text-xs font-medium text-muted-foreground">
                    {f.label}
                  </span>
                  {f.options.map((option) => {
                    const isSelected = selectedValue === option.value
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={isSelected}
                        aria-label={
                          isSelected
                            ? `Quitar filtro de ${option.label}`
                            : `Filtrar por ${option.label}`
                        }
                        title={option.label}
                        onClick={() => setFilter(f.key, isSelected ? '' : option.value)}
                        className="rounded-full focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                      >
                        <MemberAvatar
                          member={option.avatar ?? null}
                          size="sm"
                          className={cn(
                            'transition-all',
                            isSelected
                              ? 'ring-2 ring-primary ring-offset-2 ring-offset-background'
                              : 'opacity-60 hover:scale-105 hover:opacity-100',
                          )}
                        />
                      </button>
                    )
                  })}
                </div>
              )
            }

            return f.searchable ? (
              <EntityCombobox
                key={f.key}
                items={f.options.map((o) => ({ id: o.value, label: o.label }))}
                value={selectedValue}
                onChange={(value) => setFilter(f.key, value)}
                placeholder={`${f.label}: todos`}
                aria-label={f.label}
                className={cn('max-w-45 min-w-30 flex-1 text-xs sm:flex-none', 'h-8')}
              />
            ) : (
              <Select
                key={f.key}
                value={selectedValue}
                onChange={(e) => setFilter(f.key, e.target.value)}
                aria-label={f.label}
                className={cn('max-w-45 min-w-30 flex-1 text-xs font-medium sm:flex-none', 'h-8')}
              >
                <option value="">
                  {f.label}: {f.emptyLabel ?? 'todos'}
                </option>
                {f.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            )
          })}
          {savedViewsMenu}
        </div>

        <div className={cn('ml-auto flex shrink-0 items-center gap-1')}>
          {hasActiveFilters ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className={cn('text-xs text-muted-foreground', 'h-8')}
              onClick={clearFilters}
            >
              <X className="size-3.5" />
              Limpiar
            </Button>
          ) : null}
          {onExport ? (
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              onClick={onExport}
              aria-label="Exportar CSV"
              title="Exportar CSV"
            >
              <Download className="size-3.5" />
            </Button>
          ) : null}
          {pagination ? (
            <>
              <span className="text-xs text-muted-foreground tabular-nums">
                {pagination.total === 0 ? 'Sin resultados' : `${from}–${to} de ${pagination.total}`}
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={pagination.page <= 1}
                onClick={() => setPage(pagination.page - 1)}
                aria-label="Página anterior"
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={pagination.page >= totalPages}
                onClick={() => setPage(pagination.page + 1)}
                aria-label="Página siguiente"
              >
                <ChevronRight className="size-4" />
              </Button>
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}
