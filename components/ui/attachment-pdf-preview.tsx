'use client'

import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import { useEffect, useRef, useState } from 'react'

export function AttachmentPdfPreview({ bytes, name }: { bytes: ArrayBuffer; name: string }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [page, setPage] = useState(1)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let active = true
    let loadingTask: PDFDocumentLoadingTask | undefined

    void (async () => {
      try {
        const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist/legacy/build/pdf.mjs')
        if (!active) return
        GlobalWorkerOptions.workerSrc = new URL(
          'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
          import.meta.url,
        ).toString()
        // PDF.js transfers the buffer to its worker. Keep the React prop reusable.
        loadingTask = getDocument({ data: bytes.slice(0), useWasm: false })
        const document = await loadingTask.promise
        if (active) setPdf(document)
      } catch {
        if (active) setFailed(true)
      }
    })()

    return () => {
      active = false
      void loadingTask?.destroy().catch(() => {})
    }
  }, [bytes])

  if (failed) return <p role="alert">No se pudo cargar la vista previa.</p>
  if (!pdf) return <p role="status">Cargando vista previa…</p>

  return (
    <div className="space-y-2">
      {pdf.numPages > 1 && (
        <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
          <button
            type="button"
            className="rounded-md border px-3 py-1.5 disabled:opacity-50"
            disabled={page === 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            Anterior
          </button>
          <span aria-live="polite">
            Página {page} de {pdf.numPages}
          </span>
          <button
            type="button"
            className="rounded-md border px-3 py-1.5 disabled:opacity-50"
            disabled={page === pdf.numPages}
            onClick={() => setPage((current) => Math.min(pdf.numPages, current + 1))}
          >
            Siguiente
          </button>
        </div>
      )}
      <div className="max-h-[65vh] overflow-auto rounded-md border bg-muted/30">
        <PdfPage key={page} pdf={pdf} page={page} name={name} />
      </div>
    </div>
  )
}

function PdfPage({ pdf, page, name }: { pdf: PDFDocumentProxy; page: number; name: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let active = true
    let renderTask: RenderTask | undefined

    void (async () => {
      try {
        const pdfPage = await pdf.getPage(page)
        if (!active) return
        const original = pdfPage.getViewport({ scale: 1 })
        const viewport = pdfPage.getViewport({
          scale: 1800 / Math.max(original.width, original.height),
        })
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        renderTask = pdfPage.render({ canvas, viewport, background: '#ffffff' })
        await renderTask.promise
        if (active) setStatus('ready')
      } catch {
        if (active) setStatus('error')
      }
    })()

    return () => {
      active = false
      renderTask?.cancel()
    }
  }, [pdf, page])

  return (
    <>
      {status === 'loading' && (
        <p className="p-3" role="status">
          Cargando página…
        </p>
      )}
      {status === 'error' && (
        <p className="p-3" role="alert">
          No se pudo mostrar esta página.
        </p>
      )}
      <canvas
        ref={canvasRef}
        className="mx-auto h-auto max-w-full"
        hidden={status !== 'ready'}
        role="img"
        aria-label={`Página ${page} de ${name}`}
      />
    </>
  )
}
