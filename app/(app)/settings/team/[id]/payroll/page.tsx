import { redirect } from 'next/navigation'

import { memberPayrollHref } from '@/lib/payroll/routes'

export default async function MemberPayrollRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ result?: string }>
}) {
  const [{ id }, { result }] = await Promise.all([params, searchParams])
  redirect(memberPayrollHref(id, result))
}
