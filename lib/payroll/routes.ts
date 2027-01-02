export const PAYROLL_TAB = 'nominas'

export function memberPayrollHref(memberId: string, result?: string) {
  const query = new URLSearchParams({ tab: PAYROLL_TAB })
  if (result) query.set('result', result)
  return `/team/${encodeURIComponent(memberId)}?${query}` as const
}
