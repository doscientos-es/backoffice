import { Skeleton } from '@/components/ui/skeleton'

import {
  KpiGridSkeleton,
  MyDayWidgetSkeleton,
  RangeSelectorSkeleton,
} from './_components/widget-skeletons'

export default function InicioLoading() {
  return (
    <div
      role="status"
      aria-label="Cargando inicio"
      className="mx-auto flex w-full max-w-[96rem] flex-col gap-6 pb-4"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <Skeleton className="h-8 w-56 max-w-full" />
          <Skeleton className="mt-1 h-5 w-36 max-w-full" />
        </div>
        <Skeleton className="h-9 w-36 max-w-1/3" />
      </div>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-8 w-32" />
        <MyDayWidgetSkeleton />
      </div>
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-6 w-24" />
          <RangeSelectorSkeleton />
        </div>
        <KpiGridSkeleton />
      </div>
    </div>
  )
}
