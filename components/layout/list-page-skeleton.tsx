import { PageHeader } from '@/components/layout/page-header'
import { Skeleton } from '@/components/ui/skeleton'

export function ListPageSkeleton({ title, summary = false }: { title: string; summary?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-4 sm:gap-5" aria-busy="true">
      <PageHeader title={title} />
      <p className="sr-only" role="status">
        Cargando la lista…
      </p>
      {summary ? (
        <div className="grid grid-cols-2 gap-2 xl:grid-cols-4" aria-hidden>
          {[1, 2, 3, 4].map((item) => (
            <Skeleton key={item} className="h-16 rounded-md motion-reduce:animate-none" />
          ))}
        </div>
      ) : null}
      <div className="min-w-0 overflow-hidden rounded-lg border border-border bg-card" aria-hidden>
        <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
          <Skeleton className="h-10 w-full rounded-md motion-reduce:animate-none sm:w-72 md:h-9" />
          <Skeleton className="h-10 w-24 rounded-md motion-reduce:animate-none md:h-9" />
          <Skeleton className="ml-auto h-10 w-28 rounded-md motion-reduce:animate-none md:h-9" />
        </div>
        <div className="h-10 border-b border-border bg-muted/45" />
        {[1, 2, 3, 4, 5, 6, 7, 8].map((row) => (
          <div
            key={row}
            className="grid min-w-0 grid-cols-[2fr_1fr] items-center gap-4 border-b border-border px-4 py-4 last:border-0 sm:grid-cols-[2fr_1fr_1fr_1fr]"
          >
            <Skeleton className="h-4 w-4/5 motion-reduce:animate-none" />
            <Skeleton className="h-4 w-3/4 motion-reduce:animate-none" />
            <Skeleton className="hidden h-4 w-3/4 motion-reduce:animate-none sm:block" />
            <Skeleton className="hidden h-4 w-2/3 justify-self-end motion-reduce:animate-none sm:block" />
          </div>
        ))}
      </div>
    </div>
  )
}
