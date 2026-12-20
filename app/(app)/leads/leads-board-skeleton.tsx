import { Skeleton } from '@/components/ui/skeleton'

/** Placeholder for the kanban columns while the leads are being fetched. */
export function LeadsBoardSkeleton() {
  return (
    <div
      className="flex gap-3 overflow-hidden"
      role="status"
      aria-label="Cargando tablero de leads"
    >
      {Array.from({ length: 4 }).map((_, col) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton columns, order never changes
        <div key={col} className="flex w-64 shrink-0 flex-col gap-2">
          <Skeleton className="h-4 w-24 rounded" />
          <Skeleton className="h-16 w-full rounded-lg" />
        </div>
      ))}
    </div>
  )
}
