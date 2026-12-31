'use client'

import { useWebMCP } from 'use-webmcp-tool'
import { z } from 'zod'

export function useWebMCPTool<S extends z.ZodType>(options: {
  name: string
  description: string
  schema: S
  enabled?: boolean
  readOnly?: boolean
  execute: (input: z.output<S>, signal?: AbortSignal) => Promise<unknown>
}) {
  return useWebMCP({
    name: options.name,
    description: options.description,
    inputSchema: z.toJSONSchema(options.schema, { io: 'input' }),
    enabled: options.enabled,
    annotations: { readOnlyHint: options.readOnly === true },
    async execute(input: unknown, context) {
      const parsed = options.schema.safeParse(input)
      if (!parsed.success) throw new Error('Invalid tool arguments.')
      try {
        if (context?.signal?.aborted) throw new Error('Cancelled.')
        return await options.execute(parsed.data, context?.signal)
      } catch {
        throw new Error('Tool unavailable, denied or cancelled.')
      }
    },
  })
}
