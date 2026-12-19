'use client'

import { Table, TableFooter } from '@doscientos/ui/table'
import { ArrowDown, ArrowRight, ArrowUp, Download, Plus } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { cn } from '@/lib/utils'

import { ListColumnHeader, useListSort } from './list-column-header'
import { exportToCSV, rowLabel } from './list-csv'
import type { BulkAction, ListColumn, ListPageProps } from './list-page'
import { startNavProgress } from './nav-progress'

function hasTextSelection(): boolean {
  const selection = window.getSelection()
  return !!selection && !selection.isCollapsed && selection.toString().trim().length > 0
}

type ListTableProps<Data, Key extends string> = Pick<
  ListPageProps<Data, Key>,
  | 'title'
  | 'totals'
  | 'columns'
  | 'sortState'
  | 'rows'
  | 'mobileRow'
  | 'onRowClick'
  | 'addHref'
  | 'addLabel'
  | 'bulkActions'
  | 'exportFilename'
> & {
  allColumns?: ListColumn<Key>[]
  compact?: boolean
  onSort?: (key: string, dir: 'asc' | 'desc') => void
}

export function ListTable<Data, Key extends string>(props: ListTableProps<Data, Key>) {
  const router = useRouter()
  const { params, changeSort } = useListSort()
  const sortState = props.sortState ?? {
    sort: params.get('sort') ?? '',
    dir: params.get('dir') === 'desc' ? 'desc' : 'asc',
  }
  return <ListTableBody {...props} sortState={sortState} onSort={changeSort} router={router} />
}

