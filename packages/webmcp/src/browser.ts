import { createRuntime, type Policy, type Tool, type ToolResponse } from './core.js'

export type BrowserTool = {
  name: string
  description: string
  inputSchema: object
  annotations: { readOnlyHint: boolean }
  execute: (input: unknown, context?: { signal?: AbortSignal }) => Promise<ToolResponse>
}
export type ModelContext = {
  registerTool: (tool: BrowserTool, options: { signal: AbortSignal }) => void | Promise<void>
  waitForToolsUntil?: (promise: Promise<unknown>) => void
}
export function getModelContext(): ModelContext | undefined {
  if (typeof document === 'undefined') return undefined
  const context = (document as Document & { modelContext?: ModelContext }).modelContext
  return typeof context?.registerTool === 'function' ? context : undefined
}
/** Register against the browser itself, not a polyfill. Opt in explicitly. */
export function mountTools(options: {
  tools: readonly Tool[]
  policy: Policy
  enabled?: boolean
  context?: ModelContext
}) {
  const context = options.enabled === true ? (options.context ?? getModelContext()) : undefined
  const controller = new AbortController()
  const runtime = createRuntime(options.policy)
  const dispose = () => {
    runtime.dispose()
    controller.abort()
  }
  const names = new Set(options.tools.map((tool) => tool.name))
  const ready = (async () => {
    if (!context) return false
    if (names.size !== options.tools.length) throw new Error('Duplicate WebMCP tool name.')
    try {
      await Promise.all(
        options.tools.map((tool) =>
          context.registerTool(
            {
              name: tool.name,
              description: tool.description,
              inputSchema: tool.inputSchema,
              annotations: { readOnlyHint: tool.kind === 'read' },
              execute: (input, call) => runtime.invoke(tool, input, call?.signal),
            },
            { signal: controller.signal },
          ),
        ),
      )
      return !controller.signal.aborted
    } catch {
      dispose()
      throw new Error('WebMCP registration failed.')
    }
  })()
  try {
    context?.waitForToolsUntil?.(ready)
  } catch {
    /* optional browser readiness hint */
  }
  return { supported: !!context, ready, dispose }
}
