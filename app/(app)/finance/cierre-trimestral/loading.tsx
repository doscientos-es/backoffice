import { PageHeader } from '@/components/layout/page-header'
import { Skeleton } from '@/components/ui/skeleton'

import { FinanceNav } from '../_components/finance-nav'

export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-[96rem] flex-col gap-5" aria-busy="true">
      <PageHeader title="Finanzas" />
      <FinanceNav current="tax" />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Skeleton className="h-52 rounded-lg" />
        <Skeleton className="h-48 rounded-lg" />
      </div>
    </div>
  )
}
