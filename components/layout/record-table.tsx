'use client'

import { type ReactNode, useMemo, useState } from 'react'

import { Button } from '@/components/ui/button'
import { formatAmount, sumMoney } from '@/lib/finance/list-totals'
import { cn } from '@/lib/utils'

import { TablePagination, TableToolbar } from './list-controls'
import type { ListColumn, ListTotals } from './list-page'
import { ListTableBody } from './list-table'
import { useTableSettings } from './table-settings'

type Value = string | number | null | undefined
type RecordCell = Value | { value: Value; content: ReactNode; search?: string }
type RecordRow = {
  id: string
  cells: Record<string, RecordCell>
  rowActions?: ReactNode
  editor?: ReactNode
}
export type RecordColumn = ListColumn & {
  /** Text options are built from authorized values, never from rendered markup. */
  filter?: boolean
  sortable?: boolean
  format?: 'money' | 'number' | 'hours' | 'percent'
  total?: 'sum' | { numerator: string; denominator: string; scale?: number }
}
type Props = {
  view: string
  title: string
  columns: RecordColumn[]
  rows: RecordRow[]
  empty?: string
  placeholder?: string
  totalLabel?: string
  pageSize?: number
  className?: string
  /** Optional for an existing URL search that already covers these rows. */
  searchable?: boolean
}

const numbers = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 })
const hours = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true })

function raw(cell: RecordCell): Value {
  return cell && typeof cell === 'object' ? cell.value : cell
}

function format(value: Value, type?: RecordColumn['format']): ReactNode {
  if (value == null) return null
  if (typeof value !== 'number') return value
  if (type === 'money') return formatAmount(value)
  if (type === 'hours') return `${hours.format(value)} h`
  if (type === 'percent') return `${numbers.format(value)} %`
  return numbers.format(value)
}

function normalize(value: Value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
}

function sum(rows: RecordRow[], key: string, money = false) {
  if (money) return sumMoney(rows, (row) => raw(row.cells[key]))
  let total: number | null = null
  for (const row of rows) {
    const value = raw(row.cells[key])
    if (typeof value === 'number' && Number.isFinite(value)) total = (total ?? 0) + value
  }
  return total
}

function footer(
  rows: RecordRow[],
  columns: RecordColumn[],
  label: string,
): ListTotals[] | undefined {
  const values: Record<string, ReactNode> = {}
  for (const column of columns) {
    if (!column.total) continue
    let amount: number | null
    if (column.total === 'sum') amount = sum(rows, column.key, column.format === 'money')
    else {
      const { numerator, denominator, scale = 1 } = column.total
      const top = sum(rows, numerator, columns.find((c) => c.key === numerator)?.format === 'money')
      const bottom = sum(
        rows,
        denominator,
        columns.find((c) => c.key === denominator)?.format === 'money',
      )
      amount = top != null && bottom ? (top * scale) / bottom : null
    }
    values[column.key] = format(amount, column.format) ?? '—'
  }
  return Object.keys(values).length ? [{ label, values }] : undefined
}

