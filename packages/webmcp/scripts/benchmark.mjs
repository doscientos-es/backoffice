import { performance } from 'node:perf_hooks'

import { z } from 'zod'

import { createRuntime, defineTool } from '../dist/index.js'
const runtime = createRuntime({ authorize: () => true, confirm: () => true })
const input = z.strictObject({ id: z.string().max(20) })
const output = z.strictObject({ id: z.string() })
const tools = [
  defineTool({
    name: 'read_item',
    description: 'Read an item',
    kind: 'read',
    input,
    output,
    execute: (value) => value,
  }),
  defineTool({
    name: 'write_item',
    description: 'Write an item',
    kind: 'write',
    input,
    output,
    confirmation: (value) => `Save ${value.id}?`,
    execute: (value) => value,
  }),
]
const samples = 10000
for (const tool of tools) {
  for (let i = 0; i < 1000; i++) await runtime.invoke(tool, { id: 'fixture' })
  const times = []
  const start = performance.now()
  for (let i = 0; i < samples; i++) {
    const before = performance.now()
    const result = await runtime.invoke(tool, { id: 'fixture' })
    if (result.isError) throw Error('Benchmark failed')
    times.push(performance.now() - before)
  }
  const elapsedMs = performance.now() - start
  times.sort((a, b) => a - b)
  console.log(
    JSON.stringify({
      kind: tool.kind,
      samples,
      elapsedMs,
      p50Ms: times[5000],
      p95Ms: times[9500],
      p99Ms: times[9900],
    }),
  )
}
