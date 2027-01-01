import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import { mountTools, type BrowserTool, type ModelContext } from './browser.js'
import { createConfirmationBroker } from './confirmation.js'
import { createRuntime, defineTool, filterPath, type Policy } from './core.js'

const input = z.strictObject({ id: z.string().min(1).max(20) })
const output = z.object({ id: z.string() })
const read = (
  execute = vi.fn(async (value: { id: string }) => ({ ...value, secret: 'private' })),
) =>
  defineTool({
    name: 'read_item',
    description: 'Read one item',
    kind: 'read',
    input,
    output,
    execute,
  })
const write = (execute = vi.fn(async (value: { id: string }) => value)) =>
  defineTool({
    name: 'save_item',
    description: 'Save one item',
    kind: 'write',
    input,
    output,
    execute,
    confirmation: (value) => `Save ${value.id}?`,
  })
const allowed = (): Policy => ({ authorize: () => true })
const raw = { id: '1' }
const text = (response: Awaited<ReturnType<ReturnType<typeof createRuntime>['invoke']>>) =>
  response.content[0]?.text
const deferred = <T>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

describe('typed execution policy', () => {
  it('strips non-output fields and emits only metadata', async () => {
    const onEvent = vi.fn()
    const result = await createRuntime({ ...allowed(), onEvent }).invoke(read(), raw)
    expect(text(result)).toBe('{"id":"1"}')
    expect(onEvent).toHaveBeenCalledWith({
      name: 'read_item',
      kind: 'read',
      status: 'ok',
      durationMs: expect.any(Number),
    })
  })
  it.each([null, {}, { id: 2 }, { id: '1', extra: true }, { id: '' }, { id: 'x'.repeat(21) }])(
    'rejects invalid input %j before authorization',
    async (invalid) => {
      const authorize = vi.fn(() => true)
      expect(text(await createRuntime({ authorize }).invoke(read(), invalid))).toBe('invalid_input')
      expect(authorize).not.toHaveBeenCalled()
    },
  )
  it('denies access and redacts thrown errors', async () => {
    expect(text(await createRuntime({ authorize: () => false }).invoke(read(), raw))).toBe('denied')
    expect(
      text(
        await createRuntime({
          authorize: () => {
            throw Error('private')
          },
        }).invoke(read(), raw),
      ),
    ).toBe('failed')
  })
  it('requires an explicit host confirmation', async () => {
    const execute = vi.fn(async (value: { id: string }) => value)
    expect(text(await createRuntime(allowed()).invoke(write(execute), raw))).toBe(
      'confirmation_required',
    )
    expect(execute).not.toHaveBeenCalled()
  })
  it('asks for confirmation and reauthorizes before executing', async () => {
    const authorize = vi.fn(() => true)
    const confirm = vi.fn(() => true)
    const execute = vi.fn(async (value: { id: string }) => value)
    expect(text(await createRuntime({ authorize, confirm }).invoke(write(execute), raw))).toBe(
      '{"id":"1"}',
    )
    expect(authorize).toHaveBeenCalledTimes(2)
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ summary: 'Save 1?' }),
      expect.anything(),
    )
    expect(execute).toHaveBeenCalledTimes(1)
    expect(confirm.mock.invocationCallOrder[0]).toBeLessThan(authorize.mock.invocationCallOrder[1]!)
  })
  it('does not execute on rejection or permission change', async () => {
    const execute = vi.fn(async (value: { id: string }) => value)
    expect(
      text(await createRuntime({ ...allowed(), confirm: () => false }).invoke(write(execute), raw)),
    ).toBe('denied')
    const authorize = vi.fn().mockReturnValueOnce(true).mockReturnValueOnce(false)
    expect(
      text(await createRuntime({ authorize, confirm: () => true }).invoke(write(execute), raw)),
    ).toBe('denied')
    expect(execute).not.toHaveBeenCalled()
  })
  it('serializes writes within a session even when confirmation is pending', async () => {
    const confirmation = deferred<boolean>()
    const started = deferred<boolean>()
    const runtime = createRuntime({
      ...allowed(),
      confirm: () => {
        started.resolve(true)
        return confirmation.promise
      },
    })
    const pending = runtime.invoke(write(), raw)
    await started.promise
    expect(text(await runtime.invoke(write(), raw))).toBe('busy')
    confirmation.resolve(true)
    expect((await pending).isError).toBeUndefined()
  })
  it('revokes an old session while authorization is pending', async () => {
    const gate = deferred<boolean>()
    const started = deferred<boolean>()
    const execute = vi.fn(async (value: { id: string }) => ({ ...value, secret: 'private' }))
    const runtime = createRuntime({
      authorize: () => {
        started.resolve(true)
        return gate.promise
      },
    })
    const pending = runtime.invoke(read(execute), raw)
    await started.promise
    runtime.dispose()
    gate.resolve(true)
    expect(text(await pending)).toBe('cancelled')
    expect(text(await runtime.invoke(read(execute), raw))).toBe('cancelled')
    expect(execute).not.toHaveBeenCalled()
  })
  it('honors browser cancellation while confirmation is pending', async () => {
    const gate = deferred<boolean>()
    const started = deferred<boolean>()
    const execute = vi.fn(async (value: { id: string }) => value)
    const controller = new AbortController()
    const pending = createRuntime({
      ...allowed(),
      confirm: () => {
        started.resolve(true)
        return gate.promise
      },
    }).invoke(write(execute), raw, controller.signal)
    await started.promise
    controller.abort()
    gate.resolve(true)
    expect(text(await pending)).toBe('cancelled')
    expect(execute).not.toHaveBeenCalled()
  })
  it('bounds input and output by UTF-8 bytes', async () => {
    expect(
      text(await createRuntime({ ...allowed(), maxInputBytes: 10 }).invoke(read(), { id: 'éé' })),
    ).toBe('invalid_input')
    expect(
      text(await createRuntime({ ...allowed(), maxOutputBytes: 10 }).invoke(read(), { id: 'éé' })),
    ).toBe('invalid_output')
  })
  it('validates output again, including runtime mismatches', async () => {
    const mismatch = defineTool({
      name: 'bad_output',
      kind: 'read',
      description: 'Test output',
      input,
      output: z.string().min(5),
      execute: () => 'x',
    })
    expect(text(await createRuntime(allowed()).invoke(mismatch, raw))).toBe('invalid_output')
  })
  it('ignores telemetry exceptions', async () => {
    expect(
      (
        await createRuntime({
          ...allowed(),
          onEvent: () => {
            throw Error('telemetry')
          },
        }).invoke(read(), raw)
      ).isError,
    ).toBeUndefined()
  })
  it.each([
    'https://external.test',
    '//external.test',
    '/\\external.test',
    '/%2fexternal.test',
    '/a?x=1',
    '/a/../b',
  ])('rejects unsafe path %s', (path) => {
    expect(() => filterPath(path)).toThrow()
  })
  it('encodes filters without leaking path control', () =>
    expect(filterPath('/tasks', { q: 'a&b', blocked: false, omit: null })).toBe(
      '/tasks?q=a%26b&blocked=false',
    ))
})

