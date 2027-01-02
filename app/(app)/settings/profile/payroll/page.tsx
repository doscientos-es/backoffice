import { redirect } from 'next/navigation'

import { requireUser } from '@/lib/auth'
import { memberPayrollHref } from '@/lib/payroll/routes'

export default async function PersonalPayrollRedirect({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>
}) {
  const member = await requireUser()
  redirect(memberPayrollHref(member.id, (await searchParams).result))
}
