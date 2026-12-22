import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'

import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { requirePageRole } from '@/lib/auth'
import { getPayroll, getPayrollExpenseChoices } from '@/lib/payroll/queries'
import { createServerClient } from '@/lib/supabase/server'

import { PayrollDetail } from '../../../_components/payroll-detail'

export const metadata = { title: 'Administrar nóminas · doscientos' }
export const dynamic = 'force-dynamic'

export default async function MemberPayrollPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ result?: string }>
}) {
  await requirePageRole(['owner', 'admin'])
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) notFound()
  const db = await createServerClient()
  const { data: authorized, error } = await db.rpc('can_use_mcp_full_catalog')
  if (error || authorized !== true)
    return (
      <div className="space-y-4">
        <PageHeader
          title="Nóminas"
          description="Confirma tu sesión con autenticación en dos pasos para administrar datos de nómina."
        />
        <Button asChild>
          <Link href="/settings/security">Ir a seguridad</Link>
        </Button>
      </div>
    )
  const { data: member, error: memberError } = await db
    .from('team_members')
    .select('id,name,deleted_at')
    .eq('id', id)
    .maybeSingle()
  if (memberError) throw new Error('No se pudo cargar al miembro')
  if (!member || member.deleted_at) notFound()
  const [payroll, expenses] = await Promise.all([getPayroll(db, id), getPayrollExpenseChoices(db)])
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <PageHeader
        title={`Nómina · ${member.name}`}
        actions={
          <Button asChild variant="outline">
            <Link href="/settings/team">Volver a equipo</Link>
          </Button>
        }
      />
      <PayrollDetail
        payroll={payroll}
        member={id}
        admin
        expenses={expenses}
        result={(await searchParams).result}
      />
    </div>
  )
}
