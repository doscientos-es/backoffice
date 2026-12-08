import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  authError: false,
  role: 'member',
  storageError: null as string | null,
  uploads: [] as Array<{ bucket: string; path: string; contentType?: string }>,
  removeCalls: [] as string[][],
  insertedDocument: null as Record<string, unknown> | null,
  event: null as Record<string, unknown> | null,
  dbResult: {
    data: { id: 'doc-1' } as { id: string } | null,
    error: null as { message: string } | null,
  },
  indexError: false,
  log: { error: vi.fn() },
}))

vi.mock('@/lib/auth', () => ({
  requireUser: vi.fn(async () => {
    if (mocks.authError) throw new Error('Not authenticated')
    return { id: 'user-1', role: mocks.role }
  }),
}))

vi.mock('@/lib/internal-documents', () => ({
  indexInternalDocument: vi.fn(async () => {
    if (mocks.indexError) throw new Error('index unavailable')
  }),
}))

vi.mock('@/lib/logger', () => ({ scopedLogger: () => mocks.log }))

vi.mock('@/lib/storage', () => ({
  getStorage: () => ({
    upload: async (
      bucket: string,
      path: string,
      _data: ArrayBuffer,
      options?: { contentType?: string },
    ) => {
      mocks.uploads.push({ bucket, path, contentType: options?.contentType })
      return { error: mocks.storageError }
    },
    remove: async (_bucket: string, paths: string[]) => {
      mocks.removeCalls.push(paths)
      return { error: null }
    },
  }),
}))

vi.mock('@/lib/supabase/server', () => ({
  createServerClient: vi.fn(async () => ({
    from: (table: string) => ({
      insert: (input: Record<string, unknown>) => {
        if (table === 'internal_documents') {
          mocks.insertedDocument = input
          return { select: () => ({ single: async () => mocks.dbResult }) }
        }
        mocks.event = input
        return Promise.resolve({ error: null })
      },
    }),
  })),
}))

import { NextRequest } from 'next/server'

import { POST } from './route'

function makeFile(size = 4): File {
  return new File([new Uint8Array(size)], 'guide.pdf', { type: 'application/pdf' })
}

function uploadRequest(file?: File): NextRequest {
  const formData = new FormData()
  if (file) formData.set('file', file)
  formData.set('name', 'Guía interna')
  formData.set('category', 'policies')
  formData.set('visibility', 'all_team')
  const request = new NextRequest('http://localhost/api/internal-docs/upload', {
    method: 'POST',
    body: formData,
  })
  vi.spyOn(request, 'formData').mockResolvedValue(formData)
  return request
}

describe('POST /api/internal-docs/upload', () => {
  beforeEach(() => {
    mocks.authError = false
    mocks.role = 'member'
    mocks.storageError = null
    mocks.uploads = []
    mocks.removeCalls = []
    mocks.insertedDocument = null
    mocks.event = null
    mocks.dbResult = { data: { id: 'doc-1' }, error: null }
    mocks.indexError = false
    mocks.log.error.mockClear()
  })

  it('requires an authenticated user and blocks viewers', async () => {
    mocks.authError = true
    expect((await POST(uploadRequest(makeFile()))).status).toBe(401)

    mocks.authError = false
    mocks.role = 'viewer'
    expect((await POST(uploadRequest(makeFile()))).status).toBe(403)
  })

  it('returns structured feedback for empty and oversized files', async () => {
    const emptyResponse = await POST(uploadRequest(makeFile(0)))
    expect(emptyResponse.status).toBe(400)
    expect(await emptyResponse.json()).toMatchObject({ errorCode: 'file_empty' })

    const oversized = makeFile(1)
    Object.defineProperty(oversized, 'size', { value: 50 * 1024 * 1024 + 1 })
    const largeResponse = await POST(uploadRequest(oversized))
    expect(largeResponse.status).toBe(413)
    expect(await largeResponse.json()).toMatchObject({ errorCode: 'file_too_large' })
    expect(mocks.uploads).toHaveLength(0)
  })

  it('returns storage errors without creating a database row', async () => {
    mocks.storageError = 'Storage unavailable'
    const response = await POST(uploadRequest(makeFile()))
    expect(response.status).toBe(500)
    expect(await response.json()).toMatchObject({ error: 'Storage unavailable' })
    expect(mocks.insertedDocument).toBeNull()
  })

  it('removes the uploaded object when database persistence fails', async () => {
    mocks.dbResult = { data: null, error: { message: 'constraint violation' } }
    const response = await POST(uploadRequest(makeFile()))
    expect(response.status).toBe(500)
    expect(mocks.uploads).toHaveLength(1)
    expect(mocks.uploads[0]?.path).toMatch(/^documents\/[\da-f-]{36}\/v1-[\da-f-]{36}-guide\.pdf$/)
    expect(mocks.removeCalls).toEqual([[mocks.uploads[0]?.path]])
  })

  it('persists and audits the document while keeping indexing best-effort', async () => {
    mocks.indexError = true
    const response = await POST(uploadRequest(makeFile()))
    expect(response.status).toBe(201)
    expect(await response.json()).toEqual({ id: 'doc-1' })
    expect(mocks.uploads[0]).toMatchObject({
      bucket: 'internal-docs',
      contentType: 'application/pdf',
    })
    expect(mocks.insertedDocument).toMatchObject({
      name: 'Guía interna',
      category: 'policies',
      uploaded_by: 'user-1',
    })
    expect(mocks.event).toMatchObject({ action: 'created', actor_id: 'user-1' })
    expect(mocks.log.error).toHaveBeenCalledOnce()
  })
})
