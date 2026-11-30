'use client'

import { useEffect, useRef, useState } from 'react'

import { uploadAttachment } from '@/lib/attachments/upload'

type UploadEntry = {
  id: number
  file: File
  status: 'queued' | 'uploading' | 'error'
  percent: number
  error?: string
}

export function useAttachmentUploads(entityType: string, entityId: string, onSettled: () => void) {
  const nextId = useRef(0)
  const busy = useRef(false)
  const controllerRef = useRef<AbortController | null>(null)
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [entries, setEntries] = useState<UploadEntry[]>([])

  useEffect(() => () => controllerRef.current?.abort(), [])

  async function run(batch: UploadEntry[]) {
    if (!batch.length || busy.current) return
    busy.current = true
    const controller = new AbortController()
    controllerRef.current = controller
    setUploading(true)
    setProgress({ done: 0, total: batch.length })
    try {
      let done = 0
      for (const [index, entry] of batch.entries()) {
        if (controller.signal.aborted) {
          const remaining = new Set(batch.slice(index).map(({ id }) => id))
          setEntries((current) =>
            current.map((item) =>
              remaining.has(item.id) && item.status === 'queued'
                ? { ...item, status: 'error', error: 'No se inició porque se canceló la subida.' }
                : item,
            ),
          )
          break
        }
        setEntries((current) =>
          current.map((item) =>
            item.id === entry.id
              ? { ...item, status: 'uploading', percent: 0, error: undefined }
              : item,
          ),
        )
        let error: string | null
        try {
          error = await uploadAttachment(
            entry.file,
            entityType,
            entityId,
            (percent) => {
              setEntries((current) =>
                current.map((item) => (item.id === entry.id ? { ...item, percent } : item)),
              )
            },
            controller.signal,
          )
        } catch {
          if (controller.signal.aborted) {
            error = 'La subida se canceló. Comprueba si llegó a guardarse antes de reintentar.'
          } else {
            error = 'Error de red. Comprueba si el archivo se ha subido antes de reintentar.'
          }
        }
        setEntries((current) =>
          error
            ? current.map((item) =>
                item.id === entry.id ? { ...item, status: 'error', error } : item,
              )
            : current.filter((item) => item.id !== entry.id),
        )
        setProgress({ done: ++done, total: batch.length })
        if (controller.signal.aborted) {
          const remaining = new Set(batch.slice(index + 1).map(({ id }) => id))
          setEntries((current) =>
            current.map((item) =>
              remaining.has(item.id) && item.status === 'queued'
                ? { ...item, status: 'error', error: 'No se inició porque se canceló la subida.' }
                : item,
            ),
          )
          break
        }
      }
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      busy.current = false
      setUploading(false)
      setProgress(null)
      onSettled()
    }
  }

  function add(files: File[]) {
    if (!files.length || busy.current) return
    const batch: UploadEntry[] = files.map((file) => ({
      id: ++nextId.current,
      file,
      status: 'queued',
      percent: 0,
    }))
    setEntries((current) => [...current, ...batch])
    void run(batch)
  }

  function retry(entry: UploadEntry) {
    if (entry.status !== 'error' || busy.current) return
    void run([entry])
  }

  function dismiss(id: number) {
    setEntries((current) => current.filter((entry) => entry.id !== id || entry.status !== 'error'))
  }

  function cancel() {
    controllerRef.current?.abort()
  }

  return { uploading, progress, entries, add, retry, dismiss, cancel }
}
