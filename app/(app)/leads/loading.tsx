import { Skeleton } from '@/components/ui/skeleton'

import { LeadsBoardSkeleton } from './leads-board-skeleton'
export default function LeadsLoading() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <Skeleton className="h-7 w-24" />
        <div className="flex gap-2">
          <Skeleton className="h-8 w-20 rounded-md" />
          <Skeleton className="h-8 w-28 rounded-md" />
        </div>
      </div>
      <LeadsBoardSkeleton />
    </div>
  )
}
