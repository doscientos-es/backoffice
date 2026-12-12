import { type NextRequest, NextResponse } from 'next/server'

import { requireUser } from '@/lib/auth'
import { listRepositoryCommits } from '@/lib/integrations/github'
import { can } from '@/lib/permissions'
import { createServerClient } from '@/lib/supabase/server'

const DAY_MS = 24 * 60 * 60 * 1000
const TIME_ZONE = 'Europe/Madrid'

type Commit = Awaited<ReturnType<typeof listRepositoryCommits>>[number]

function localDate(iso: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(iso))
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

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

function estimateSessions(commits: Commit[]) {
  const sorted = commits
    .filter((commit) => commit.committedAt && Number.isFinite(Date.parse(commit.committedAt)))
    .sort((a, b) => Date.parse(a.committedAt) - Date.parse(b.committedAt))
  const sessions: Commit[][] = []
  for (const commit of sorted) {
    const lastGroup = sessions.at(-1)
    const previous = lastGroup?.at(-1)
    const gap = previous ? Date.parse(commit.committedAt) - Date.parse(previous.committedAt) : 0
    if (
      !lastGroup ||
      gap > 90 * 60 * 1000 ||
      localDate(commit.committedAt) !== localDate(previous!.committedAt) ||
      (commit.authorLogin ?? commit.authorName) !== (previous!.authorLogin ?? previous!.authorName)
    ) {
      sessions.push([commit])
    } else {
      lastGroup.push(commit)
    }
  }

  const byDayAndAuthor = new Map<string, { commits: Commit[]; minutes: number }>()
  for (const group of sessions) {
    const first = Date.parse(group[0]!.committedAt)
    const last = Date.parse(group.at(-1)!.committedAt)
    const minutes = Math.max(
      30,
      Math.min(240, Math.ceil((last - first + 30 * 60 * 1000) / (15 * 60 * 1000)) * 15),
    )
    const commit = group[0]!
    const authorKey = (commit.authorLogin ?? commit.authorName)?.toLowerCase() ?? 'unknown'
    const key = `${localDate(commit.committedAt)}\u0000${authorKey}`
    const current = byDayAndAuthor.get(key) ?? { commits: [], minutes: 0 }
    current.commits.push(...group)
    current.minutes += minutes
    byDayAndAuthor.set(key, current)
  }

  return [...byDayAndAuthor.entries()].map(([key, value]) => {
    const [workDate] = key.split('\u0000')
    const commitsForDay = value.commits.sort(
      (a, b) => Date.parse(a.committedAt) - Date.parse(b.committedAt),
    )
    const firstCommit = commitsForDay[0]!
    const author = firstCommit.authorLogin
    return {
      id: key,
      work_date: workDate,
      hours: Math.round((Math.min(value.minutes, 480) / 60) * 100) / 100,
      author_login: author,
      author_name: firstCommit.authorName ?? author ?? 'Autor desconocido',
      commits: commitsForDay.map(({ sha, message, url, committedAt }) => ({
        sha,
        message,
        url,
        committedAt,
      })),
      first_commit_at: commitsForDay[0]?.committedAt,
      last_commit_at: commitsForDay.at(-1)?.committedAt,
    }
  })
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
  const to = Date.parse(`${until}T23:59:59Z`)
  if (
    !Number.isFinite(from) ||
    !Number.isFinite(to) ||
    new Date(from).toISOString().slice(0, 10) !== since ||
    new Date(Date.parse(`${until}T00:00:00Z`)).toISOString().slice(0, 10) !== until ||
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
    const commits = await listRepositoryCommits({
      installationId,
      owner,
      repo,
      since: localDateToUtc(since, false),
      until: localDateToUtc(until, true),
    })
    const sessions = estimateSessions(commits)
    const logins = [...new Set(sessions.map((session) => session.author_login).filter(Boolean))]
    const { data: members } = logins.length
      ? await supabase
          .from('team_members')
          .select('id, name, github_handle')
          .in('github_handle', logins)
          .is('deleted_at', null)
      : { data: [] }
    const membersByLogin = new Map(
      (members ?? []).map((member) => [
        String(member.github_handle).toLowerCase(),
        { id: member.id, name: member.name },
      ]),
    )
    const existing = await supabase
      .from('work_logs')
      .select('member_id, work_date')
      .eq('project_id', id)
      .gte('work_date', since)
      .lte('work_date', until)
      .is('deleted_at', null)
    if (existing.error) throw existing.error
    const loggedDays = new Set(
      (existing.data ?? []).map((item) => `${item.member_id}:${item.work_date}`),
    )
    return NextResponse.json({
      sessions: sessions.map((session) => ({
        ...session,
        matched_member: session.author_login
          ? (membersByLogin.get(session.author_login.toLowerCase()) ?? null)
          : null,
        already_logged: session.author_login
          ? Boolean(
              membersByLogin.get(session.author_login.toLowerCase()) &&
              loggedDays.has(
                `${membersByLogin.get(session.author_login.toLowerCase())?.id}:${session.work_date}`,
              ),
            )
          : false,
      })),
      truncated: commits.length >= 500,
    })
  } catch (error) {
    console.error('[projects/github-work-log] Failed to fetch commits', error)
    return NextResponse.json(
      { error: 'No se pudieron consultar los commits de GitHub.' },
      { status: 502 },
    )
  }
}
