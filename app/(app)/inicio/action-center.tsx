import { AlertTriangle, CheckSquare, FileSignature, FolderKanban, Receipt, UserRound } from 'lucide-react'
import Link from 'next/link'

import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { ActionCenterData, ActionCenterItem } from '@/lib/dashboard/types'

const ICONS = {
  task: CheckSquare,
  lead: UserRound,
  proposal: FileSignature,
  invoice: Receipt,
  project: FolderKanban,
} as const

const LABELS = {
  task: 'Tarea',
  lead: 'Seguimiento comercial',
  proposal: 'Seguimiento',
  invoice: 'Facturación',
  project: 'Proyecto',
} as const

export function ActionCenter({ items, total, partial = false }: ActionCenterData & { partial?: boolean }) {
  if (items.length === 0) return null

  return (
    <Card className="min-w-0 gap-2 border-border bg-card py-0 shadow-xs">
      <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <AlertTriangle className="size-4 text-amber-700 dark:text-amber-400" aria-hidden /> Para
          resolver
        </CardTitle>
        <Badge variant="outline">
          {total} {total === 1 ? 'prioridad' : 'prioridades'}
        </Badge>
      </CardHeader>
      <CardContent className="px-4 pt-1 pb-3">
        {partial ? <p className="pb-2 text-xs text-muted-foreground">Selección parcial; consulta los registros para ver todos los pendientes.</p> : null}
        <ul className="divide-y divide-border">
          {items.map((item) => (
            <ActionItem key={`${item.kind}-${item.id}`} item={item} />
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

function ActionItem({ item }: { item: ActionCenterItem }) {
  const Icon = ICONS[item.kind]
  return (
    <li className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-sm font-medium">{item.title}</span>
          <Badge variant={item.severity === 'urgent' ? 'danger' : 'warning'}>
            {LABELS[item.kind]}
          </Badge>
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">{item.detail}</p>
      </div>
      <Link
        href={item.href}
        prefetch={false}
        className="inline-flex min-h-10 max-w-28 shrink-0 items-center justify-end text-right text-xs font-medium text-primary hover:underline sm:min-h-8"
      >
        {item.actionLabel}
      </Link>
    </li>
  )
}
