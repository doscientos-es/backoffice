import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  id: '36a13bfa-6e8f-4fe9-9d79-69558b8a72c2',
  role: 'member',
  doc: {
    id: '',
    category: '',
    storage_path: '',
    version: 1,
    visibility: 'all_team',
    deleted_at: null,
  },
  revisions: new Map<number, string>(),
  rpc: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  sign: vi.fn(),
}))

vi.mock('@/lib/auth', () => ({
  requireUser: async () => ({ id: 'member-1', role: mocks.role }),
}))
vi.mock('@/lib/internal-documents', () => ({ indexInternalDocument: vi.fn() }))
vi.mock('@/lib/storage', () => ({
  getStorage: () => ({ upload: mocks.upload, remove: mocks.remove, createSignedUrl: mocks.sign }),
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: mocks.rpc }) }))
vi.mock('@/lib/supabase/server', () => ({
  createServerClient: async () => ({
    from: (table: string) => ({
      select: () => ({
        eq: (field: string, id: string) => {
          expect(id).toBe(mocks.id)
          if (table === 'internal_documents') {
            expect(field).toBe('id')
            return { maybeSingle: async () => ({ data: mocks.doc, error: null }) }
          }
          expect(table).toBe('internal_document_revisions')
          expect(field).toBe('document_id')
          return {
            eq: (revisionField: string, version: number) => ({
              maybeSingle: async () => {
                expect(revisionField).toBe('version')
                const path = mocks.revisions.get(version)
                // Intentionally permissive fixture: the route must not sign even if
                // a database policy returns an admin-only revision.
                return {
                  data: path ? { storage_path: path, internal_documents: mocks.doc } : null,
                  error: null,
                }
              },
            }),
          }
        },
      }),
    }),
  }),
}))

import { POST } from '../../../replace/route'
import { GET } from './route'

function download(version: string) {
  return GET(new NextRequest('http://localhost/download'), {
    params: Promise.resolve({ id: mocks.id, version }),
  })
}

function replace() {
  const form = new FormData()
  form.set('file', new File(['v2'], 'document.pdf', { type: 'application/pdf' }))
  const request = new NextRequest('http://localhost/replace', { method: 'POST' })
  vi.spyOn(request, 'formData').mockResolvedValue(form)
  return POST(request, { params: Promise.resolve({ id: mocks.id }) })
}

describe('internal document revisions', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.role = 'member'
    mocks.doc = {
      id: mocks.id,
      category: 'legal',
      storage_path: `legal/${mocks.id}/original.pdf`,
      version: 1,
      visibility: 'all_team',
      deleted_at: null,
    }
    mocks.revisions.clear()
    mocks.upload.mockResolvedValue({ error: null })
    mocks.remove.mockResolvedValue({ error: null })
    mocks.sign.mockResolvedValue({ url: 'https://storage.example/download', error: null })
  })

  it('still downloads v1 after replacing with v2 and moving the document to another category', async () => {
    const original = mocks.doc.storage_path
    mocks.rpc.mockImplementation(async (name, args) => {
      expect(name).toBe('replace_internal_document_file')
      expect(args.p_expected_version).toBe(1)
      expect(args.p_expected_path).toBe(original)
      expect(args.p_expected_category).toBe('legal')
      mocks.revisions.set(1, original)
      mocks.doc = { ...mocks.doc, storage_path: args.p_new_path, version: 2 }
      return { data: true, error: null }
    })

    expect((await replace()).status).toBe(200)
    expect(mocks.remove).not.toHaveBeenCalled()
    mocks.doc.category = 'finance'
    const response = await download('1')

    expect(response.status).toBe(307)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(mocks.sign).toHaveBeenCalledWith('internal-docs', original, 120, { download: true })
  })

  it('does not sign links outside the current document visibility or for missing revisions', async () => {
    mocks.revisions.set(1, mocks.doc.storage_path)
    mocks.doc.visibility = 'admins_only'

    expect((await download('1')).status).toBe(404)
    mocks.role = 'admin'
    expect((await download('2')).status).toBe(404)
    expect(mocks.sign).not.toHaveBeenCalled()
    expect((await download('1')).status).toBe(307)
  })

  it('cleans up only the losing uploads and preserves an upload if commit status is unknown', async () => {
    mocks.rpc.mockResolvedValue({ data: false, error: null })

    expect((await replace()).status).toBe(409)
    expect((await replace()).status).toBe(409)
    const paths = mocks.upload.mock.calls.map((call) => call[1])
    expect(paths[0]).not.toBe(paths[1])
    expect(mocks.remove.mock.calls).toEqual(paths.map((path) => ['internal-docs', [path]]))

    mocks.rpc.mockResolvedValue({ data: null, error: { code: '', message: 'Network issue' } })
    expect((await replace()).status).toBe(500)
    expect(mocks.remove).toHaveBeenCalledTimes(2)
  })
})