export function ListTableBody<Data, Key extends string>({
  router,
  title,
  columns,
  allColumns = columns,
  totals,
  compact,
  onSort,
  sortState,
  rows,
  mobileRow,
  onRowClick,
  addHref,
  addLabel,
  bulkActions = [],
  exportFilename,
}: ListTableProps<Data, Key> & {
  router?: ReturnType<typeof useRouter>
  onSort: (key: string, dir: 'asc' | 'desc') => void
}) {
  const changeSort = onSort
  const sort = sortState?.sort
  const ascending = sortState?.dir !== 'desc'
  const sortableColumns = allColumns.filter((column) => column.sortKey)
  const mobileSort = sortableColumns.find((column) => column.sortKey === sort)?.sortKey ?? ''
  const SortIcon = ascending ? ArrowUp : ArrowDown
  const prefetched = useRef(new Set<string>())
  const intentTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const cancelPrefetch = () => {
    if (intentTimer.current) clearTimeout(intentTimer.current)
  }
  useEffect(
    () => () => {
      if (intentTimer.current) clearTimeout(intentTimer.current)
    },
    [],
  )
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [runningBulkAction, setRunningBulkAction] = useState<string | null>(null)
  const [bulkError, setBulkError] = useState<string | null>(null)
  const prefetchRow = (href?: string) => {
    cancelPrefetch()
    if (!href || onRowClick || prefetched.current.has(href)) return
    // Scrolling through rows is not intent to open every detail page.
    intentTimer.current = setTimeout(() => {
      prefetched.current.add(href)
      router?.prefetch(href)
    }, 140)
  }
  const openRow = (row: ListPageProps<Data, Key>['rows'][number], newTab: boolean) => {
    if (onRowClick) {
      onRowClick(row)
      return
    }
    if (!row.href) return
    if (newTab) {
      window.open(row.href, '_blank', 'noopener')
      return
    }
    startNavProgress(row.href)
    router?.push(row.href)
  }
  // Drop selections that are no longer present (filters, pagination, deletions).
  useEffect(() => {
    const ids = new Set(rows.map((row) => row.id))
    setSelectedIds((current) => {
      const next = current.filter((id) => ids.has(id))
      return next.length === current.length ? current : next
    })
  }, [rows])

  const visibleIds = rows.map((row) => row.id)
  const selectedVisibleCount = visibleIds.filter((id) => selectedIds.includes(id)).length
  const allVisibleSelected = visibleIds.length > 0 && selectedVisibleCount === visibleIds.length

  function toggleVisibleSelection(checked: boolean) {
    setBulkError(null)
    setSelectedIds((current) => {
      if (checked) return [...new Set([...current, ...visibleIds])]
      return current.filter((id) => !visibleIds.includes(id))
    })
  }

  function toggleRowSelection(id: string, checked: boolean) {
    setBulkError(null)
    setSelectedIds((current) =>
      checked ? [...new Set([...current, id])] : current.filter((selected) => selected !== id),
    )
  }

  async function runBulkAction(action: BulkAction) {
    if (selectedIds.length === 0 || runningBulkAction) return
    setRunningBulkAction(action.label)
    setBulkError(null)
    try {
      await action.onAction(selectedIds)
      setSelectedIds([])
    } catch (error) {
      setBulkError(error instanceof Error ? error.message : 'No se pudo completar la acción')
    } finally {
      setRunningBulkAction(null)
    }
  }

  function exportSelectedRows() {
    const selectedRows = rows.filter((row) => selectedIds.includes(row.id))
    if (selectedRows.length === 0) return
    exportToCSV(allColumns, selectedRows, `${exportFilename ?? 'seleccionadas'}-seleccionadas`)
  }

  const hasRowActions = rows.some((row) => row.rowActions != null)
  const span = columns.length + Number(bulkActions.length > 0) + Number(hasRowActions)
  return (
    <>
      {bulkActions.length > 0 && selectedIds.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-primary/[0.04] px-4 py-2.5">
          <span className="text-sm font-medium">{selectedIds.length} seleccionadas</span>
          {bulkActions.map((action) => {
            const Icon = action.icon
            return (
              <Button
                key={action.label}
                size="sm"
                variant={action.variant ?? 'outline'}
                disabled={runningBulkAction !== null}
                onClick={() => void runBulkAction(action)}
              >
                {Icon ? <Icon className="mr-1.5 size-3.5" /> : null}
                {runningBulkAction === action.label ? 'Aplicando…' : action.label}
              </Button>
            )
          })}
          {exportFilename ? (
            <Button size="sm" variant="outline" onClick={exportSelectedRows}>
              <Download className="mr-1.5 size-3.5" />
              Exportar seleccionadas
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" onClick={() => setSelectedIds([])}>
            Cancelar
          </Button>
          {bulkError ? (
            <span role="alert" className="text-xs text-destructive">
              {bulkError}
            </span>
          ) : null}
        </div>
      ) : null}

      {mobileRow ? (
        <div className="flex flex-col gap-2 p-3 sm:hidden">
          {sortableColumns.length > 0 ? (
            <div className="flex items-center gap-2">
              <Select
                aria-label="Ordenar por"
                value={mobileSort}
                onChange={(event) => changeSort(event.target.value, 'asc')}
                className="h-11 min-w-0 flex-1 text-sm"
              >
                <option value="" disabled>
                  Orden predeterminado
                </option>
                {sortableColumns.map((column) => (
                  <option key={column.key} value={column.sortKey}>
                    {column.label}
                  </option>
                ))}
              </Select>
              <Button
                variant="outline"
                size="icon"
                className="size-11"
                disabled={!mobileSort}
                aria-label={
                  ascending ? 'Cambiar a orden descendente' : 'Cambiar a orden ascendente'
                }
                onClick={() => changeSort(mobileSort, ascending ? 'desc' : 'asc')}
              >
                <SortIcon className="size-4" aria-hidden />
              </Button>
            </div>
          ) : null}
          {bulkActions.length > 0 ? (
            <label className="flex min-h-11 items-center gap-2 text-sm text-muted-foreground">
              <input
                type="checkbox"
                ref={(el) => {
                  if (el) el.indeterminate = selectedVisibleCount > 0 && !allVisibleSelected
                }}
                checked={allVisibleSelected}
                onChange={(event) => toggleVisibleSelection(event.target.checked)}
              />
              Seleccionar esta página
            </label>
          ) : null}
          {rows.map((row) => (
            <div key={row.id} className="flex min-w-0 items-start gap-2">
              {bulkActions.length > 0 ? (
                <label className="flex min-h-11 w-7 shrink-0 items-center justify-center">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(row.id)}
                    onChange={(event) => toggleRowSelection(row.id, event.target.checked)}
                    aria-label={`Seleccionar ${rowLabel(columns, row)}`}
                  />
                </label>
              ) : null}
              <div className="min-w-0 flex-1">{mobileRow(row)}</div>
            </div>
          ))}
          {addHref ? (
            <Link
              href={addHref}
              className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
            >
              <Plus className="size-4 shrink-0" />
              {addLabel ?? 'Añadir nuevo'}
            </Link>
          ) : null}
        </div>
      ) : null}
      {mobileRow && totals?.length ? (
        <div className="space-y-2 border-t border-border bg-muted/40 px-3 py-3 text-sm sm:hidden">
          {totals.map((total) => (
            <div key={total.label} className="flex items-start justify-between gap-3">
              <span className="text-muted-foreground">{total.label}</span>
              <span className="text-right font-semibold tabular-nums">
                {allColumns.map((column) =>
                  total.values[column.key] != null ? (
                    <span key={column.key} className="block">
                      {total.values[column.key]}
                    </span>
                  ) : null,
                )}
              </span>
            </div>
          ))}
        </div>
      ) : null}
      <Table
        aria-label={title}
        density={compact ? 'compact' : 'comfortable'}
        className="w-full min-w-max text-sm sm:min-w-full"
        containerClassName={cn(
          'max-w-full overflow-x-auto overscroll-x-contain rounded-lg border-0',
          mobileRow && 'hidden sm:block',
        )}
      >
        <thead>
          <tr className="border-b border-border bg-muted/45">
            {bulkActions.length > 0 ? (
              <th scope="col" className="w-px px-3 py-1.5">
                <input
                  type="checkbox"
                  ref={(el) => {
                    if (el) el.indeterminate = selectedVisibleCount > 0 && !allVisibleSelected
                  }}
                  checked={allVisibleSelected}
                  onChange={(event) => toggleVisibleSelection(event.target.checked)}
                  aria-label="Seleccionar esta página"
                />
              </th>
            ) : null}
            {columns.map((column) => {
              const right = column.align === 'right'
              const direction =
                column.sortKey && column.sortKey === sort
                  ? ascending
                    ? 'ascending'
                    : 'descending'
                  : undefined
              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={direction}
                  style={column.minWidth ? { minWidth: column.minWidth } : undefined}
                  className={cn(
                    'px-3 py-1.5 text-xs font-medium whitespace-nowrap text-muted-foreground sm:px-4',
                    right ? 'text-right' : 'text-left',
                  )}
                >
                  <ListColumnHeader column={column} direction={direction} onSort={changeSort} />
                </th>
              )
            })}
            {hasRowActions && <th scope="col" className="w-px px-3 py-1.5" aria-label="Acciones" />}
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {rows.map((row) => {
            if (row.editor)
              return (
                <tr key={row.id}>
                  <td className="bg-muted/40 px-4 py-3" colSpan={span}>
                    {row.editor}
                  </td>
                </tr>
              )
            const isClickable = !!(onRowClick || row.href)
            return (
              <tr
                key={row.id}
                onClick={(event) => {
                  if (
                    event.target instanceof Element &&
                    event.target.closest(
                      'a, button, input, select, textarea, label, [role="button"]',
                    )
                  )
                    return
                  if (hasTextSelection()) return
                  openRow(row, event.metaKey || event.ctrlKey)
                }}
                onAuxClick={(event) => {
                  if (event.button !== 1 || !row.href || onRowClick) return
                  if (event.target instanceof Element && event.target.closest('a')) return
                  openRow(row, true)
                }}
                onMouseEnter={() => prefetchRow(row.href)}
                onMouseLeave={cancelPrefetch}
                onFocus={() => prefetchRow(row.href)}
                onBlur={cancelPrefetch}
                className={cn(
                  'group transition-colors focus-within:bg-muted/40 hover:bg-muted/40',
                  isClickable && 'cursor-pointer',
                  selectedIds.includes(row.id) && 'bg-primary/5',
                )}
              >
                {bulkActions.length > 0 ? (
                  <td className="px-3 align-middle">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(row.id)}
                      onChange={(event) => toggleRowSelection(row.id, event.target.checked)}
                      aria-label={`Seleccionar ${rowLabel(columns, row)}`}
                    />
                  </td>
                ) : null}
                {columns.map((column, colIdx) => {
                  const isFirst = colIdx === 0
                  const right = column.align === 'right'
                  return (
                    <td
                      key={column.key}
                      className={cn(
                        'px-3 align-middle sm:px-4',
                        compact ? 'py-1' : 'py-2.5',
                        isFirst ? 'font-medium text-foreground' : 'text-muted-foreground',
                        right && 'text-right whitespace-nowrap tabular-nums',
                      )}
                    >
                      {isFirst && row.href ? (
                        <Link
                          href={row.href}
                          prefetch={false}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1.5 rounded-sm underline-offset-2 group-hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                        >
                          {row.cells[column.key]?.content ?? (
                            <span className="text-muted-foreground/40">—</span>
                          )}
                          <ArrowRight
                            aria-hidden
                            className="size-3.5 shrink-0 opacity-0 group-focus-within:opacity-60 group-hover:opacity-60"
                          />
                        </Link>
                      ) : (
                        (() => {
                          const c = row.cells[column.key]?.content
                          return c == null || c === '—' ? (
                            <span className="text-muted-foreground/40">—</span>
                          ) : (
                            c
                          )
                        })()
                      )}
                    </td>
                  )
                })}
                {hasRowActions && (
                  <td
                    className="w-px px-3 py-1 text-right align-middle"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {row.rowActions}
                  </td>
                )}
              </tr>
            )
          })}
          {addHref && (
            <tr>
              <td colSpan={span} className="px-2 py-1.5">
                <Link
                  href={addHref}
                  className="flex w-full items-center gap-2 rounded-md border border-dashed border-border px-3 py-2 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
                >
                  <Plus className="size-3.5 shrink-0" />
                  {addLabel ?? 'Añadir nuevo'}
                </Link>
              </td>
            </tr>
          )}
        </tbody>
        {totals?.length ? (
          <TableFooter className="border-t border-border bg-muted/50">
            {totals.map((total) => {
              const hasVisibleValue = columns.some((column) => total.values[column.key] != null)
              return (
                <tr key={total.label} className="border-t border-border/70">
                  {hasVisibleValue ? (
                    <>
                      {bulkActions.length ? <td /> : null}
                      {columns.map((column, index) =>
                        index === 0 ? (
                          <th
                            key={column.key}
                            scope="row"
                            className="px-3 py-3 text-left text-xs font-semibold whitespace-nowrap sm:px-4"
                          >
                            {total.label}
                          </th>
                        ) : (
                          <td
                            key={column.key}
                            className="px-3 py-3 text-right font-semibold whitespace-nowrap tabular-nums sm:px-4"
                          >
                            {total.values[column.key]}
                          </td>
                        ),
                      )}
                      {hasRowActions ? <td /> : null}
                    </>
                  ) : (
                    <td colSpan={span} className="px-3 py-3 sm:px-4">
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-xs font-semibold">{total.label}</span>
                        <span className="flex gap-4 font-semibold tabular-nums">
                          {allColumns.map((column) =>
                            total.values[column.key] != null ? (
                              <span key={column.key}>
                                {column.label} · {total.values[column.key]}
                              </span>
                            ) : null,
                          )}
                        </span>
                      </div>
                    </td>
                  )}
                </tr>
              )
            })}
          </TableFooter>
        ) : null}
      </Table>
    </>
  )
}
