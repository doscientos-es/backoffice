'use client'

import { ArrowDown, ArrowUp, ListFilter, TriangleAlert } from 'lucide-react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { type ReactNode, useCallback, useMemo, useTransition } from 'react'

import {
  type FilterConfig,
  ListControls,
  type ListControlsProps,
  ListPagination,
} from '@/components/layout/list-controls'
import { exportToCSV } from '@/components/layout/list-csv'
import { useListScroll } from '@/components/layout/list-scroll'
import { ListTable } from '@/components/layout/list-table'
import { startNavProgress } from '@/components/layout/nav-progress'
import { type BreadcrumbEntry, PageHeader } from '@/components/layout/page-header'
import { useTableSettings } from '@/components/layout/table-settings'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty-state'

type ListValue = string | number | null | undefined

/** A cell owns its display and export value; columns select cells by name. */
export type ListCell = { content: ReactNode; value?: ListValue }
export type ListColumn<Key extends string = string> = {
  key: Key
  label: string
  fixed?: boolean
  sortKey?: string
  align?: 'left' | 'right'
  minWidth?: string
}
export type ListTotals<Key extends string = string> = {
  label: string
  values: Partial<Record<Key, ReactNode>>
}
export type ListRow<Data = undefined, Key extends string = string> = {
  id: string
  href?: string
  cells: Record<Key, ListCell>
  data?: Data
  rowActions?: ReactNode
  editor?: ReactNode
}
export type BulkAction = {
  label: string
  icon?: React.ComponentType<{ className?: string }>
  variant?: 'default' | 'destructive'
  onAction: (ids: string[]) => void | Promise<void>
}
export type ListPageProps<Data = undefined, Key extends string = string> = {
  title: string
  description?: string
  summary?: ReactNode
  breadcrumbs?: BreadcrumbEntry[]
  columns: ListColumn<Key>[]
  rows: ListRow<Data, Key>[]
  totals?: ListTotals<Key>[]
  empty: string
  emptyDescription?: string
  filteredEmpty?: string
  emptyAction?: ReactNode
  error?: string
  actions?: ReactNode
  searchKey?: string
  searchPlaceholder?: string
  filters?: FilterConfig[]
  pagination?: ListControlsProps['pagination']
  sortState?: { sort: string; dir: 'asc' | 'desc' }
  savedViews?: ListControlsProps['savedViews']
  controlsPresentation?: ListControlsProps['presentation']
  controlsMobileInline?: ListControlsProps['mobileInline']
  mobileRow?: (row: ListRow<Data, Key>) => ReactNode
  onRowClick?: (row: ListRow<Data, Key>) => void
  addHref?: string
  addLabel?: string
  exportFilename?: string
  bulkActions?: BulkAction[]
}

