import { Download, FilePlus as FilePlus2, FileUp, PencilLine, Trash as Trash2 } from 'lucide-react'

import { formatDateTime } from '@/lib/utils'

export type InternalDocEvent = {
  id: string
  action: 'created' | 'updated' | 'file_replaced' | 'deleted'
  created_at: string
  actorName: string | null
  payload: Record<string, unknown>
}

const ACTION_META: Record<InternalDocEvent['action'], { label: string; Icon: typeof PencilLine }> =
  {
    created: { label: 'Creó el documento', Icon: FilePlus2 },
    updated: { label: 'Actualizó los detalles', Icon: PencilLine },
    file_replaced: { label: 'Reemplazó el archivo', Icon: FileUp },
    deleted: { label: 'Eliminó el documento', Icon: Trash2 },
  }

const FIELD_LABELS: Record<string, string> = {
  name: 'Nombre',
  description: 'Descripción',
  category: 'Categoría',
  visibility: 'Visibilidad',
  tags: 'Etiquetas',
  effective_date: 'Vigencia',
  expires_at: 'Expiración',
}

/** Human-readable one-liner describing what changed in an event. */
function describe(event: InternalDocEvent): string | null {
  if (event.action === 'updated') {
    const changes = (event.payload.changes ?? {}) as Record<string, unknown>
    const fields = Object.keys(changes).map((f) => FIELD_LABELS[f] ?? f)
    return fields.length ? fields.join(', ') : null
  }
  if (event.action === 'file_replaced') {
    const to = event.payload.to as { version?: number } | undefined
    return to?.version ? `Nueva versión v${to.version}` : null
  }
  return null
}

/**
 * Append-only audit trail for an internal document. Renders the events as a
 * compact vertical timeline (most recent first).
 */
export function InternalDocHistory({
  events,
  documentId,
}: {
  events: InternalDocEvent[]
  documentId: string
}) {
  if (events.length === 0) {
    return <p className="text-sm text-muted-foreground">Sin actividad registrada todavía.</p>
  }

  return (
    <ol className="flex flex-col gap-4">
      {events.map((event) => {
        const meta = ACTION_META[event.action]
        const detail = describe(event)
        const Icon = meta.Icon
        const from = event.payload.from as { version?: number } | undefined
        const historicalVersion = event.action === 'file_replaced' ? from?.version : undefined
        return (
          <li key={event.id} className="flex gap-3">
            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Icon className="size-3.5" aria-hidden />
            </span>
            <div className="flex flex-col gap-0.5">
              <p className="text-sm">
                <span className="font-medium">{event.actorName ?? 'Alguien'}</span> ·{' '}
                {meta.label.toLowerCase()}
              </p>
              {detail && <p className="text-xs text-muted-foreground">{detail}</p>}
              <time className="text-[11px] text-muted-foreground tabular-nums">
                {formatDateTime(event.created_at)}
              </time>
              {historicalVersion ? (
                <a
                  className="mt-1 inline-flex w-fit items-center gap-1 text-xs text-primary hover:underline"
                  href={`/api/internal-docs/${documentId}/versions/${historicalVersion}/download`}
                >
                  <Download className="size-3" aria-hidden />
                  Descargar v{historicalVersion}
                </a>
              ) : null}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
