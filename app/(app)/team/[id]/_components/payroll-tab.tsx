import Link from 'next/link'

import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { getPayroll, getPayrollExpenseChoices } from '@/lib/payroll/queries'
import type { createServerClient } from '@/lib/supabase/server'

import { PayrollDetail } from './payroll-detail'

export async function PayrollTab({
  db,
  memberId,
  ownProfile,
  adminRole,
  result,
}: {
  db: Awaited<ReturnType<typeof createServerClient>>
  memberId: string
  ownProfile: boolean
  adminRole: boolean
  result?: string
}) {
  const authorization = adminRole ? await db.rpc('can_use_mcp_full_catalog') : null
  const admin = authorization?.data === true && !authorization.error
  const securityPrompt = adminRole && !admin && (
    <Card>
      <CardContent className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm">
          Confirma tu sesión con autenticación en dos pasos para administrar las nóminas.
        </p>
        <Button asChild variant="outline">
          <Link href="/settings/security">Ir a seguridad</Link>
        </Button>
      </CardContent>
    </Card>
  )

  if (!ownProfile && !admin) return securityPrompt

  const [payroll, expenses] = await Promise.all([
    getPayroll(db, memberId),
    admin ? getPayrollExpenseChoices(db) : [],
  ])

  return (
    <div className="grid min-w-0 gap-4">
      {securityPrompt}
      <PayrollDetail
        payroll={payroll}
        member={memberId}
        admin={admin}
        expenses={expenses}
        result={result}
      />
    </div>
  )
}
