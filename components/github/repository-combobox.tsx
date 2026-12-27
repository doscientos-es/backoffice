'use client'

import { GitBranch } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox'
import {
  type GitHubRepositoryOption,
  newestRepositoriesFirst,
} from '@/lib/integrations/github-repositories'

export function RepositoryCombobox({
  id,
  repos,
  value,
  onChange,
  disabled,
  describedBy,
}: {
  id: string
  repos: GitHubRepositoryOption[]
  value: string
  onChange: (url: string) => void
  disabled?: boolean
  describedBy?: string
}) {
  const items = useMemo(() => newestRepositoriesFirst(repos), [repos])
  const selected = items.find((repo) => repo.html_url === value) ?? null
  const rootRef = useRef<HTMLDivElement>(null)
  const previousValue = useRef(value)
  useEffect(() => {
    const root = rootRef.current
    root
      ?.querySelector<HTMLInputElement>('input[role="combobox"]')
      ?.setCustomValidity(selected ? '' : 'Selecciona un repositorio de la lista.')
    if (previousValue.current !== value) {
      root
        ?.querySelector<HTMLInputElement>('input[name="github_repo"]')
        ?.dispatchEvent(new Event('change', { bubbles: true }))
      previousValue.current = value
    }
  }, [value, selected])
  return (
    <div ref={rootRef} className="min-w-0">
      <Combobox
        items={items}
        value={selected}
        onValueChange={(repo) => onChange(repo?.html_url ?? '')}
        name="github_repo"
        required
        disabled={disabled}
        itemToStringLabel={(repo) => repo.full_name ?? repo.name}
        itemToStringValue={(repo) => repo.html_url}
        isItemEqualToValue={(a, b) => a.id === b.id}
        filter={(repo, query) => {
          const text = `${repo.full_name ?? ''} ${repo.name} ${repo.html_url}`.toLocaleLowerCase()
          return query
            .trim()
            .toLocaleLowerCase()
            .split(/\s+/)
            .every((term) => text.includes(term))
        }}
      >
        <ComboboxInput
          id={id}
          placeholder="Buscar repositorio…"
          aria-describedby={describedBy}
          showClear={Boolean(selected)}
          className="min-h-10 w-full sm:min-h-9"
        />
        <ComboboxContent>
          <ComboboxEmpty>No hay repositorios que coincidan</ComboboxEmpty>
          <ComboboxList>
            {(repo: GitHubRepositoryOption) => (
              <ComboboxItem key={repo.id} value={repo} className="gap-2 py-2.5">
                <GitBranch size={15} className="shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{repo.full_name ?? repo.name}</span>
                {repo.created_at && Number.isFinite(Date.parse(repo.created_at)) && (
                  <time
                    dateTime={repo.created_at}
                    title="Fecha de creación"
                    className="shrink-0 text-xs text-muted-foreground"
                  >
                    {new Date(repo.created_at).toLocaleDateString('es-ES', { timeZone: 'UTC' })}
                  </time>
                )}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  )
}
