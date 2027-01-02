import Link from 'next/link'

import { PageHeader } from '@/components/layout/page-header'
import { RecordTable } from '@/components/layout/record-table'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyHeader, EmptyTitle } from '@/components/ui/empty-state'
import { type AccessScope, type MemberRole, requirePageRole } from '@/lib/auth'
import { memberPayrollHref } from '@/lib/payroll/routes'
import { effectiveAccessScope, ROLE_OPTIONS } from '@/lib/permissions'
import { createAdminClient } from '@/lib/supabase/admin'
import { createServerClient } from '@/lib/supabase/server'
import { formatDate, memberAvatarUrl, relativeTime } from '@/lib/utils'

import { InviteForm } from './invite-form'
import { MemberProfileDialog } from './member-profile-dialog'
import { MemberRowActions } from './member-row-actions'

export const metadata = { title: 'Equipo · doscientos' }
export const dynamic = 'force-dynamic'

const INACTIVE_THRESHOLD_MS = 30 * 24 * 60 * 60 * 1000

const ROLE_LABELS = Object.fromEntries(
  ROLE_OPTIONS.map(({ value, label }) => [value, label]),
) as Record<MemberRole, string>

const ROLE_VARIANT: Record<MemberRole, 'default' | 'info' | 'neutral'> = {
  owner: 'default',
  admin: 'info',
  member: 'neutral',
  sales: 'neutral',
  delivery: 'neutral',
  accountant: 'neutral',
  viewer: 'neutral',
}

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || '?'
  )
}

