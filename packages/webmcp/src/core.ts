import { z } from 'zod'

export type ToolKind = 'read' | 'navigate' | 'write'
export type ToolStatus =
  | 'ok'
  | 'invalid_input'
  | 'denied'
  | 'confirmation_required'
  | 'busy'
  | 'cancelled'
  | 'invalid_output'
  | 'failed'
  | 'outcome_unknown'
export type ToolContext = { signal: AbortSignal }
export type ToolMeta = Readonly<{ name: string; description: string; kind: ToolKind }>
export type ToolEvent = { name: string; kind: ToolKind; status: ToolStatus; durationMs: number }
export type Policy = {
  authorize: (tool: ToolMeta, context: ToolContext) => boolean | Promise<boolean>
  confirm?: (
    request: { tool: ToolMeta; summary: string },
    context: ToolContext,
  ) => boolean | Promise<boolean>
  onEvent?: (event: ToolEvent) => void
  maxInputBytes?: number
  maxOutputBytes?: number
}
export type ToolResponse = { content: { type: 'text'; text: string }[]; isError?: true }
export type Tool = ToolMeta & {
  inputSchema: object
  parse: (value: unknown) => Promise<{ success: true; data: unknown } | { success: false }>
  summary?: (value: unknown) => string
  execute: (
    value: unknown,
    context: ToolContext,
  ) => Promise<{ success: true; data: unknown } | { success: false }>
}
export function defineTool<I extends z.ZodObject, O extends z.ZodType>(
  options: ToolMeta & {
    input: I
    output: O
    execute: (input: z.output<I>, context: ToolContext) => z.input<O> | Promise<z.input<O>>
  } & (
      | { kind: 'write'; confirmation: (input: z.output<I>) => string }
      | { kind: 'read' | 'navigate'; confirmation?: never }
    ),
): Tool {
  if (!/^[a-z][a-z0-9_]{0,63}$/.test(options.name)) throw new Error('Invalid tool name.')
  if (!options.description.trim() || options.description.length > 500)
    throw new Error('Invalid tool description.')
  const inputSchema = z.toJSONSchema(options.input, { io: 'input' })
  return Object.freeze({
    name: options.name,
    description: options.description,
    kind: options.kind,
    inputSchema,
    async parse(value: unknown) {
      if (
        !value ||
        typeof value !== 'object' ||
        Array.isArray(value) ||
        Object.keys(value).some((key) => !Object.hasOwn(options.input.shape, key))
      )
        return { success: false }
      return options.input.safeParseAsync(value)
    },
    summary: options.confirmation
      ? (value: unknown) => options.confirmation!(value as z.output<I>)
      : undefined,
    async execute(value: unknown, context: ToolContext) {
      return options.output.safeParseAsync(await options.execute(value as z.output<I>, context))
    },
  })
}
const bytes = (value: string) => new TextEncoder().encode(value).byteLength
const error = (status: ToolStatus): ToolResponse => ({
  isError: true,
  content: [{ type: 'text', text: status }],
})
const validLimit = (value: number | undefined, fallback: number) =>
  value === undefined ? fallback : Number.isSafeInteger(value) && value > 0 ? value : 0

/** One runtime per authenticated session. Disposing revokes in-flight and future calls. */
export function createRuntime(policy: Policy) {
  const lifetime = new AbortController()
  let writePending = false
  const maxInputBytes = validLimit(policy.maxInputBytes, 8192)
  const maxOutputBytes = validLimit(policy.maxOutputBytes, 32768)
  return {
    dispose: () => lifetime.abort(),
    async invoke(tool: Tool, raw: unknown, signal?: AbortSignal): Promise<ToolResponse> {
      const start = performance.now()
      const context = {
        signal: signal ? AbortSignal.any([signal, lifetime.signal]) : lifetime.signal,
      }
      let status: ToolStatus = 'failed'
      let locked = false
      let writeStarted = false
      const fail = (reason: ToolStatus) => {
        status = writeStarted ? 'outcome_unknown' : reason
        return error(status)
      }
      const active = () => !context.signal.aborted
      // Only public metadata, never input or results, reaches telemetry.
      const meta = { name: tool.name, kind: tool.kind, description: tool.description }
      try {
        if (!active()) return fail('cancelled')
        try {
          const wire = JSON.stringify(raw)
          if (wire === undefined || bytes(wire) > maxInputBytes) return fail('invalid_input')
        } catch {
          return fail('invalid_input')
        }
        const parsed = await tool.parse(raw)
        if (!active()) return fail('cancelled')
        if (!parsed.success) return fail('invalid_input')
        if (tool.kind === 'write') {
          if (writePending) return fail('busy')
          writePending = locked = true
        }
        if ((await policy.authorize(meta, context)) !== true) return fail('denied')
        if (!active()) return fail('cancelled')
        if (tool.kind === 'write') {
          if (!policy.confirm || !tool.summary) return fail('confirmation_required')
          const summary = tool.summary(parsed.data)
          if (!summary.trim() || summary.length > 500) return fail('confirmation_required')
          if ((await policy.confirm({ tool: meta, summary }, context)) !== true)
            return fail('denied')
          if (!active()) return fail('cancelled')
          if ((await policy.authorize(meta, context)) !== true) return fail('denied')
          if (!active()) return fail('cancelled')
        }
        writeStarted = tool.kind === 'write'
        const result = await tool.execute(parsed.data, context)
        if (!active()) return fail('cancelled')
        if (!result.success) return fail('invalid_output')
        let wire: string | undefined
        try {
          wire = JSON.stringify(result.data)
        } catch {
          return fail('invalid_output')
        }
        if (wire === undefined || bytes(wire) > maxOutputBytes) return fail('invalid_output')
        status = 'ok'
        return { content: [{ type: 'text', text: wire }] }
      } catch {
        return fail(active() ? 'failed' : 'cancelled')
      } finally {
        if (locked) writePending = false
        try {
          policy.onEvent?.({
            name: meta.name,
            kind: meta.kind,
            status,
            durationMs: performance.now() - start,
          })
        } catch {
          /* telemetry cannot change the result */
        }
      }
    },
  }
}

/** Build only fixed, same-origin paths. Filter keys and values come from the tool's strict schema. */
export function filterPath(
  path: string,
  filters: Record<string, string | number | boolean | null | undefined> = {},
) {
  if (!/^\/[a-zA-Z0-9_/-]*$/.test(path) || path.includes('//'))
    throw new Error('Expected a fixed internal path.')
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null) params.set(key, String(value))
  }
  return params.size ? `${path}?${params}` : path
}
