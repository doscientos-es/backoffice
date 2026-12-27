export interface GitHubRepositoryOption {
  id: number
  name: string
  full_name?: string
  html_url: string
  created_at?: string | null
}

export function newestRepositoriesFirst<T extends GitHubRepositoryOption>(
  repos: readonly T[],
): T[] {
  const timestamp = (value?: string | null) => {
    const date = value ? Date.parse(value) : NaN
    return Number.isFinite(date) ? date : 0
  }
  return [...repos].sort(
    (a, b) =>
      timestamp(b.created_at) - timestamp(a.created_at) ||
      (a.full_name ?? a.name).localeCompare(b.full_name ?? b.name),
  )
}
