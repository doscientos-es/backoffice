'use client'

import { ExternalLink } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import { FormFeedback, useFormFeedback } from '@/components/ui/form-feedback'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'

import { linkProjectRepository } from '../repository-actions'

export function RepositoryLinkPanel({
  projectId,
  version,
  repository,
  syncMode,
  canEdit,
}: {
  projectId: string
  version: number
  repository: string | null
  syncMode: string
  canEdit: boolean
}) {
  const router = useRouter()
  const feedback = useFormFeedback()
  const [editing, setEditing] = useState(!repository && canEdit)
  const [value, setValue] = useState(repository ?? '')
  const [repos, setRepos] = useState<
    Array<{ id: number; name: string; full_name?: string; html_url: string }>
  >([])
  const [repoLoadState, setRepoLoadState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [manualEntry, setManualEntry] = useState(false)
  const [initialRepository] = useState(repository)
  const prefix = `repository-${projectId}`

  useEffect(() => {
    if (!editing || !canEdit) return
    const controller = new AbortController()
    void fetch('/api/github/repos', { signal: controller.signal })
      .then(async (response) =>
        response.ok ? (response.json() as Promise<{ repos?: typeof repos }>) : null,
      )
      .then((result) => {
        if (controller.signal.aborted) return
        const availableRepos = result?.repos ?? []
        setRepos(availableRepos)
        setRepoLoadState(result ? 'ready' : 'error')
        if (availableRepos.length === 0) setManualEntry(true)
        else if (
          initialRepository &&
          !availableRepos.some((repo) => repo.html_url === initialRepository)
        ) {
          setManualEntry(true)
        }
      })
      .catch(() => {
        /* A pasted URL always works without GitHub App access. */
        if (!controller.signal.aborted) {
          setRepoLoadState('error')
          setManualEntry(true)
        }
      })
    return () => controller.abort()
  }, [editing, canEdit, initialRepository])

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    feedback.setPending()
    const formData = new FormData(event.currentTarget)
    const result = await linkProjectRepository({
      projectId,
      expectedVersion: version,
      repository: formData.get('github_repo')?.toString() ?? value,
    })
    if (!result.ok) {
      feedback.setError(result.error)
      if (result.code === 'conflict') router.refresh()
      return
    }
    feedback.setSuccess('Repositorio enlazado')
    setEditing(false)
    router.refresh()
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {repository ? (
          <a
            href={repository}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-w-0 items-center gap-2 rounded text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-4"
          >
            <span className="break-all">{repository.replace('https://github.com/', '')}</span>
            <ExternalLink className="size-4 shrink-0" aria-hidden />
            <span className="sr-only">(abre GitHub en otra pestaña)</span>
          </a>
        ) : (
          <p className="text-sm text-muted-foreground">Sin repositorio enlazado.</p>
        )}
        {canEdit && repository && syncMode !== 'bidirectional' && !editing ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
            Cambiar enlace
          </Button>
        ) : null}
      </div>
      <p id={`${prefix}-help`} className="text-xs text-muted-foreground">
        {syncMode === 'bidirectional'
          ? 'Sincronización activa. Para cambiar el repositorio, usa Editar proyecto.'
          : 'Solo un enlace: no crea issues, ramas ni activa la sincronización con GitHub.'}
      </p>
      {editing && canEdit && syncMode !== 'bidirectional' ? (
        <form
          aria-label="Enlazar repositorio de GitHub"
          onSubmit={(event) => void save(event)}
          className="grid gap-3"
        >
          <div className="grid gap-1.5">
            <label htmlFor={prefix} className="text-sm font-medium">
              Repositorio de GitHub
            </label>
            {repoLoadState === 'loading' ? (
              <Select id={prefix} disabled value="">
                <option value="">Cargando repositorios de la organización…</option>
              </Select>
            ) : null}
            {repoLoadState === 'ready' && !manualEntry ? (
              <Select
                id={prefix}
                required
                value={value}
                onChange={(event) => {
                  if (event.target.value === '__custom__') {
                    setValue('')
                    setManualEntry(true)
                  } else {
                    setValue(event.target.value)
                  }
                }}
                name="github_repo"
                aria-describedby={`${prefix}-help`}
              >
                <option value="" disabled>
                  Seleccionar repositorio…
                </option>
                {repos.map((repo) => (
                  <option key={repo.id} value={repo.html_url}>
                    {repo.full_name ?? repo.name}
                  </option>
                ))}
                <option value="__custom__">URL personalizada…</option>
              </Select>
            ) : null}
            {(repoLoadState === 'error' || manualEntry) && (
              <>
                <Input
                  id={prefix}
                  type="url"
                  required
                  maxLength={500}
                  name="github_repo"
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                  aria-describedby={`${prefix}-help`}
                  placeholder="https://github.com/organizacion/repositorio"
                />
                {repoLoadState === 'ready' && repos.length > 0 ? (
                  <button
                    type="button"
                    className="self-start text-xs text-muted-foreground hover:text-foreground"
                    onClick={() => {
                      setManualEntry(false)
                      setValue(repos.find((repo) => repo.html_url === repository)?.html_url ?? '')
                    }}
                  >
                    ← Seleccionar de la organización
                  </button>
                ) : null}
              </>
            )}
          </div>
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={feedback.pending || !value.trim()}>
              {feedback.pending ? 'Guardando…' : 'Enlazar repositorio'}
            </Button>
            {repository ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={feedback.pending}
                onClick={() => {
                  setValue(repository)
                  setEditing(false)
                }}
              >
                Cancelar
              </Button>
            ) : null}
          </div>
        </form>
      ) : null}
      <FormFeedback state={feedback.state} />
    </div>
  )
}
