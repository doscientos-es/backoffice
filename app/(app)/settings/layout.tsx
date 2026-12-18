import type { Metadata } from 'next'

import { requireUser } from '@/lib/auth'
import { can } from '@/lib/permissions'

import { SettingsNav } from './settings-nav'

export const metadata: Metadata = { title: 'Ajustes · doscientos' }

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser()
  const canManageTeam = can(user.role, 'team.manage')

  return (
    <div className="mx-auto grid w-full max-w-[92rem] min-w-0 grid-cols-1 items-start gap-4 lg:gap-6 xl:grid-cols-[14rem_minmax(0,1fr)]">
      <SettingsNav canManageTeam={canManageTeam} />
      <div className="w-full min-w-0">{children}</div>
    </div>
  )
}
