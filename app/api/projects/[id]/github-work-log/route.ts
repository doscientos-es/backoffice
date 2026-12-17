import { type NextRequest, NextResponse } from 'next/server'

import { requireUser } from '@/lib/auth'
import { listRepositoryCommits } from '@/lib/integrations/github'
import { scopedLogger } from '@/lib/logger'
import { can } from '@/lib/permissions'
import {
  estimateSessions,
  localDate,
  matchGithubMembers,
} from '@/lib/projects/github-work-estimates'
import { createServerClient } from '@/lib/supabase/server'

const log = scopedLogger('projects.github-work-log')
const DAY_MS = 24 * 60 * 60 * 1000
const TIME_ZONE = 'Europe/Madrid'

function localDateToUtc(date: string, endOfDay: boolean) {
  const wallTime = `${date}T${endOfDay ? '23:59:59' : '00:00:00'}`
  const wallAsUtc = Date.parse(`${wallTime}Z`)
  const represented = new Date(wallAsUtc)
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(represented)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  const representedAsUtc = Date.UTC(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day),
    Number(values.hour),
    Number(values.minute),
    Number(values.second),
  )
  const offset = representedAsUtc - wallAsUtc
  return new Date(wallAsUtc - offset).toISOString()
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  if (!can(user.role, 'projects.write'))
    return NextResponse.json({ error: 'forbidden' }, { status: 403 })

  const { id } = await params
  const since = request.nextUrl.searchParams.get('since') ?? ''
  const until = request.nextUrl.searchParams.get('until') ?? ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(since) || !/^\d{4}-\d{2}-\d{2}$/.test(until))
    return NextResponse.json({ error: 'Indica un rango de fechas válido.' }, { status: 400 })
  const from = Date.parse(`${since}T00:00:00Z`)
  const to = Date.parse(`${until}T00:00:00Z`)
  if (
    !Number.isFinite(from) ||
    !Number.isFinite(to) ||
    new Date(from).toISOString().slice(0, 10) !== since ||
    new Date(to).toISOString().slice(0, 10) !== until ||
    to < from ||
    to - from > 30 * DAY_MS ||
    until > localDate(new Date().toISOString())
  )
    return NextResponse.json({ error: 'El rango debe ser de hasta 31 días.' }, { status: 400 })

  const supabase = await createServerClient()
  const { data: project } = await supabase
    .from('projects')
    .select('id, github_repo_owner, github_repo_name, github_installation_id')
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle()
  if (!project) return NextResponse.json({ error: 'project_not_found' }, { status: 404 })
  const installationId = Number(project.github_installation_id)
  const owner = project.github_repo_owner as string | null
  const repo = project.github_repo_name as string | null
  if (!owner || !repo || !Number.isInteger(installationId) || installationId <= 0)
    return NextResponse.json({ error: 'github_repository_not_connected' }, { status: 422 })

  try {
    const estimates = await supabase
      .from('project_github_work_estimates')
      .select('member_id, work_date')
      .eq('project_id', id)
      .gte('work_date', since)
      .lte('work_date', until)
    if (estimates.error)
      return NextResponse.json({ error: 'Las estimaciones no están disponibles.' }, { status: 503 })

    const commits = await listRepositoryCommits({
      installationId,
      owner,
      repo,
      since: localDateToUtc(since, false),
      until: localDateToUtc(until, true),
    })
    const sessions = estimateSessions(commits)
    const { data: members, error: membersError } = await supabase
      .from('team_members')
      .select('id, name, github_handle')
      .not('github_handle', 'is', null)
      .is('deleted_at', null)
    if (membersError) throw membersError
    const membersByLogin = matchGithubMembers(members ?? [])
    const canAssignOthers = user.role === 'owner' || user.role === 'admin'
    const existing = await supabase
      .from('work_logs')
      .select('member_id, work_date')
      .eq('project_id', id)
      .gte('work_date', since)
      .lte('work_date', until)
      .is('deleted_at', null)
    if (existing.error) throw existing.error
    const loggedDays = new Set(
      [...(existing.data ?? []), ...(estimates.data ?? [])].map(
        (item) => `${item.member_id}:${item.work_date}`,
      ),
    )
    const visibleSessions = sessions.flatMap((session) => {
      const match = membersByLogin.get(session.author_login?.toLowerCase() ?? '') ?? null
      if (!canAssignOthers && match?.id !== user.id) return []
      return [
        {
          ...session,
          matched_member: match,
          already_logged: match ? loggedDays.has(`${match.id}:${session.work_date}`) : false,
        },
      ]
    })
    return NextResponse.json({
      sessions: visibleSessions,
      truncated: commits.length >= 500,
    })
  } catch (error) {
    log.error({ error: error instanceof Error ? error.name : 'unknown' }, 'Failed to fetch commits')
    return NextResponse.json(
      { error: 'No se pudieron consultar los commits de GitHub.' },
      { status: 502 },
    )
  }
}
