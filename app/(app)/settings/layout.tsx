import type { Metadata } from 'next'

import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'

import { SettingsNav } from './settings-nav'

export const metadata: Metadata = { title: 'Ajustes · doscientos' }

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser()
  const canManageTeam = can(user.role, 'team.manage')

  return (
    <div className="settings-workspace grid min-w-0 items-start gap-4 lg:min-h-full lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-0">
      <SettingsNav canManageTeam={canManageTeam} />
      <div className="w-full max-w-[92rem] min-w-0 lg:px-7 lg:py-6 xl:px-9">{children}</div>
    </div>
  )
}