type MemberRow = {
  id: string
  name: string
  email: string
  role: MemberRole
  access_scope: AccessScope
  created_at: string
  deleted_at: string | null
  avatar_url: string | null
  github_handle: string | null
  job_title: string | null
  phone: string | null
  contact_email: string | null
  email_alias: string | null
  leads_assignable: boolean
  last_sign_in_at: string | null
  /** null = invite not yet accepted (token not confirmed) */
  confirmed_at: string | null
}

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

  const members: MemberRow[] = (data ?? []).map((m) => ({
    ...(m as Omit<MemberRow, 'last_sign_in_at' | 'confirmed_at'>),
    last_sign_in_at: lastSignInMap.get(m.id as string) ?? null,
    confirmed_at: confirmedAtMap.get(m.id as string) ?? null,
  }))

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <PageHeader
        title="Equipo"
        description="Gestiona las personas, sus roles y el acceso al backoffice."
      />
      <Card className="gap-0 py-0">
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 px-4 py-3 text-sm font-medium hover:bg-muted/50">
            Invitar miembro
            <span className="text-xs text-muted-foreground">Enviar enlace de acceso</span>
          </summary>
          <div className="border-t border-border p-4">
            <InviteForm actorRole={actor.role} />
          </div>
        </details>
      </Card>
      <Card className="gap-3 pb-0">
        <CardHeader>
          <CardTitle>Miembros</CardTitle>
          <CardDescription>
            {members.length} {members.length === 1 ? 'miembro' : 'miembros'} en total. El último
            acceso refleja el inicio de sesión manual.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {error ? (
            <p className="px-5 py-6 text-sm text-danger">{error.message}</p>
          ) : members.length === 0 ? (
            <Empty className="border-0 py-10">
              <EmptyHeader>
                <EmptyTitle>Aún no hay miembros</EmptyTitle>
              </EmptyHeader>
            </Empty>
          ) : (
            <RecordTable
              title="Miembros del equipo"
              view="team-members"
              placeholder="Buscar por nombre o correo…"
              className="rounded-none border-x-0 border-b-0"
              columns={[
                { key: 'name', label: 'Miembro', minWidth: '14rem' },
                { key: 'role', label: 'Rol y permisos', minWidth: '11rem', filter: true },
                { key: 'scope', label: 'Alcance', filter: true },
                { key: 'status', label: 'Estado', filter: true },
                { key: 'created', label: 'Incorporación' },
                { key: 'signin', label: 'Último acceso' },
              ]}
              rows={members.map((m) => {
                const isSelf = m.id === actor.id
                const isDeactivated = m.deleted_at !== null
                const isPending = !isDeactivated && !m.confirmed_at
                const scope =
                  effectiveAccessScope(m.role, m.access_scope) === 'all' ? 'Todos' : 'Asignados'
                const status = isDeactivated ? 'Desactivado' : isPending ? 'Pendiente' : 'Activo'
                return {
                  id: m.id,
                  cells: {
                    name: {
                      value: m.name,
                      search: m.email,
                      content: (
                        <div className="flex items-center gap-3">
                          <Avatar className="size-7 shrink-0">
                            {memberAvatarUrl({
                              avatarUrl: m.avatar_url,
                              githubHandle: m.github_handle,
                            }) ? (
                              <AvatarImage
                                src={memberAvatarUrl({
                                  avatarUrl: m.avatar_url,
                                  githubHandle: m.github_handle,
                                })!}
                                alt={m.name}
                                referrerPolicy="no-referrer"
                              />
                            ) : null}
                            <AvatarFallback>{initials(m.name)}</AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 flex-1">
                            <Link
                              href={`/team/${m.id}`}
                              prefetch={false}
                              className="block truncate font-medium transition-colors hover:text-primary"
                            >
                              {m.name}
                              {isSelf ? (
                                <span className="ml-2 text-xs text-muted-foreground">(tú)</span>
                              ) : null}
                            </Link>
                            {!isDeactivated && (
                              <Link
                                href={memberPayrollHref(m.id)}
                                prefetch={false}
                                className="block text-xs text-primary hover:underline"
                              >
                                Nóminas
                              </Link>
                            )}

                            <div className="truncate text-xs text-muted-foreground">{m.email}</div>
                          </div>
                          {actor.role === 'owner' || actor.role === 'admin' ? (
                            <MemberProfileDialog
                              member={{
                                id: m.id,
                                name: m.name,
                                email: m.email,
                                avatarUrl: m.avatar_url,
                                githubHandle: m.github_handle,
                                jobTitle: m.job_title,
                                phone: m.phone,
                                contactEmail: m.contact_email,
                                emailAlias: m.email_alias,
                              }}
                            />
                          ) : null}
                        </div>
                      ),
                    },
                    role: {
                      value: ROLE_LABELS[m.role],
                      content: (
                        <div className="flex flex-col items-start gap-1">
                          <Badge variant={ROLE_VARIANT[m.role]}>{ROLE_LABELS[m.role]}</Badge>
                          <span className="max-w-52 text-xs text-muted-foreground">
                            {ROLE_OPTIONS.find((option) => option.value === m.role)?.description}
                          </span>
                        </div>
                      ),
                    },
                    scope: { value: scope, content: <Badge variant="neutral">{scope}</Badge> },
                    status: {
                      value: status,
                      content: (
                        <Badge
                          variant={isDeactivated ? 'danger' : isPending ? 'warning' : 'success'}
                        >
                          {status}
                        </Badge>
                      ),
                    },
                    created: { value: m.created_at, content: formatDate(m.created_at) },
                    signin: {
                      value: m.last_sign_in_at,
                      content: m.last_sign_in_at ? (
                        <span
                          className={
                            Date.now() - new Date(m.last_sign_in_at).getTime() >
                            INACTIVE_THRESHOLD_MS
                              ? 'font-medium text-warning'
                              : 'text-muted-foreground'
                          }
                          title={formatDate(m.last_sign_in_at)}
                        >
                          {relativeTime(m.last_sign_in_at)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Nunca</span>
                      ),
                    },
                  },
                  rowActions: (
                    <MemberRowActions
                      memberId={m.id}
                      memberEmail={m.email}
                      role={m.role}
                      accessScope={m.access_scope}
                      isSelf={isSelf}
                      isDeactivated={isDeactivated}
                      isPending={isPending}
                      actorRole={actor.role}
                      leadsAssignable={m.leads_assignable}
                    />
                  ),
                }
              })}
            />
          )}
        </CardContent>
      </Card>
    </div>
  )
}
