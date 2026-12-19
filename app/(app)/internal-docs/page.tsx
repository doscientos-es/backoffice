import { Plus } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'

import { ListPage } from '@/components/layout/list-page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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

import { InternalDocRowActions } from './internal-doc-row-actions'

export const metadata: Metadata = { title: 'Docs internos · doscientos' }
export const dynamic = 'force-dynamic'

const CATEGORY_LABELS: Record<string, string> = {
  legal: 'Legal',
  hr: 'RRHH',
  finance: 'Finanzas',
  templates: 'Plantillas',
  policies: 'Políticas',
  meetings: 'Actas',
  other: 'Otro',
}

const CATEGORY_OPTIONS = Object.entries(CATEGORY_LABELS).map(([value, label]) => ({
  value,
  label,
}))

const PAGE_SIZE = 30

const VISIBILITY = [
  { value: 'all_team', label: 'Equipo' },
  { value: 'admins_only', label: 'Solo admin' },
]
const SORT_COLUMNS = ['name', 'category', 'size_bytes', 'visibility', 'created_at']

export default async function InternalDocsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireUser()
  const sp = await searchParams

  const q = parseStringParam(sp, 'q')
  const category = parseEnumParam(sp, 'category', Object.keys(CATEGORY_LABELS))
  const visibility = parseEnumParam(
    sp,
    'visibility',
    VISIBILITY.map((v) => v.value),
  )
  const { sort, dir } = parseSortParam(sp, SORT_COLUMNS, 'created_at', 'desc')
  const page = parsePage(sp)
  const from = (page - 1) * PAGE_SIZE

  const supabase = await createServerClient()

  function filtered<T extends string>(fields: T) {
    let query = supabase
      .from('internal_documents')
      .select(fields, { count: 'exact' })
      .is('deleted_at', null)
    if (q) query = query.ilike('name', `%${escapeIlike(q)}%`)
    if (category) query = query.eq('category', category)
    if (visibility) query = query.eq('visibility', visibility)
    return query
  }
  const result = await filtered('id, name, category, mime_type, size_bytes, visibility, created_at')
    .order(sort, { ascending: dir === 'asc', nullsFirst: false })
    .order('id')
    .range(from, from + PAGE_SIZE - 1)
  const { data, error, count } = result
  const sizes = await matchingRows<SizeRow>(result, (a, b) =>
    filtered('size_bytes').order('id').range(a, b),
  )
  const rows = (data ?? []).map((d) => ({
    id: d.id as string,
    href: `/internal-docs/${d.id}`,
    rowActions: (
      <InternalDocRowActions
        id={d.id as string}
        name={d.name as string}
        mimeType={d.mime_type as string | null}
      />
    ),
    cells: {
      nombre: { content: d.name as string },
      categoria: { content: CATEGORY_LABELS[(d.category as string) ?? 'other'] ?? 'Otro' },
      tamano: {
        content: documentSize(d.size_bytes),
      },
      visibilidad: {
        content:
          (d.visibility as string) === 'admins_only' ? (
            <Badge variant="warning" key="vis">
              Solo admin
            </Badge>
          ) : (
            <Badge variant="neutral" key="vis">
              Equipo
            </Badge>
          ),
      },
      subido: { content: formatDate(d.created_at as string) },
    },
  }))

  return (
    <ListPage
      title="Docs internos"
      description="Políticas, contratos, plantillas y documentación del equipo."
      empty={q || category ? 'Sin coincidencias.' : 'Aún no hay documentos internos.'}
      error={error?.message}
      searchKey="q"
      searchPlaceholder="Buscar por nombre…"
      filters={[
        { key: 'category', label: 'Categoría', options: CATEGORY_OPTIONS },
        { key: 'visibility', label: 'Visibilidad', options: VISIBILITY },
      ]}
      sortState={{ sort, dir }}
      totals={sizeTotals(sizes, !!q || !!category || !!visibility)}
      pagination={{ page, pageSize: PAGE_SIZE, total: count ?? 0 }}
      actions={
        <Button asChild size="sm">
          <Link href="/internal-docs/new">
            <Plus className="h-4 w-4" />
            Subir documento
          </Link>
        </Button>
      }
      emptyAction={
        <Button asChild size="sm">
          <Link href="/internal-docs/new">Subir primer documento</Link>
        </Button>
      }
      addHref="/internal-docs/new"
      addLabel="Subir documento"
      columns={[
        { key: 'nombre', label: 'Nombre', sortKey: 'name' },
        { key: 'categoria', label: 'Categoría', sortKey: 'category' },
        { key: 'tamano', label: 'Tamaño', sortKey: 'size_bytes', align: 'right' },
        { key: 'visibilidad', label: 'Visibilidad', sortKey: 'visibility' },
        { key: 'subido', label: 'Subido', sortKey: 'created_at' },
      ]}
      rows={rows}
    />
  )
}
