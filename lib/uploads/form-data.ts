export type FormDataUploadResponse = {
  status: number
  responseText: string
}

export function postFormDataWithProgress(
  url: string,
  data: FormData,
  onProgress: (percent: number) => void,
): Promise<FormDataUploadResponse> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('POST', url)
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(100, Math.floor((event.loaded / event.total) * 100)))
      }
    }
    request.onload = () => resolve({ status: request.status, responseText: request.responseText })
    request.onerror = () => reject(new Error('The upload request failed.'))
    request.onabort = () =>
      reject(new DOMException('The upload request was aborted.', 'AbortError'))
    request.send(data)
  })
}