/** Use only when the complete comparison set is already loaded. Paged data uses ListPage. */
export function RecordTable({
  view,
  title,
  columns,
  rows,
  empty = 'No hay registros.',
  placeholder,
  totalLabel,
  className,
  searchable = true,
  pageSize = 50,
}: Props) {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [criteria, setCriteria] = useState<Record<string, string>>({})
  const [order, setOrder] = useState<{ sort: string; dir: 'asc' | 'desc' }>({
    sort: '',
    dir: 'asc',
  })
  const schema = useMemo(
    () =>
      columns.map((c) => ({
        ...c,
        sortKey: c.sortable === false ? undefined : c.key,
        align: c.align ?? (c.format ? ('right' as const) : ('left' as const)),
      })),
    [columns],
  )
  const settings = useTableSettings(view, schema)
  const filters = useMemo(
    () =>
      schema
        .filter((c) => c.filter)
        .map(({ key, label }) => {
          const options = new Set(
            rows.map((row) => String(raw(row.cells[key]) ?? '')).filter(Boolean),
          )
          return {
            key,
            label,
            options: [...options].sort(collator.compare).map((value) => ({ value, label: value })),
          }
        }),
    [rows, schema],
  )
  const search = normalize(query.trim())
  const filtered = useMemo(() => {
    const matching = rows.filter((row) => {
      if (
        !filters.every((f) => !criteria[f.key] || String(raw(row.cells[f.key])) === criteria[f.key])
      )
        return false
      return (
        !search ||
        schema.some(({ key }) => {
          const cell = row.cells[key]
          return (
            normalize(raw(cell)).includes(search) ||
            (!!cell && typeof cell === 'object' && normalize(cell.search).includes(search))
          )
        })
      )
    })
    if (!order.sort) return matching
    return matching.sort((a, b) => {
      const av = raw(a.cells[order.sort])
      const bv = raw(b.cells[order.sort])
      if (av == null || bv == null) return Number(av == null) - Number(bv == null)
      const diff =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : collator.compare(String(av), String(bv))
      return order.dir === 'asc' ? diff : -diff
    })
  }, [rows, schema, filters, criteria, search, order])
  const active = Boolean(search) || filters.some((f) => !!criteria[f.key])
  const hiddenSort =
    order.sort && !settings.visible.some((c) => c.key === order.sort)
      ? schema.find((c) => c.key === order.sort)
      : undefined
  const currentPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)))
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  function clear() {
    setQuery('')
    setCriteria({})
    setPage(1)
  }

  return (
    <div
      data-table-view
      className={cn(
        'max-w-full min-w-0 scroll-mt-3 rounded-lg border border-border bg-card',
        className,
      )}
    >
      <TableToolbar
        query={searchable ? query : undefined}
        searchPlaceholder={placeholder ?? 'Buscar en la tabla…'}
        onQuery={(value) => {
          setQuery(value)
          setPage(1)
        }}
        filters={filters}
        getValue={(key) => criteria[key] ?? ''}
        onFilter={(key, value) => {
          setCriteria((prev) => ({ ...prev, [key]: value }))
          setPage(1)
        }}
        onClear={clear}
        hasActiveFilters={active}
        settings={settings.control}
        sortHint={
          hiddenSort ? (
            <span className="text-xs text-muted-foreground">
              Orden por {hiddenSort.label} · {order.dir === 'asc' ? 'ascendente' : 'descendente'}
            </span>
          ) : null
        }
        className="rounded-none border-x-0 border-t-0 bg-transparent"
      />
      {filtered.length ? (
        <ListTableBody
          title={title}
          columns={settings.visible}
          allColumns={schema}
          compact={settings.compact}
          sortState={order}
          onSort={(sort, dir) => {
            setOrder({ sort, dir })
            setPage(1)
          }}
          totals={footer(filtered, schema, active ? 'Total filtrado' : (totalLabel ?? 'Total'))}
          rows={pageRows.map((row) => ({
            id: row.id,
            rowActions: row.rowActions,
            editor: row.editor,
            cells: Object.fromEntries(
              schema.map((column) => {
                const cell = row.cells[column.key]
                return [
                  column.key,
                  cell && typeof cell === 'object'
                    ? cell
                    : { value: cell, content: format(cell, column.format) },
                ]
              }),
            ),
          }))}
        />
      ) : (
        <div
          className="flex flex-col items-center gap-2 p-6 text-center text-sm text-muted-foreground"
          role="status"
        >
          {active ? (
            <>
              No hay coincidencias. Prueba otra búsqueda.
              <Button type="button" size="sm" variant="outline" onClick={clear}>
                Limpiar filtros
              </Button>
            </>
          ) : (
            empty
          )}
        </div>
      )}
      {filtered.length > pageSize ? (
        <TablePagination
          page={currentPage}
          pageSize={pageSize}
          total={filtered.length}
          go={setPage}
        />
      ) : null}
    </div>
  )
}
