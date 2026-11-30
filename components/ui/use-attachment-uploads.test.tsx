import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useAttachmentUploads } from './use-attachment-uploads'

class FakeXMLHttpRequest {
  static instances: FakeXMLHttpRequest[] = []
  upload = { onprogress: null as ((event: unknown) => void) | null }
  status = 201
  responseText = '{"id":"attachment-1"}'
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

describe('useAttachmentUploads', () => {
  it('cancels the active upload and does not start the rest of its batch', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXMLHttpRequest)
    const onSettled = vi.fn()
    const { result } = renderHook(() => useAttachmentUploads('lead', 'lead-1', onSettled))
    const first = new File(['one'], 'one.pdf', { type: 'application/pdf' })
    const second = new File(['two'], 'two.pdf', { type: 'application/pdf' })

    act(() => result.current.add([first, second]))
    const request = FakeXMLHttpRequest.instances[0]
    expect(request).toBeDefined()
    expect(FakeXMLHttpRequest.instances).toHaveLength(1)
    act(() => result.current.cancel())
    await waitFor(() => expect(result.current.uploading).toBe(false))

    expect(request?.abort).toHaveBeenCalledOnce()
    expect(FakeXMLHttpRequest.instances).toHaveLength(1)
    expect(result.current.entries).toMatchObject([
      { file: first, status: 'error', error: expect.stringContaining('se canceló') },
      { file: second, status: 'error', error: expect.stringContaining('No se inició') },
    ])
    expect(onSettled).toHaveBeenCalledOnce()
  })
})
