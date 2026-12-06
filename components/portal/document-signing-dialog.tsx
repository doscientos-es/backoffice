'use client'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@doscientos/ui'
import { Copy, ExternalLink, QrCode } from 'lucide-react'
import Image from 'next/image'
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'

type SigningPath = `/p/${string}`

/** Uses the existing public portal; does not issue, accept or send a document. */
export function DocumentSigningDialog({
  path,
  documentLabel,
  hasPassword = false,
}: {
  path: SigningPath
  documentLabel: string
  hasPassword?: boolean
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" size="sm" className="w-fit">
          <QrCode aria-hidden /> Abrir para firmar
          <span className="sr-only">: {documentLabel}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Revisar y firmar {documentLabel}</DialogTitle>
          <DialogDescription>
            El cliente puede revisar y firmar en este dispositivo o escanear el QR con su móvil.
          </DialogDescription>
        </DialogHeader>
        <SigningOptions key={path} path={path} hasPassword={hasPassword} />
      </DialogContent>
    </Dialog>
  )
}

function SigningOptions({ path, hasPassword }: { path: SigningPath; hasPassword: boolean }) {
  const [qr, setQr] = useState<{ image: string } | { error: true } | null>(null)
  const [copyStatus, setCopyStatus] = useState<'copied' | 'error' | null>(null)

  useEffect(() => {
    let active = true
    const url = new URL(path, window.location.origin).href
    import('qrcode')
      .then(({ toDataURL }) => toDataURL(url, { width: 240, margin: 4, errorCorrectionLevel: 'M' }))
      .then((image) => {
        if (active) setQr({ image })
      })
      .catch(() => {
        if (active) setQr({ error: true })
      })
    return () => {
      active = false
    }
  }, [path])

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(new URL(path, window.location.origin).href)
      setCopyStatus('copied')
    } catch {
      setCopyStatus('error')
    }
  }

  return (
    <div className="flex flex-col items-center gap-3">
      {qr && 'image' in qr ? (
        <Image
          src={qr.image}
          width={240}
          height={240}
          unoptimized
          className="h-auto max-w-full rounded-lg"
          alt="Código QR del enlace de firma"
        />
      ) : qr ? (
        <div className="text-center text-sm">
          <p role="status">No se pudo generar el QR. El enlace de firma sigue disponible.</p>
        </div>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          Preparando el QR…
        </p>
      )}
      {hasPassword ? (
        <p className="text-sm text-muted-foreground">
          El enlace pide la contraseña de la propuesta.
        </p>
      ) : null}
      <div className="flex w-full flex-wrap gap-2">
        <Button asChild size="sm" className="flex-1">
          <a href={path} target="_blank" rel="noopener noreferrer">
            <ExternalLink aria-hidden /> Firmar aquí
            <span className="sr-only"> (se abre en otra pestaña)</span>
          </a>
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={copyLink} className="flex-1">
          <Copy aria-hidden /> Copiar enlace
        </Button>
      </div>
      {copyStatus ? (
        <p role="status" className="text-sm">
          {copyStatus === 'copied'
            ? 'Enlace copiado.'
            : 'No se pudo copiar. Abre el enlace y cópialo desde la barra del navegador.'}
        </p>
      ) : null}
    </div>
  )
}