export function ListPage<Data, Key extends string>({
  title,
  description,
  summary,
  breadcrumbs,
  columns,
  rows,
  totals,
  empty,
  emptyDescription,
  filteredEmpty,
  emptyAction,
  error,
  actions,
  searchKey,
  searchPlaceholder,
  filters,
  pagination,
  sortState,
  savedViews,
  controlsPresentation = 'panel',
  controlsMobileInline,
  mobileRow,
  onRowClick,
  addHref,
  addLabel,
  exportFilename,
  bulkActions = [],
}: ListPageProps<Data, Key>) {
  const router = useRouter()
  const [retrying, startRetry] = useTransition()
  const pathname = usePathname()
  const urlParams = useSearchParams()
  const settings = useTableSettings(pathname, columns, !!mobileRow)
  const tableRef = useListScroll(`${pathname}?${urlParams}`)
  const sort = sortState?.sort ?? urlParams.get('sort')
  const ascending = (sortState?.dir ?? urlParams.get('dir')) !== 'desc'
  const OrderIcon = ascending ? ArrowUp : ArrowDown
  const hiddenSort =
    sort && !settings.visible.some((column) => column.sortKey === sort)
      ? columns.find((column) => column.sortKey === sort)
      : undefined
  const filterKeys = useMemo(
    () => [
      ...new Set([
        ...(searchKey ? [searchKey] : []),
        ...(filters ?? []).map((filter) => filter.key),
        ...(savedViews?.filterKeys ?? []),
      ]),
    ],
    [filters, savedViews?.filterKeys, searchKey],
  )
  const hasActiveFilters = filterKeys.some((key) => Boolean(urlParams.get(key)))

  const clearAllFilters = useCallback(() => {
    const next = new URLSearchParams(urlParams.toString())
    for (const key of [...filterKeys, 'page']) next.delete(key)
    const query = next.toString()
    startNavProgress()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }, [filterKeys, pathname, router, urlParams])

  const hasControls =
    !!searchKey || !!filters?.length || !!settings.control || !!savedViews || !!exportFilename

  return (
    <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
      <PageHeader
        title={title}
        description={description}
        breadcrumbs={breadcrumbs}
        actions={actions}
      />

      {summary}

      <div
        ref={tableRef}
        data-table-view
        className="min-w-0 scroll-mt-3 rounded-lg border border-border bg-card shadow-xs"
      >
        {hasControls ? (
          <ListControls
            searchKey={searchKey ?? ''}
            searchPlaceholder={searchPlaceholder}
            filters={filters}
            settings={settings.control}
            sortHint={
              hiddenSort ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                  <OrderIcon className="size-3.5" aria-hidden />
                  Orden por {hiddenSort.label} · {ascending ? 'ascendente' : 'descendente'}
                </span>
              ) : null
            }
            savedViews={savedViews}
            presentation={controlsPresentation}
            mobileInline={controlsMobileInline}
            className={
              controlsPresentation === 'panel'
                ? 'rounded-none border-x-0 border-t-0 shadow-none'
                : undefined
            }
            onExport={
              !error && rows.length > 0 && exportFilename
                ? () => exportToCSV(columns, rows, exportFilename)
                : undefined
            }
          />
        ) : null}

        {error ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 px-5 py-6">
            <div className="flex items-start gap-2 text-sm text-foreground">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
              <div>
                <p className="font-medium">No se pudo cargar la lista</p>
                <p className="text-muted-foreground">{error}</p>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={retrying}
              onClick={() => startRetry(() => router.refresh())}
            >
              {retrying ? 'Reintentando…' : 'Reintentar'}
            </Button>
          </div>
        ) : rows.length === 0 ? (
          <Empty className="border-0 py-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ListFilter aria-hidden />
              </EmptyMedia>
              <EmptyTitle>
                {hasActiveFilters
                  ? (filteredEmpty ?? 'No hay resultados con estos filtros')
                  : pagination && pagination.page > 1
                    ? 'No hay registros en esta página'
                    : empty}
              </EmptyTitle>
              {hasActiveFilters ? (
                <EmptyDescription>Prueba otra búsqueda o quita los filtros.</EmptyDescription>
              ) : emptyDescription ? (
                <EmptyDescription>{emptyDescription}</EmptyDescription>
              ) : null}
            </EmptyHeader>
            {hasActiveFilters ? (
              <EmptyContent>
                <Button size="sm" variant="outline" onClick={clearAllFilters}>
                  Limpiar filtros
                </Button>
              </EmptyContent>
            ) : pagination && pagination.page > 1 ? (
              <EmptyContent>
                <Button size="sm" variant="outline" onClick={clearAllFilters}>
                  Volver a la primera página
                </Button>
              </EmptyContent>
            ) : emptyAction ? (
              <EmptyContent>{emptyAction}</EmptyContent>
            ) : null}
          </Empty>
        ) : (
          <ListTable
            title={title}
            columns={settings.visible}
            allColumns={columns}
            compact={settings.compact}
            totals={totals}
            sortState={sortState}
            rows={rows}
            mobileRow={settings.showCards ? mobileRow : undefined}
            onRowClick={onRowClick}
            addHref={addHref}
            addLabel={addLabel}
            bulkActions={bulkActions}
            exportFilename={exportFilename}
          />
        )}
        {!error && pagination && rows.length > 0 ? (
          <ListPagination pagination={pagination} />
        ) : null}
      </div>
    </div>
  )
}
