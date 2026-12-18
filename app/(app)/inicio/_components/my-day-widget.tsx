import { getMyDay } from '@/lib/dashboard/queries'

import { MyDayPanel } from '../my-day-panel'
import type { MyDayScope, DayPermissions } from './my-day-types'

export async function MyDayWidget({
  userId,
  scope,
  ...access
}: { userId: string; scope: MyDayScope } & DayPermissions) {
  const assigneeId = scope.value === 'team' ? null : scope.value || userId
  const data = await getMyDay({ assigneeId }, access.showLeads)
  return <MyDayPanel {...data} scope={scope} {...access} />
}
