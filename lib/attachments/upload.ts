import { postFormDataWithProgress } from '@/lib/uploads/form-data'

export async function uploadAttachment(
  file: File,
  entityType: string,
  entityId: string,
  onProgress: (percent: number) => void,
  signal?: AbortSignal,
): Promise<string | null> {
  const data = new FormData()
  data.set('file', file)
  data.set('entityType', entityType)
  data.set('entityId', entityId)

  try {
    const response = await postFormDataWithProgress('/api/attachments/upload', data, {
      onProgress,
      signal,
    })
    let result: unknown = null
    try {
      result = JSON.parse(response.responseText) as unknown
    } catch {
      // Proxies can return non-JSON error responses.
    }
    const payload =
      result && typeof result === 'object' ? (result as Record<string, unknown>) : null
    return response.status >= 200 &&
      response.status < 300 &&
      typeof payload?.id === 'string' &&
      payload.id
      ? null
      : typeof payload?.error === 'string'
        ? payload.error
        : 'No se pudo subir el archivo'
  } catch (error) {
    const aborted =
      error !== null && typeof error === 'object' && 'name' in error && error.name === 'AbortError'
    if (aborted) throw error
    return 'Error de red. Comprueba si el archivo se ha subido antes de reintentar.'
  }
}
