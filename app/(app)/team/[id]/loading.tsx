import { Skeleton } from '@/components/ui/skeleton'

export default function TeamMemberLoading() {
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="space-y-4 p-4 sm:px-6 sm:pt-5">
          <Skeleton className="h-4 w-24" />
          <div className="flex items-center gap-3">
            <Skeleton className="size-12 shrink-0 rounded-full sm:size-16" />
            <div className="min-w-0 space-y-2">
              <Skeleton className="h-7 w-40 max-w-full" />
              <Skeleton className="h-4 w-48 max-w-full" />
              <Skeleton className="h-4 w-28 max-w-full" />
            </div>
          </div>
        </div>
        <div className="flex h-11 items-center gap-4 overflow-hidden border-t border-border/60 px-4 sm:px-6">
          {[0, 1, 2, 3].map((item) => (
            <Skeleton key={item} className="h-4 w-20 shrink-0" />
          ))}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <Skeleton key={item} className="h-28 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <Skeleton className="h-64 rounded-xl" />
        <Skeleton className="h-56 rounded-xl" />
      </div>
    </div>
  )
}
