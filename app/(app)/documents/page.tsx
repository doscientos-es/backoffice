import type { Metadata } from 'next'

import { ListPage } from '@/components/layout/list-page'
import { requireUser } from '@/lib/auth'
import { documentSize, sizeTotals, type SizeRow } from '@/lib/documents/list-size'
import { matchingRows } from '@/lib/supabase/read-list'
import { createServerClient } from '@/lib/supabase/server'
import { formatDate } from '@/lib/utils'
import {
  escapeIlike,
  parseEnumParam,
  parsePage,
  parseSortParam,
  parseStringParam,
} from '@/lib/utils/search-params'

export const metadata: Metadata = { title: 'Documentos · doscientos' }
export const dynamic = 'force-dynamic'

const PAGE_SIZE = 25

const DOCUMENT_SORT_COLUMNS = ['name', 'mime_type', 'size_bytes', 'created_at'] as const
const FORMATS = [
  { value: 'pdf', label: 'PDF' },
  { value: 'image', label: 'Imágenes' },
  { value: 'video', label: 'Vídeos' },
  { value: 'audio', label: 'Audio' },
  { value: 'text', label: 'Texto' },
]

export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireUser()
  const sp = await searchParams
  const q = parseStringParam(sp, 'q')
  const format = parseEnumParam(
    sp,
    'format',
    FORMATS.map((f) => f.value),
  )
  const page = parsePage(sp)
  const { sort, dir } = parseSortParam(sp, DOCUMENT_SORT_COLUMNS, 'created_at', 'desc')
  const from = (page - 1) * PAGE_SIZE
  const to = from + PAGE_SIZE - 1

  const supabase = await createServerClient()
  function filtered<T extends string>(fields: T) {
    let query = supabase
      .from('attachments')
      .select(fields, { count: 'exact' })
      .is('deleted_at', null)
    if (q) query = query.ilike('name', `%${escapeIlike(q)}%`)
    if (format === 'pdf') query = query.eq('mime_type', 'application/pdf')
    else if (format) query = query.like('mime_type', `${format}/%`)
    return query
  }
  const result = await filtered('id, name, mime_type, size_bytes, created_at')
    .order(sort, { ascending: dir === 'asc', nullsFirst: false })
    .order('id')
    .range(from, to)
  const { data, error, count } = result
  const sizes = await matchingRows<SizeRow>(result, (a, b) =>
    filtered('size_bytes').order('id').range(a, b),
  )

  return (
    <ListPage
      title="Documentos"
      empty={q ? 'Sin coincidencias.' : 'Aún no hay documentos.'}
      error={error?.message}
      searchKey="q"
      searchPlaceholder="Buscar por nombre…"
      filters={[{ key: 'format', label: 'Formato', options: FORMATS }]}
      sortState={{ sort, dir }}
      totals={sizeTotals(sizes, !!q || !!format)}
      pagination={{ page, pageSize: PAGE_SIZE, total: count ?? 0 }}
      columns={[
        { key: 'nombre', label: 'Nombre', sortKey: 'name' },
        { key: 'formato', label: 'Formato', sortKey: 'mime_type' },
        { key: 'tamano', label: 'Tamaño', align: 'right', sortKey: 'size_bytes' },
        { key: 'subido', label: 'Subido', sortKey: 'created_at' },
      ]}
      exportFilename="documentos"
      rows={
        data?.map((d) => ({
          id: d.id as string,
          href: `/documents/${d.id}`,
          cells: {
            nombre: { content: d.name as string, value: d.name as string },
            formato: {
              content: (d.mime_type as string | null) ?? null,
              value: (d.mime_type as string | null) ?? '',
            },
            tamano: {
              content: documentSize(d.size_bytes),
              value: documentSize(d.size_bytes),
            },
            subido: { content: formatDate(d.created_at as string), value: d.created_at as string },
          },
        })) ?? []
      }
    />
  )
}
