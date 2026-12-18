'use client'

import { Dialog, DialogDescription, DialogHeader, DialogTitle, DocPreview } from '@doscientos/ui'
import { Download, Eye } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'

import { previewInternalDoc } from './actions'

type InternalDocRowActionsProps = {
  id: string
  mimeType: string | null
  name: string
}

function DocumentPreview({ id, name, mimeType }: InternalDocRowActionsProps) {
  const [url, setUrl] = useState<string | null>()
  const request = useRef<Promise<string | null> | null>(null)
  useEffect(() => {
    let active = true
    request.current ??= previewInternalDoc(id).catch(() => null)
    void request.current.then((value) => {
      if (active) setUrl(value)
    })
    return () => {
      active = false
    }
  }, [id])
  if (url === undefined)
    return (
      <p role="status" className="p-6 text-sm text-muted-foreground">
        Cargando vista previa…
      </p>
    )
  if (!url)
    return (
      <p role="alert" className="p-6 text-sm text-muted-foreground">
        No se pudo abrir la vista previa. Cierra la ventana y vuelve a intentarlo.
      </p>
    )
  return <DocPreview url={url} mimeType={mimeType} name={name} />
}

export function InternalDocRowActions({ id, mimeType, name }: InternalDocRowActionsProps) {
  return (
    <div className="flex items-center justify-end gap-1">
      <Button asChild size="icon-sm" variant="ghost">
        <a
          href={`/api/internal-docs/${encodeURIComponent(id)}/download`}
          download
          aria-label={`Descargar ${name}`}
          title="Descargar documento"
        >
          <Download aria-hidden="true" />
        </a>
      </Button>
      <Dialog
        trigger={
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={`Vista previa ${name}`}
            title="Vista previa"
          >
            <Eye aria-hidden="true" />
          </Button>
        }
        className="w-full max-w-5xl gap-3 sm:max-w-5xl"
      >
        <DialogHeader className="pr-8">
          <DialogTitle className="truncate">{name}</DialogTitle>
          <DialogDescription>Vista previa del documento</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 overflow-auto rounded-md border">
          <DocumentPreview key={id} id={id} mimeType={mimeType} name={name} />
        </div>
      </Dialog>
    </div>
  )
}
