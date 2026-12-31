/** CPU-only benchmark of the actual input contracts + URL construction, not agent latency. */
import { performance } from 'node:perf_hooks'

import { filterHref, leadsInput, projectsInput, tasksInput } from '../lib/webmcp/pilot'

const scenarios = [
  () =>
    filterHref(
      '/leads',
      leadsInput.parse({ q: 'Empresa ficticia', status: 'new', attention: 'urgent' }),
    ),
  () => filterHref('/projects', projectsInput.parse({ q: 'Proyecto ficticio', status: 'active' })),
  () =>
    filterHref('/tasks', tasksInput.parse({ status: 'todo', priority: 'urgent', blocked: true })),
]
const execute = (i: number) => scenarios[i % scenarios.length]!()
for (let i = 0; i < 3000; i++) execute(i)
const times: number[] = []
const start = performance.now()
for (let i = 0; i < 30_000; i++) {
  const began = performance.now()
  execute(i)
  times.push(performance.now() - began)
}
const elapsed = performance.now() - start
times.sort((a, b) => a - b)
console.log(
  JSON.stringify(
    {
      node: process.version,
      scenarios: 3,
      warmup: 3000,
      iterations: times.length,
      totalMs: elapsed,
      p50Ms: times[Math.floor(times.length * 0.5)],
      p95Ms: times[Math.floor(times.length * 0.95)],
      p99Ms: times[Math.floor(times.length * 0.99)],
    },
    null,
    2,
  ),
)
