'use client'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@doscientos/ui'
import { GitBranch, LoaderCircle, WandSparkles } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useMemo, useState, useTransition } from 'react'
import { sileo } from 'sileo'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatDate } from '@/lib/utils'

import { saveGithubWorkEstimates } from './work-log-actions'

export type StoredEstimate = { member_id: string; work_date: string; hours: number; note: string }

type Member = { id: string; name: string; github_handle: string | null }
type Commit = { sha: string; message: string; url: string; committedAt: string }
type Session = {
  id: string
  work_date: string
  hours: number
  author_login: string | null
  author_name: string
  commits: Commit[]
  first_commit_at?: string
  last_commit_at?: string
  matched_member: { id: string; name: string } | null
  already_logged: boolean
}
type WorkLogProposal = Session & { member_id: string; note: string }

function madridDate(date: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

function dateDaysAgo(days: number) {
  const date = new Date()
  date.setDate(date.getDate() - days)
  return madridDate(date)
}

function formatTime(value?: string) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

function clampHours(value: string) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0.25 || parsed > 8) return 0
  return Math.min(8, Math.max(0.25, Math.round(parsed * 4) / 4))
}

export function GithubWorkLogImporter({
  projectId,
  stored,
  members,
  currentUserId,
  canAssignOthers,
}: {
  projectId: string
  stored: StoredEstimate[]
  members: Member[]
  currentUserId: string
  canAssignOthers: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [since, setSince] = useState(() => dateDaysAgo(6))
  const [until, setUntil] = useState(() => madridDate(new Date()))
  const [sessions, setSessions] = useState<WorkLogProposal[]>([])
  const [selected, setSelected] = useState<Record<string, boolean>>({})
  const [loading, setLoading] = useState(false)
  const [saving, startSave] = useTransition()
  const [truncated, setTruncated] = useState(false)
  const [loadError, setLoadError] = useState('')
  const selectableMembers = useMemo(
    () => (canAssignOthers ? members : members.filter((member) => member.id === currentUserId)),
    [canAssignOthers, currentUserId, members],
  )

  async function prepare() {
    if (Date.parse(until) < Date.parse(since)) {
      setLoadError('La fecha final debe ser igual o posterior a la inicial.')
      return
    }
    setSessions([])
    setSelected({})
    setTruncated(false)
    setLoading(true)
    setLoadError('')
    try {
      const response = await fetch(
        `/api/projects/${projectId}/github-work-log?since=${since}&until=${until}`,
      )
      const result = (await response.json()) as {
        error?: string
        sessions?: Session[]
        truncated?: boolean
      }
      if (!response.ok) throw new Error(result.error ?? 'No se pudieron consultar los commits.')
      const visibleSessions = result.sessions ?? []
      setSessions(
        visibleSessions.map((session) => ({
          ...session,
          hours: Math.min(8, session.hours),
          member_id: session.matched_member?.id ?? '',
          note: `GitHub · ${session.commits.length} commits${session.author_login ? ` · @${session.author_login}` : ''}`,
        })),
      )
      setSelected({})
      setTruncated(Boolean(result.truncated))
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'No se pudieron consultar los commits.')
    } finally {
      setLoading(false)
    }
  }

  function updateSession(id: string, patch: Partial<WorkLogProposal>) {
    setSessions((current) =>
      current.map((session) => (session.id === id ? { ...session, ...patch } : session)),
    )
  }

  function save() {
    const entries = sessions
      .filter((session) => selected[session.id] && !session.already_logged)
      .map((session) => {
        return {
          member_id: session.member_id,
          work_date: session.work_date,
          hours: clampHours(String(session.hours)),
          note: session.note,
        }
      })
    if (entries.length === 0 || entries.some((entry) => !entry.member_id || entry.hours <= 0)) {
      sileo.error({ title: 'Asigna una persona y revisa las horas antes de guardar.' })
      return
    }
    startSave(async () => {
      const result = await saveGithubWorkEstimates({ project_id: projectId, entries })
      if (!result.ok) {
        sileo.error({ title: result.error })
        return
      }
      sileo.success({
        title: result.created
          ? `${result.created} ${result.created === 1 ? 'estimación guardada' : 'estimaciones guardadas'}`
          : 'Esos días ya tenían horas o estimaciones guardadas.',
        description:
          result.skipped > 0 && result.created > 0
            ? `${result.skipped} ${result.skipped === 1 ? 'día ya tenía horas o una estimación.' : 'días ya tenían horas o una estimación.'}`
            : undefined,
      })
      setSessions([])
      setSelected({})
      setOpen(false)
      router.refresh()
    })
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
        <GitBranch className="size-4" aria-hidden />
        Preparar desde GitHub
      </Button>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Estimaciones internas desde GitHub</DialogTitle>
          <DialogDescription>
            Selecciona y revisa cada estimación antes de guardarla. Solo sirve para planificación
            interna: no cuenta como hora trabajada y no se factura.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-end gap-2">
          <Input
            aria-label="Desde"
            type="date"
            value={since}
            max={until}
            disabled={loading || saving}
            onChange={(event) => setSince(event.target.value)}
            className="w-40"
          />
          <Input
            aria-label="Hasta"
            type="date"
            value={until}
            min={since}
            disabled={loading || saving}
            max={madridDate(new Date())}
            onChange={(event) => setUntil(event.target.value)}
            className="w-40"
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => void prepare()}
            disabled={loading || saving}
          >
            {loading ? (
              <LoaderCircle className="size-4 animate-spin" />
            ) : (
              <WandSparkles className="size-4" />
            )}
            Analizar commits
          </Button>
        </div>
        {loadError ? (
          <p role="alert" className="text-sm text-destructive">
            {loadError}
          </p>
        ) : null}
        {truncated ? (
          <p className="text-sm text-muted-foreground">
            GitHub devolvió el máximo de commits disponible en esta consulta. Reduce el rango para
            revisar el periodo completo.
          </p>
        ) : null}
        {sessions.length > 0 ? (
          <div className="grid max-h-[50vh] gap-3 overflow-y-auto pr-1">
            {sessions.map((session) => {
              return (
                <article key={session.id} className="grid gap-3 rounded-lg border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 font-medium">
                      <input
                        type="checkbox"
                        aria-label={`Incluir actividad de ${session.author_name} del ${session.work_date}`}
                        checked={Boolean(selected[session.id])}
                        disabled={session.already_logged}
                        onChange={(event) =>
                          setSelected((value) => ({ ...value, [session.id]: event.target.checked }))
                        }
                      />
                      <span className="text-sm font-normal text-muted-foreground">
                        {session.author_name}
                        {session.author_login ? ` · @${session.author_login}` : ''}
                      </span>
                    </label>
                    <Input
                      type="date"
                      aria-label={`Fecha de trabajo para ${session.author_name}`}
                      value={session.work_date}
                      disabled={session.already_logged}
                      onChange={(event) =>
                        updateSession(session.id, { work_date: event.target.value })
                      }
                      className="h-8 w-36"
                    />
                    {session.already_logged ? (
                      <span className="text-xs text-muted-foreground">
                        Ya hay horas o una estimación ese día
                      </span>
                    ) : null}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_minmax(0,1.4fr)]">
                    <select
                      aria-label={`Persona para ${session.author_name} del ${session.work_date}`}
                      value={session.member_id}
                      disabled={session.already_logged}
                      onChange={(event) =>
                        updateSession(session.id, { member_id: event.target.value })
                      }
                      className="border-input h-9 rounded-md border bg-background px-3 text-sm"
                    >
                      <option value="">Asignar persona…</option>
                      {selectableMembers.map((member) => (
                        <option key={member.id} value={member.id}>
                          {member.name}
                          {member.github_handle ? ` · @${member.github_handle}` : ''}
                        </option>
                      ))}
                    </select>
                    <Input
                      type="number"
                      min="0.25"
                      max="8"
                      step="0.25"
                      aria-label={`Horas aproximadas del ${session.work_date}`}
                      value={session.hours}
                      disabled={session.already_logged}
                      onChange={(event) =>
                        updateSession(session.id, { hours: Number(event.target.value) })
                      }
                    />
                    <Input
                      aria-label={`Nota del ${session.work_date}`}
                      value={session.note}
                      maxLength={500}
                      disabled={session.already_logged}
                      onChange={(event) => updateSession(session.id, { note: event.target.value })}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {session.commits.length} commits · actividad entre{' '}
                    {formatTime(session.first_commit_at)} y {formatTime(session.last_commit_at)} ·
                    duración aproximada, editable
                  </p>
                  <ul className="grid gap-1 text-xs text-muted-foreground">
                    {session.commits.slice(0, 3).map((commit) => (
                      <li key={commit.sha} className="truncate">
                        <a
                          href={commit.url}
                          target="_blank"
                          rel="noreferrer"
                          className="hover:underline"
                        >
                          {commit.message}
                        </a>
                        <span> · {formatTime(commit.committedAt)}</span>
                      </li>
                    ))}
                    {session.commits.length > 3 ? (
                      <li>y {session.commits.length - 3} más</li>
                    ) : null}
                  </ul>
                </article>
              )
            })}
          </div>
        ) : sessions.length === 0 && !loading && !loadError ? (
          <p className="text-sm text-muted-foreground">
            Selecciona un periodo y analiza para ver la propuesta.
          </p>
        ) : null}
        {stored.length > 0 ? (
          <details className="rounded-md border p-3">
            <summary className="cursor-pointer text-sm font-medium">
              Últimas estimaciones guardadas
            </summary>
            <ul className="mt-2 grid gap-2 text-sm">
              {stored.map((row) => (
                <li key={`${row.member_id}:${row.work_date}`}>
                  {formatDate(row.work_date)} ·{' '}
                  {members.find((member) => member.id === row.member_id)?.name ??
                    'Miembro del equipo'}{' '}
                  · {row.hours} h estimadas
                  {row.note ? <p className="text-muted-foreground">{row.note}</p> : null}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={saving}>
            Cerrar
          </Button>
          <Button
            type="button"
            onClick={save}
            disabled={
              loading ||
              saving ||
              !sessions.some((session) => selected[session.id] && !session.already_logged)
            }
          >
            {saving ? 'Guardando…' : 'Guardar estimaciones'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
