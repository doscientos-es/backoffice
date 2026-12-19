'use client'

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@doscientos/ui'
import { Copy, Ellipsis, Pencil, Plus, Power, Trash as Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { type FormEvent, useMemo, useState, useTransition } from 'react'

import { RecordTable } from '@/components/layout/record-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Empty, EmptyHeader, EmptyTitle } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SubmitButton } from '@/components/ui/submit-button'
import { Textarea } from '@/components/ui/textarea'
import { buildSignatureHtml } from '@/lib/email/signature'
import { appendSignature, markdownToHtml, renderTemplate } from '@/lib/email/templates'
import { formatDate } from '@/lib/utils'

import {
  createEmailTemplate,
  deleteEmailTemplate,
  type EmailTemplate,
  type EmailTemplateInput,
  toggleEmailTemplateActive,
  updateEmailTemplate,
} from './actions'

type Props = { templates: EmailTemplate[] }

const EMPTY_FORM: EmailTemplateInput = {
  name: '',
  slug: '',
  subject: '',
  body_html: '',
  include_signature: true,
}

/** Datos ficticios de un lead para previsualizar la plantilla en tiempo real. */
const SAMPLE_VARS: Record<string, string> = {
  nombre: 'María García',
  empresa: 'Acme Studio',
  email: 'maria.garcia@acme.com',
  sender_name: 'Pol Gubau',
}

/** Firma ficticia para la previsualización. */
const SAMPLE_SIGNATURE = buildSignatureHtml({
  name: 'Pol Gubau',
  jobTitle: 'Diseño y Estrategia',
  contactEmail: 'pol@doscientos.es',
  phone: '600 000 000',
})

export function EmailTemplatesManager({ templates }: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<EmailTemplate | null>(null)
  const [form, setForm] = useState<EmailTemplateInput>(EMPTY_FORM)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const previewSubject = useMemo(() => renderTemplate(form.subject, SAMPLE_VARS), [form.subject])
  const previewBody = useMemo(() => {
    const html = markdownToHtml(renderTemplate(form.body_html, SAMPLE_VARS))
    return form.include_signature ? appendSignature(html, SAMPLE_SIGNATURE) : html
  }, [form.body_html, form.include_signature])

  function openCreate() {
    setEditing(null)
    setForm(EMPTY_FORM)
    setError(null)
    setOpen(true)
  }

  function openEdit(tpl: EmailTemplate) {
    setEditing(tpl)
    setForm({
      name: tpl.name,
      slug: tpl.slug,
      subject: tpl.subject,
      body_html: tpl.body_html,
      include_signature: tpl.include_signature,
    })
    setError(null)
    setOpen(true)
  }

  /** Abre el formulario de creación precargado con los datos de una plantilla existente. */
  function openDuplicate(tpl: EmailTemplate) {
    setEditing(null)
    setForm({
      name: `${tpl.name} (copia)`,
      slug: `${tpl.slug}-copia`,
      subject: tpl.subject,
      body_html: tpl.body_html,
      include_signature: tpl.include_signature,
    })
    setError(null)
    setOpen(true)
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    startTransition(async () => {
      const res = editing
        ? await updateEmailTemplate(editing.id, form)
        : await createEmailTemplate(form)
      if (!res.ok) {
        setError(res.error)
        return
      }
      setOpen(false)
      router.refresh()
    })
  }

  function handleToggle(tpl: EmailTemplate) {
    startTransition(async () => {
      await toggleEmailTemplateActive(tpl.id, !tpl.active)
      router.refresh()
    })
  }

  function handleDelete(tpl: EmailTemplate) {
    const confirmed = window.confirm(
      `¿Eliminar la plantilla "${tpl.name}"?\n\nEsta acción no se puede deshacer.`,
    )
    if (!confirmed) return
    startTransition(async () => {
      const res = await deleteEmailTemplate(tpl.id)
      if (!res.ok) {
        setError(res.error)
        return
      }
      router.refresh()
    })
  }

  return (
    <section>
      <div className="mb-4 flex justify-end">
        <Button size="sm" onClick={openCreate}>
          <Plus className="mr-1.5 size-3.5" />
          Nueva plantilla
        </Button>
      </div>

      {templates.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Sin plantillas</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <RecordTable
          view="email-templates"
          title="Plantillas de correo"
          placeholder="Nombre, asunto o variable…"
          columns={[
            { key: 'name', label: 'Plantilla', minWidth: '11rem' },
            { key: 'subject', label: 'Asunto', minWidth: '11rem' },
            { key: 'variables', label: 'Variables', sortable: false },
            { key: 'status', label: 'Estado', filter: true },
            { key: 'updated', label: 'Actualizado' },
          ]}
          rows={templates.map((tpl) => ({
            id: tpl.id,
            cells: {
              name: {
                value: tpl.name,
                search: tpl.slug,
                content: (
                  <button
                    type="button"
                    className="text-left hover:underline"
                    onClick={() => openEdit(tpl)}
                  >
                    <span className="block font-medium">{tpl.name}</span>
                    <span className="block font-mono text-xs text-muted-foreground">
                      {tpl.slug}
                    </span>
                  </button>
                ),
              },
              subject: {
                value: tpl.subject,
                content: (
                  <span className="line-clamp-2" title={tpl.subject}>
                    {tpl.subject}
                  </span>
                ),
              },
              variables: {
                value: tpl.variables.join(' '),
                content: (
                  <div className="flex flex-wrap gap-1">
                    {tpl.variables.map((v) => (
                      <Badge key={v} variant="neutral" className="font-mono text-[10px]">
                        {`{{${v}}}`}
                      </Badge>
                    ))}
                  </div>
                ),
              },
              status: {
                value: tpl.active ? 'Activa' : 'Inactiva',
                content: (
                  <Badge variant={tpl.active ? 'success' : 'neutral'}>
                    {tpl.active ? 'Activa' : 'Inactiva'}
                  </Badge>
                ),
              },
              updated: { value: tpl.updated_at, content: formatDate(tpl.updated_at) },
            },
            rowActions: (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="size-10 md:size-8"
                    aria-label={`Acciones de ${tpl.name}`}
                    title={`Acciones de ${tpl.name}`}
                  >
                    <Ellipsis />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => openEdit(tpl)}>
                    <Pencil />
                    Editar
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => openDuplicate(tpl)}>
                    <Copy />
                    Duplicar
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={isPending} onSelect={() => handleToggle(tpl)}>
                    <Power />
                    {tpl.active ? 'Desactivar' : 'Activar'}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    disabled={isPending}
                    variant="destructive"
                    onSelect={() => handleDelete(tpl)}
                  >
                    <Trash2 />
                    Eliminar
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ),
          }))}
        />
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92vh] gap-0 overflow-hidden p-0 sm:max-w-5xl">
          <form onSubmit={handleSubmit} className="flex max-h-[92vh] flex-col">
            <DialogHeader className="border-b border-border px-5 py-4">
              <DialogTitle>{editing ? 'Editar plantilla' : 'Nueva plantilla'}</DialogTitle>
              <DialogDescription>
                Edita los campos y comprueba a la derecha cómo se verá el email con un lead de
                ejemplo.
              </DialogDescription>
            </DialogHeader>

            <div className="grid min-h-0 flex-1 overflow-hidden lg:grid-cols-2">
              {/* ── Columna de edición ── */}
              <div className="no-scrollbar flex scroll-fade flex-col gap-4 overflow-y-auto p-5">
                <div className="grid grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="tpl-name">Nombre</Label>
                    <Input
                      id="tpl-name"
                      value={form.name}
                      onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                      placeholder="Ej: Seguimiento de propuesta"
                      required
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="tpl-slug">Slug</Label>
                    <Input
                      id="tpl-slug"
                      value={form.slug}
                      onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
                      placeholder="seguimiento-propuesta"
                      required
                      disabled={!!editing}
                      className="font-mono"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="tpl-subject">Asunto</Label>
                  <Input
                    id="tpl-subject"
                    value={form.subject}
                    onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
                    placeholder="Seguimiento: {{nombre}}"
                    required
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="tpl-body">Cuerpo (Markdown)</Label>
                  <Textarea
                    id="tpl-body"
                    value={form.body_html}
                    onChange={(e) => setForm((f) => ({ ...f, body_html: e.target.value }))}
                    rows={16}
                    placeholder={'Hola **{{nombre}}**,\n\nGracias por tu interés…'}
                    required
                    className="min-h-80 font-mono text-xs"
                  />
                  <p className="text-xs text-muted-foreground">
                    Se escribe en Markdown (se convierte a HTML al previsualizar y enviar).
                    Variables disponibles: <code className="font-mono">{'{{nombre}}'}</code>{' '}
                    <code className="font-mono">{'{{empresa}}'}</code>{' '}
                    <code className="font-mono">{'{{email}}'}</code>{' '}
                    <code className="font-mono">{'{{sender_name}}'}</code>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="tpl-sig"
                    isSelected={form.include_signature}
                    onChange={(v) => setForm((f) => ({ ...f, include_signature: v }))}
                  />
                  <Label htmlFor="tpl-sig" className="cursor-pointer">
                    Añadir firma del remitente
                  </Label>
                </div>
              </div>

              {/* ── Columna de vista previa en tiempo real ── */}
              <div className="no-scrollbar flex scroll-fade flex-col gap-3 overflow-y-auto border-t border-border bg-muted/30 p-5 lg:border-t-0 lg:border-l">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-muted-foreground">
                    Vista previa en tiempo real
                  </p>
                  <Badge variant="neutral" className="text-[10px]">
                    Lead de ejemplo
                  </Badge>
                </div>

                <div className="rounded-lg border border-border bg-white shadow-sm">
                  <div className="space-y-1 border-b border-neutral-200 bg-neutral-50 px-4 py-2.5">
                    <p className="text-[10px] tracking-wide text-neutral-400 uppercase">Asunto</p>
                    <p className="text-sm font-medium text-neutral-900">
                      {previewSubject || (
                        <span className="text-neutral-400 italic">(sin asunto)</span>
                      )}
                    </p>
                  </div>
                  <div className="min-h-40 px-4 py-3 text-sm text-neutral-800">
                    {form.body_html.trim() ? (
                      <div
                        className="[&_a]:text-[#2A4227] [&_a]:underline"
                        // biome-ignore lint/security/noDangerouslySetInnerHtml: vista previa con datos internos de ejemplo
                        dangerouslySetInnerHTML={{ __html: previewBody }}
                      />
                    ) : (
                      <p className="text-neutral-400 italic">El cuerpo del email aparecerá aquí…</p>
                    )}
                  </div>
                </div>

                <div className="rounded-md border border-dashed border-border p-3 text-[11px] text-muted-foreground">
                  <p className="mb-1 font-medium text-foreground/80">Datos del lead de ejemplo</p>
                  <ul className="space-y-0.5">
                    <li>
                      <code className="font-mono">{'{{nombre}}'}</code> → {SAMPLE_VARS.nombre}
                    </li>
                    <li>
                      <code className="font-mono">{'{{empresa}}'}</code> → {SAMPLE_VARS.empresa}
                    </li>
                    <li>
                      <code className="font-mono">{'{{email}}'}</code> → {SAMPLE_VARS.email}
                    </li>
                    <li>
                      <code className="font-mono">{'{{sender_name}}'}</code> →{' '}
                      {SAMPLE_VARS.sender_name}
                    </li>
                  </ul>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/40 px-5 py-3">
              {error && <p className="mr-auto text-sm text-destructive">{error}</p>}
              <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <SubmitButton isPending={isPending}>
                {editing ? 'Guardar cambios' : 'Crear plantilla'}
              </SubmitButton>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  )
}
