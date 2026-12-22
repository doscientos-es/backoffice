import { PageHeader } from '@/components/layout/page-header'
import { requireUser } from '@/lib/auth'
import { getPayroll } from '@/lib/payroll/queries'
import { createServerClient } from '@/lib/supabase/server'

import { PayrollDetail } from '../../_components/payroll-detail'

export const metadata = { title: 'Mis nóminas · doscientos' }
export const dynamic = 'force-dynamic'

export default async function PersonalPayrollPage({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>
}) {
  const member = await requireUser()
  const db = await createServerClient()
  const payroll = await getPayroll(db, member.id)
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <PageHeader
        title="Mis nóminas"
        description="Sueldo, cuenta de abono y documentos privados."
      />
      <PayrollDetail
        payroll={payroll}
        member={member.id}
        admin={false}
        result={(await searchParams).result}
        showAdministration={member.role === 'owner' || member.role === 'admin'}
      />
    </div>
  )
}
