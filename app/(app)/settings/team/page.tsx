import { PageHeader } from '@/components/layout/page-header'
import { requirePageRole } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { createServerClient } from '@/lib/supabase/server'

import { type MemberRow, MembersTable } from './members-table'

export const metadata = { title: 'Equipo · doscientos' }
export const dynamic = 'force-dynamic'

export default async function TeamSettingsPage() {
  const actor = await requirePageRole(['owner', 'admin'])
  const [supabase, admin] = await Promise.all([
    createServerClient(),
    Promise.resolve(createAdminClient()),
  ])

  const [{ data, error }, { data: authData }] = await Promise.all([
    supabase
      .from('team_members')
      .select(
        'id, name, email, role, access_scope, created_at, deleted_at, avatar_url, github_handle, job_title, phone, contact_email, email_alias, leads_assignable',
      )
      .order('deleted_at', { ascending: true, nullsFirst: true })
      .order('created_at', { ascending: true }),
    admin.auth.admin.listUsers({ perPage: 1000 }),
  ])

  const lastSignInMap = new Map(
    (authData?.users ?? []).map((u) => [u.id, u.last_sign_in_at ?? null]),
  )
  const confirmedAtMap = new Map((authData?.users ?? []).map((u) => [u.id, u.confirmed_at ?? null]))

  const members: MemberRow[] = (data ?? []).map((member) => ({
    ...member,
    lastSignIn: lastSignInMap.get(member.id) ?? null,
    confirmed: Boolean(confirmedAtMap.get(member.id)),
  }))

  return (
    <div className="flex max-w-5xl min-w-0 flex-col gap-5">
      <PageHeader title="Equipo" />
      <MembersTable
        members={members}
        actorId={actor.id}
        actorRole={actor.role}
        errorMessage={error?.message}
      />
    </div>
  )
}
