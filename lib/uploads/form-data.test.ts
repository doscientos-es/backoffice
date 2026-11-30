import { afterEach, describe, expect, it, vi } from 'vitest'

import { postFormDataWithProgress } from './form-data'

class FakeXMLHttpRequest {
  static instances: FakeXMLHttpRequest[] = []
  upload = {
    onprogress: null as
      | ((event: { loaded: number; total: number; lengthComputable: boolean }) => void)
      | null,
  }
  status = 201
  responseText = '{"id":"doc-1"}'
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  onabort: (() => void) | null = null
  open = vi.fn()
  send = vi.fn()
  abort = vi.fn(() => this.onabort?.())

  constructor() {
    FakeXMLHttpRequest.instances.push(this)
  }
}

afterEach(() => {
  FakeXMLHttpRequest.instances = []
  vi.unstubAllGlobals()
})

describe('postFormDataWithProgress', () => {
  it('reports computable progress and resolves the HTTP response', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXMLHttpRequest)
    const progress = vi.fn()
    const request = postFormDataWithProgress('/upload', new FormData(), { onProgress: progress })
    const xhr = FakeXMLHttpRequest.instances[0]
    if (!xhr) throw new Error('The upload request was not created.')
    xhr.upload.onprogress?.({ loaded: 2, total: 4, lengthComputable: true })
    xhr.onload?.()

    await expect(request).resolves.toEqual({ status: 201, responseText: '{"id":"doc-1"}' })
    expect(progress).toHaveBeenCalledWith(50)
  })

  it('aborts the XHR when its signal is cancelled', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXMLHttpRequest)
    const controller = new AbortController()
    const request = postFormDataWithProgress('/upload', new FormData(), {
      onProgress: vi.fn(),
      signal: controller.signal,
    })

    controller.abort()

    await expect(request).rejects.toMatchObject({ name: 'AbortError' })
    expect(FakeXMLHttpRequest.instances[0]?.abort).toHaveBeenCalledOnce()
  })

  it('rejects a signal that was already cancelled before starting the request', async () => {
    const controller = new AbortController()
    controller.abort()

    await expect(
      postFormDataWithProgress('/upload', new FormData(), {
        onProgress: vi.fn(),
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(FakeXMLHttpRequest.instances).toHaveLength(0)
  })
})
