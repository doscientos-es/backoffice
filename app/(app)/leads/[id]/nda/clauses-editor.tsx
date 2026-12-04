'use client'

import { Plus, RotateCcw, Trash2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { DEFAULT_NDA_CLAUSES, NDA_PLACEHOLDERS } from '@/lib/nda/default-clauses'

export type EditableClause = { key: string; title: string; body: string }

export function defaultEditableClauses(): EditableClause[] {
  return DEFAULT_NDA_CLAUSES.map((clause) => ({
    key: clause.id,
    title: clause.title,
    body: clause.body,
  }))
}

type Props = { clauses: EditableClause[]; onChange: (clauses: EditableClause[]) => void }

/** Lets the user edit, remove or add clauses; the standard set is the starting point. */
export function ClausesEditor({ clauses, onChange }: Props) {
  const update = (key: string, patch: Partial<EditableClause>) =>
    onChange(clauses.map((clause) => (clause.key === key ? { ...clause, ...patch } : clause)))

  return (
    <details className="rounded-lg border sm:col-span-2">
      <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
        Cláusulas del acuerdo ({clauses.length})
      </summary>
      <div className="flex flex-col gap-4 border-t p-3">
        <p className="text-sm text-muted-foreground">
          Ya incluye las cláusulas habituales. Edita, quita o añade las que necesites. Puedes usar{' '}
          {NDA_PLACEHOLDERS.join(' y ')} para insertar la finalidad y el plazo. La numeración es
          automática.
        </p>
        {clauses.map((clause, index) => (
          <div key={clause.key} className="flex flex-col gap-2 rounded-md border p-3">
            <div className="flex items-end gap-2">
              <div className="flex flex-1 flex-col gap-1.5">
                <Label htmlFor={`clause-title-${clause.key}`}>Cláusula {index + 1}</Label>
                <Input
                  id={`clause-title-${clause.key}`}
                  value={clause.title}
                  onChange={(event) => update(clause.key, { title: event.target.value })}
                />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Quitar la cláusula ${index + 1}`}
                onClick={() => onChange(clauses.filter((item) => item.key !== clause.key))}
              >
                <Trash2 aria-hidden />
              </Button>
            </div>
            <Textarea
              aria-label={`Texto de la cláusula ${index + 1}`}
              value={clause.body}
              rows={4}
              onChange={(event) => update(clause.key, { body: event.target.value })}
            />
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              onChange([...clauses, { key: `custom-${crypto.randomUUID()}`, title: '', body: '' }])
            }
          >
            <Plus aria-hidden /> Añadir cláusula
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onChange(defaultEditableClauses())}
          >
            <RotateCcw aria-hidden /> Restaurar cláusulas por defecto
          </Button>
        </div>
      </div>
    </details>
  )
}