describe('browser registry', () => {
  const mock = () => {
    const registry = new Map<string, BrowserTool>()
    const context: ModelContext = {
      registerTool: (tool, { signal }) => {
        registry.set(tool.name, tool)
        signal.addEventListener('abort', () => registry.delete(tool.name), { once: true })
      },
    }
    return { registry, context }
  }
  it('does not register by default', async () => {
    const { registry, context } = mock()
    expect(await mountTools({ tools: [read()], policy: allowed(), context }).ready).toBe(false)
    expect(registry.size).toBe(0)
  })
  it('registers metadata and revokes even retained callbacks', async () => {
    const { registry, context } = mock()
    const mounted = mountTools({
      tools: [read(), write()],
      policy: allowed(),
      context,
      enabled: true,
    })
    expect(await mounted.ready).toBe(true)
    const tool = registry.get('read_item')!
    expect(tool.annotations.readOnlyHint).toBe(true)
    expect(registry.get('save_item')?.annotations.readOnlyHint).toBe(false)
    expect(text(await tool.execute(raw))).toBe('{"id":"1"}')
    mounted.dispose()
    expect(registry.size).toBe(0)
    expect(text(await tool.execute(raw))).toBe('cancelled')
  })
  it('rejects duplicate names before touching browser', async () => {
    const { registry, context } = mock()
    await expect(
      mountTools({ tools: [read(), read()], policy: allowed(), context, enabled: true }).ready,
    ).rejects.toThrow('Duplicate')
    expect(registry.size).toBe(0)
  })
  it('cleans up partial registration on failure', async () => {
    const { registry, context } = mock()
    const register = context.registerTool
    context.registerTool = (tool, opts) => {
      if (tool.name === 'save_item') throw Error('internal')
      return register(tool, opts)
    }
    await expect(
      mountTools({ tools: [read(), write()], policy: allowed(), context, enabled: true }).ready,
    ).rejects.toThrow('registration failed')
    expect(registry.size).toBe(0)
  })
})

describe('human confirmation broker', () => {
  const request = {
    tool: { name: 'save_item', description: 'Save one item', kind: 'write' as const },
    summary: 'Save 1?',
  }
  it('requires the current request ID and an explicit decision', async () => {
    const broker = createConfirmationBroker()
    const signal = new AbortController().signal
    const pending = broker.confirm(request, { signal })
    const id = broker.getSnapshot()!.id
    broker.respond(id + 1, true)
    expect(broker.getSnapshot()?.id).toBe(id)
    expect(await broker.confirm(request, { signal })).toBe(false)
    broker.respond(id, true)
    expect(await pending).toBe(true)
    expect(broker.getSnapshot()).toBeNull()
  })
  it('denies on cancellation and ignores stale approval', async () => {
    const broker = createConfirmationBroker()
    const controller = new AbortController()
    const pending = broker.confirm(request, { signal: controller.signal })
    const id = broker.getSnapshot()!.id
    controller.abort()
    expect(await pending).toBe(false)
    const second = broker.confirm(request, { signal: new AbortController().signal })
    broker.respond(id, true)
    expect(broker.getSnapshot()?.id).not.toBe(id)
    broker.dismiss()
    expect(await second).toBe(false)
  })
  it('expires untouched requests', async () => {
    const broker = createConfirmationBroker(5)
    expect(await broker.confirm(request, { signal: new AbortController().signal })).toBe(false)
    expect(broker.getSnapshot()).toBeNull()
  })
  it('reports uncertainty if a started write throws', async () => {
    const tool = write(
      vi.fn(async () => {
        throw Error('maybe saved')
      }),
    )
    expect(text(await createRuntime({ ...allowed(), confirm: () => true }).invoke(tool, raw))).toBe(
      'outcome_unknown',
    )
  })
})
