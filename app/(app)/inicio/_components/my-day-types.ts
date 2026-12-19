import type { MyDayData } from '@/lib/dashboard/types'

export type MyDayScope = {
  canViewTeam: boolean
  value: string
  label: string
  members: Array<{ id: string; name: string }>
}

export type DayPermissions = { showLeads: boolean; canComplete: boolean; canClaim: boolean }
export type MyDayPanelProps = MyDayData & DayPermissions & { scope: MyDayScope }
