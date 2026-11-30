export type FormDataUploadResponse = {
  status: number
  responseText: string
}

export type FormDataUploadOptions = {
  onProgress: (percent: number) => void
  signal?: AbortSignal
}

export function postFormDataWithProgress(
  url: string,
  data: FormData,
  options: FormDataUploadOptions,
): Promise<FormDataUploadResponse> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new DOMException('The upload request was aborted.', 'AbortError'))
      return
    }
    const request = new XMLHttpRequest()
    let settled = false
    const cleanup = () => options.signal?.removeEventListener('abort', abort)
    const finish = (callback: () => void) => {
      if (settled) return
      settled = true
      cleanup()
      callback()
    }
    const abort = () => {
      request.abort()
      finish(() => reject(new DOMException('The upload request was aborted.', 'AbortError')))
    }
    request.open('POST', url)
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        try {
          options.onProgress(Math.min(100, Math.floor((event.loaded / event.total) * 100)))
        } catch {
          // A consumer's progress callback must not interrupt the request.
        }
      }
    }
    request.onload = () =>
      finish(() => resolve({ status: request.status, responseText: request.responseText }))
    request.onerror = () => finish(() => reject(new Error('The upload request failed.')))
    request.onabort = () =>
      finish(() => reject(new DOMException('The upload request was aborted.', 'AbortError')))
    options.signal?.addEventListener('abort', abort, { once: true })
    if (options.signal?.aborted) abort()
    else request.send(data)
  })
}
