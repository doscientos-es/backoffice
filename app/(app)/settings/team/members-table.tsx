'use client'

import {
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@doscientos/ui'
import { ArrowUpRight, ChevronRight, Search, X } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { MemberAvatar } from '@/components/ui/member-avatar'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { AccessScope, MemberRole } from '@/lib/auth'
import { memberPayrollHref } from '@/lib/payroll/routes'
import { ROLE_OPTIONS } from '@/lib/permissions'
import { formatDate } from '@/lib/utils'

import { InviteMemberDialog } from './invite-form'
import { MemberAccessActions } from './member-access-actions'
import { MemberProfileDialog } from './member-profile-dialog'

export type MemberRow = {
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
  lastSignIn: string | null
  confirmed: boolean
}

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

function searchable(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
}

function memberStatus(member: MemberRow) {
  if (member.deleted_at) return { label: 'Desactivado', variant: 'danger' } as const
  if (!member.confirmed) return { label: 'Pendiente', variant: 'warning' } as const
  return { label: 'Activo', variant: 'success' } as const
}

export function MembersTable({
  members,
  actorId,
  actorRole,
  errorMessage,
}: {
  members: MemberRow[]
  actorId: string
  actorRole: MemberRole
  errorMessage?: string
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const selectedMember = members.find((member) => member.id === selectedId)
  const search = searchable(query.trim())
  const visibleMembers = members.filter((member) =>
    searchable(`${member.name} ${member.email}`).includes(search),
  )

  return (
    <>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex min-h-14 flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4">
          {members.length > 0 && (
            <label className="relative min-w-32 flex-1 sm:max-w-64">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                type="search"
                placeholder="Buscar miembro…"
                aria-label="Buscar por nombre o correo"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="h-8 pl-8"
              />
            </label>
          )}
          <div className="ml-auto shrink-0">
            <InviteMemberDialog actorRole={actorRole} />
          </div>
        </div>
        {errorMessage ? (
          <p role="alert" className="border-t border-border px-4 py-6 text-sm text-destructive">
            {errorMessage}
          </p>
        ) : visibleMembers.length === 0 ? (
          <p
            role="status"
            className="border-t border-border px-4 py-8 text-center text-sm text-muted-foreground"
          >
            {search ? 'No hay miembros que coincidan con la búsqueda.' : 'Aún no hay miembros.'}
          </p>
        ) : (
          <Table aria-label="Miembros del equipo" className="table-fixed border-t border-border">
            <TableHeader className="bg-muted/40">
              <TableRow className="hover:bg-transparent">
                <TableHead scope="col" className="h-8 px-3 text-xs text-muted-foreground sm:px-4">
                  Miembro
                </TableHead>
                <TableHead
                  scope="col"
                  className="h-8 w-32 px-4 text-xs text-muted-foreground max-sm:hidden"
                >
                  Rol
                </TableHead>
                <TableHead
                  scope="col"
                  className="h-8 w-[6.5rem] px-2 text-xs text-muted-foreground sm:w-36 sm:px-4"
                >
                  Estado
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleMembers.map((member) => {
                const status = memberStatus(member)
                return (
                  <TableRow key={member.id} className="relative focus-within:bg-muted/50">
                    <TableCell className="px-3 py-2.5 sm:px-4">
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        onClick={() => setSelectedId(member.id)}
                        className="flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded text-left after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        <MemberAvatar member={member} className="size-8 shrink-0" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">
                            {member.name}
                            {member.id === actorId && (
                              <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                                (tú)
                              </span>
                            )}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground max-sm:hidden">
                            {member.email}
                          </span>
                          <span className="truncate text-xs text-muted-foreground sm:hidden">
                            {ROLE_LABELS[member.role]}
                          </span>
                        </span>
                      </button>
                    </TableCell>
                    <TableCell className="px-4 whitespace-normal max-sm:hidden">
                      {ROLE_LABELS[member.role]}
                    </TableCell>
                    <TableCell className="px-2 sm:px-4">
                      <div className="flex items-center justify-between gap-1">
                        <Badge variant={status.variant}>{status.label}</Badge>
                        <ChevronRight
                          className="hidden size-4 shrink-0 text-muted-foreground sm:block"
                          aria-hidden
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </div>
      <DrawerContent
        isOpen={Boolean(selectedMember)}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null)
        }}
        side="right"
        className="gap-0 data-[side=right]:w-full data-[side=right]:max-w-md"
        showCloseButton={false}
      >
        {selectedMember && (
          <MemberSummary
            key={selectedMember.id}
            member={selectedMember}
            isSelf={selectedMember.id === actorId}
            actorRole={actorRole}
          />
        )}
      </DrawerContent>
    </>
  )
}

function MemberSummary({
  member,
  isSelf,
  actorRole,
}: {
  member: MemberRow
  isSelf: boolean
  actorRole: MemberRole
}) {
  const status = memberStatus(member)

  return (
    <>
      <DrawerHeader className="flex shrink-0 flex-row items-start gap-3 border-b border-border p-4">
        <MemberAvatar member={member} size="lg" className="size-11 shrink-0" />
        <div className="min-w-0 flex-1">
          <DrawerTitle className="wrap-break-word">{member.name}</DrawerTitle>
          <DrawerDescription className="wrap-break-word">{member.email}</DrawerDescription>
          {member.job_title && (
            <p className="mt-1 text-xs text-muted-foreground">{member.job_title}</p>
          )}
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge variant={ROLE_VARIANT[member.role]}>{ROLE_LABELS[member.role]}</Badge>
            <Badge variant={status.variant}>{status.label}</Badge>
          </div>
        </div>
        <DrawerClose variant="ghost" size="icon-sm" aria-label="Cerrar resumen">
          <X className="size-4" aria-hidden />
        </DrawerClose>
      </DrawerHeader>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
        <section>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="font-medium">Perfil</h2>
            <MemberProfileDialog
              member={{
                id: member.id,
                name: member.name,
                email: member.email,
                avatarUrl: member.avatar_url,
                githubHandle: member.github_handle,
                jobTitle: member.job_title,
                phone: member.phone,
                contactEmail: member.contact_email,
                emailAlias: member.email_alias,
              }}
            />
          </div>
          <dl className="grid grid-cols-2 gap-3 rounded-lg border border-border p-3 text-xs">
            <div>
              <dt className="text-muted-foreground">Incorporación</dt>
              <dd className="mt-1 font-medium">{formatDate(member.created_at)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Último acceso manual</dt>
              <dd className="mt-1 font-medium">
                {member.lastSignIn ? formatDate(member.lastSignIn) : 'Nunca'}
              </dd>
            </div>
          </dl>
        </section>

        <MemberAccessActions
          memberId={member.id}
          memberEmail={member.email}
          role={member.role}
          accessScope={member.access_scope}
          isSelf={isSelf}
          isDeactivated={Boolean(member.deleted_at)}
          isPending={!member.deleted_at && !member.confirmed}
          actorRole={actorRole}
          leadsAssignable={member.leads_assignable}
        />
      </div>

      <footer className="flex shrink-0 flex-wrap gap-2 border-t border-border p-4">
        {!member.deleted_at && (
          <Button asChild size="sm" variant="outline">
            <Link href={memberPayrollHref(member.id)} prefetch={false}>
              Nóminas
            </Link>
          </Button>
        )}
        <Button asChild size="sm" className="flex-1">
          <Link href={`/team/${member.id}`} prefetch={false}>
            Abrir ficha
            <ArrowUpRight className="size-4" aria-hidden />
          </Link>
        </Button>
      </footer>
    </>
  )
}
