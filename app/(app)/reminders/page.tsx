import type { Metadata } from 'next'

import { ListPage } from '@/components/layout/list-page'
import { requireUser } from '@/lib/auth'
import { createServerClient } from '@/lib/supabase/server'
import { formatDateTime } from '@/lib/utils'
import {
  escapeIlike,
  parseEnumParam,
  parsePage,
  parseSortParam,
  parseStringParam,
} from '@/lib/utils/search-params'

import { ReminderRowActions } from './reminder-row-actions'

export const metadata: Metadata = { title: 'Recordatorios · doscientos' }
export const dynamic = 'force-dynamic'

const PAGE_SIZE = 25

const STATUS_OPTIONS = [
  { value: 'pending', label: 'Pendientes' },
  { value: 'completed', label: 'Completados' },
]

const SORT_COLUMNS = ['title', 'start_at', 'completed_at']

export default async function RemindersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireUser()
  const sp = await searchParams
  const q = parseStringParam(sp, 'q')
  const status = parseEnumParam(
    sp,
    'status',
    STATUS_OPTIONS.map((s) => s.value),
  )
  const page = parsePage(sp)
  const { sort, dir } = parseSortParam(sp, SORT_COLUMNS, 'start_at')
  const from = (page - 1) * PAGE_SIZE
  const to = from + PAGE_SIZE - 1

  const supabase = await createServerClient()
  let query = supabase
    .from('tasks')
    .select('id, title, start_at, completed_at', { count: 'exact' })
    .eq('kind', 'reminder')

  if (q.length > 0) query = query.ilike('title', `%${escapeIlike(q)}%`)
  if (status === 'pending') query = query.is('completed_at', null)
  else if (status === 'completed') query = query.not('completed_at', 'is', null)

  const { data, error, count } = await query
    .order(sort, { ascending: dir === 'asc', nullsFirst: false })
    .order('id')
    .range(from, to)

  return (
    <ListPage
      title="Recordatorios"
      empty={q || status ? 'Sin coincidencias.' : 'Aún no hay recordatorios.'}
      error={error?.message}
      searchKey="q"
      searchPlaceholder="Buscar por título…"
      filters={[{ key: 'status', label: 'Estado', options: STATUS_OPTIONS }]}
      sortState={{ sort, dir }}
      pagination={{ page, pageSize: PAGE_SIZE, total: count ?? 0 }}
      columns={[
        { key: 'titulo', label: 'Título', sortKey: 'title' },
        { key: 'recordar_el', label: 'Recordar el', sortKey: 'start_at' },
        { key: 'completado', label: 'Completado', sortKey: 'completed_at' },
        { key: 'actions', label: '', align: 'right' },
      ]}

      rows={
        data?.map((r) => ({
          id: r.id as string,
          cells: {
            titulo: { content: r.title as string },
            recordar_el: { content: formatDateTime(r.start_at as string) },
            completado: {
              content: r.completed_at ? formatDateTime(r.completed_at as string) : '—',
            },
            actions: {
              content: (
                <ReminderRowActions
                  key={r.id}
                  reminderId={r.id as string}
                  completedAt={(r.completed_at as string | null) ?? null}
                />
              ),
            },
          },
        })) ?? []
      }
    />
  )
}
