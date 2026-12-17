import type { listRepositoryCommits } from '@/lib/integrations/github'
const TIME_ZONE = 'Europe/Madrid'
type Commit = Awaited<ReturnType<typeof listRepositoryCommits>>[number]
export function localDate(iso: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(iso))
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

export function estimateSessions(commits: Commit[]) {
  const sorted = commits
    .filter((commit) => commit.committedAt && Number.isFinite(Date.parse(commit.committedAt)))
    .sort((a, b) => Date.parse(a.committedAt) - Date.parse(b.committedAt))
  const sessionsByAuthor = new Map<string, Commit[][]>()
  for (const commit of sorted) {
    const authorKey = commit.authorLogin?.toLowerCase()
    const identity = authorKey ? `login:${authorKey}` : `name:${commit.authorName ?? commit.sha}`
    const sessions = sessionsByAuthor.get(identity) ?? []
    sessionsByAuthor.set(identity, sessions)
    const lastGroup = sessions.at(-1)
    const previous = lastGroup?.at(-1)
    const gap = previous ? Date.parse(commit.committedAt) - Date.parse(previous.committedAt) : 0
    if (
      !lastGroup ||
      !previous ||
      gap > 90 * 60 * 1000 ||
      localDate(commit.committedAt) !== localDate(previous.committedAt)
    ) {
      sessions.push([commit])
    } else {
      lastGroup.push(commit)
    }
  }

  const byDayAndAuthor = new Map<string, { commits: Commit[]; minutes: number }>()
  for (const [identity, sessions] of sessionsByAuthor) {
    for (const group of sessions) {
      const commit = group[0]
      const lastCommit = group.at(-1)
      if (!commit || !lastCommit) continue
      const first = Date.parse(commit.committedAt)
      const last = Date.parse(lastCommit.committedAt)
      const minutes = Math.max(
        30,
        Math.min(240, Math.ceil((last - first + 30 * 60 * 1000) / (15 * 60 * 1000)) * 15),
      )
      const key = `${localDate(commit.committedAt)}\u0000${identity}`
      const current = byDayAndAuthor.get(key) ?? { commits: [], minutes: 0 }
      current.commits.push(...group)
      current.minutes += minutes
      byDayAndAuthor.set(key, current)
    }
  }

  return [...byDayAndAuthor.entries()].flatMap(([key, value]) => {
    const [workDate] = key.split('\u0000')
    const commitsForDay = value.commits.sort(
      (a, b) => Date.parse(a.committedAt) - Date.parse(b.committedAt),
    )
    const firstCommit = commitsForDay[0]
    if (!firstCommit) return []
    const author = firstCommit.authorLogin
    return [
      {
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
      },
    ]
  })
}

type Member = { id: string; name: string; github_handle: string | null }
export function matchGithubMembers(members: Member[]) {
  const result = new Map<string, { id: string; name: string } | null>()
  for (const member of members) {
    const login = member.github_handle?.toLowerCase()
    if (!login) continue
    // Older case-sensitive uniqueness allowed ambiguous equivalent handles.
    result.set(login, result.has(login) ? null : { id: member.id, name: member.name })
  }
  return result
}
