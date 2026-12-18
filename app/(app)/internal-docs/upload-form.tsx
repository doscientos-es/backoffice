'use client'

import { LoaderCircle as Loader2, Paperclip } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { DateField } from '@/components/ui/date-field'
import { FormRow } from '@/components/ui/form-row'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { postFormDataWithProgress } from '@/lib/uploads/form-data'
import { todayIsoLocal } from '@/lib/utils/date'

const CATEGORIES = [
  { value: 'legal', label: 'Legal' },
  { value: 'hr', label: 'RRHH' },
  { value: 'finance', label: 'Finanzas' },
  { value: 'templates', label: 'Plantillas' },
  { value: 'policies', label: 'Políticas' },
  { value: 'meetings', label: 'Actas' },
  { value: 'other', label: 'Otro' },
] as const

const ACCEPTED = '.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.png,.jpg,.jpeg'

/** Human message for responses that did not carry a JSON `error` (usually platform-level failures). */
function uploadErrorMessage(status: number, errorCode?: string): string {
  if (errorCode === 'file_empty') return 'El archivo está vacío. Selecciona otro archivo.'
  if (errorCode === 'file_too_large') return 'El archivo supera el límite de 50 MB.'
  if (errorCode === 'file_required') return 'Selecciona un archivo.'
  if (status === 401) return 'Tu sesión ha caducado. Recarga la página e inicia sesión de nuevo.'
  if (status === 403) return 'No tienes permiso para subir documentos.'
  if (status === 413)
    return 'El archivo es demasiado grande para el servidor. Prueba con uno más pequeño.'
  if (status === 408 || status === 504) {
    return 'El servidor tardó demasiado en procesar el archivo. Inténtalo de nuevo o prueba con uno más pequeño.'
  }
  if (status >= 500)
    return `Error del servidor (${status}) al subir el documento. Inténtalo de nuevo.`
  return `No se pudo subir el documento (${status}).`
}

export function UploadForm() {
  const router = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)
  const uploadController = useRef<AbortController | null>(null)
  const [fileName, setFileName] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Avoid SSR/client hydration mismatch: set today's date after mount only.
  const [effectiveDate, setEffectiveDate] = useState('')
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- Date is initialized after hydration to avoid an SSR mismatch.
    setEffectiveDate(todayIsoLocal())
    return () => uploadController.current?.abort()
  }, [])

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)

    const form = e.currentTarget
    const formData = new FormData(form)

    const file = fileRef.current?.files?.[0]
    if (!file) {
      setError('Selecciona un archivo')
      return
    }

    formData.set('file', file)

    const controller = new AbortController()
    uploadController.current = controller
    setUploading(true)
    setUploadProgress(0)
    try {
      const response = await postFormDataWithProgress('/api/internal-docs/upload', formData, {
        onProgress: setUploadProgress,
        signal: controller.signal,
      })
      let payload: unknown = null
      try {
        payload = JSON.parse(response.responseText) as unknown
      } catch {
        // Proxies can return non-JSON error responses, e.g. platform-level 413/504 pages.
      }
      const json = (payload && typeof payload === 'object' ? payload : null) as {
        id?: string
        error?: string
        errorCode?: string
      } | null

      if (response.status < 200 || response.status >= 300 || !json?.id) {
        setError(json?.error ?? uploadErrorMessage(response.status, json?.errorCode))
        return
      }

      router.push(`/internal-docs/${json.id}`)
    } catch (uploadError) {
      if (uploadError instanceof Error && uploadError.name === 'AbortError') {
        setError(
          'La subida se interrumpió. Comprueba si el documento llegó a guardarse antes de reintentar.',
        )
        return
      }
      setError('No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.')
    } finally {
      if (uploadController.current === controller) uploadController.current = null
      setUploading(false)
      setUploadProgress(null)
    }
  }

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-5">
      {/* File picker */}
      <FormRow label="Archivo" htmlFor="file" required>
        <div className="flex items-center gap-3">
          {/* oxlint-disable-next-line react/forbid-elements -- The native file input exposes the selected FileList. */}
          <input
            ref={fileRef}
            id="file"
            name="file"
            type="file"
            accept={ACCEPTED}
            className="sr-only"
            disabled={uploading}
            onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)}
            required
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileRef.current?.click()}
          >
            <Paperclip className="size-3.5" />
            Seleccionar archivo
          </Button>
          {fileName ? (
            <span className="max-w-xs truncate text-sm text-muted-foreground">{fileName}</span>
          ) : (
            <span className="text-sm text-muted-foreground">
              Máx. 50 MB · PDF, Word, Excel, imagen
            </span>
          )}
        </div>
      </FormRow>

      {uploading && (
        <div className="flex items-center justify-between gap-3">
          <output className="block min-w-0 flex-1 space-y-1" aria-live="polite">
            <p className="text-sm text-muted-foreground">
              {uploadProgress !== null && uploadProgress >= 100
                ? 'Archivo enviado. Procesando en el servidor…'
                : uploadProgress
                  ? `Subiendo archivo… ${uploadProgress}%`
                  : 'Preparando la subida…'}
            </p>
            <progress
              aria-label="Progreso de subida"
              className="h-2 w-full accent-primary"
              max={100}
              value={uploadProgress ?? 0}
            />
          </output>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => uploadController.current?.abort()}
          >
            Cancelar subida
          </Button>
        </div>
      )}

      <FormRow label="Nombre del documento" htmlFor="name" required>
        <Input
          id="name"
          name="name"
          required
          maxLength={200}
          placeholder="Contrato marco de servicios 2026"
        />
      </FormRow>

      <div className="grid gap-5 sm:grid-cols-2">
        <FormRow label="Categoría" htmlFor="category">
          <Select id="category" name="category" defaultValue="other">
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
        </FormRow>

        <FormRow label="Visibilidad" htmlFor="visibility">
          <Select id="visibility" name="visibility" defaultValue="all_team">
            <option value="all_team">Todo el equipo</option>
            <option value="admins_only">Solo admins</option>
          </Select>
        </FormRow>

        <FormRow
          label="Fecha de vigencia"
          htmlFor="effective_date"
          description="Prerrellenada con hoy. Cámbiala si aplica otra fecha."
        >
          <DateField
            id="effective_date"
            name="effective_date"
            value={effectiveDate}
            onChange={setEffectiveDate}
          />
        </FormRow>

        <FormRow
          label="Fecha de expiración"
          htmlFor="expires_at"
          description="Opcional. Déjala vacía si el documento no caduca."
        >
          <DateField id="expires_at" name="expires_at" defaultValue="" />
        </FormRow>
      </div>

      <FormRow label="Descripción" htmlFor="description">
        <Textarea
          id="description"
          name="description"
          maxLength={2000}
          rows={3}
          placeholder="Breve descripción del contenido…"
        />
      </FormRow>

      {error && <p className="text-sm font-medium text-destructive">{error}</p>}

      <div className="flex items-center justify-end gap-2 border-t border-border pt-5">
        <Button asChild variant="ghost" size="sm">
          <Link href="/internal-docs">Cancelar</Link>
        </Button>
        <Button type="submit" size="sm" disabled={uploading}>
          {uploading ? (
            <>
              <Loader2 className="size-3.5 animate-spin" />
              Subiendo…
            </>
          ) : (
            'Subir documento'
          )}
        </Button>
      </div>
    </form>
  )
}
