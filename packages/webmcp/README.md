# @doscientos/webmcp — 0.2.0

Small, typed WebMCP toolkit for operational web apps. **Separate from UI and server MCP.** Expose intentional business capabilities to a compatible browser agent using the user's existing authenticated session. No polyfill, transport, automatic DOM crawling or automatic CRUD.

## Install

This release candidate is private and not on npm. Build and pack with `pnpm install && pnpm check && pnpm pack` from this package directory (Node >=22.18, pnpm 9). In the consumer:

```sh
pnpm add ./doscientos-webmcp-0.2.0.tgz zod
# React already installed? Nothing else needed.
```

| Export | Purpose |
| --- | --- |
| `@doscientos/webmcp` | All framework-independent helpers, no React runtime |
| `@doscientos/webmcp/core` | Typed tool definitions, policy runtime, filter paths |
| `@doscientos/webmcp/browser` | Native browser registration, disposal, support detection |
| `@doscientos/webmcp/react` | React 18+ client hooks and headless registration component |

The React adapter does not depend on a router or UI library. The direct browser adapter uses the native `document.modelContext.registerTool` contract and AbortSignal-based cleanup, not its own implementation of the protocol. Unsupported browsers are a no-op; the React adapter checks for late availability for up to 10 seconds when enabled. No provider, API key or separate backend is required.

## Example: navigate to filtered work

```tsx
'use client'
import { useMemo } from 'react'
import { z } from 'zod'
import { defineTool, filterPath, type Policy } from '@doscientos/webmcp'
import { WebMCPTools } from '@doscientos/webmcp/react'

function AgentTools({ enabled, sessionKey, navigate, authorize }: {
  enabled: boolean
  sessionKey: string
  navigate: (href: string) => void
  authorize: () => Promise<boolean> // live server-side check of identity, role, tenant, feature flag
}) {
  const policy = useMemo<Policy>(() => ({ authorize }), [authorize])
  const tools = useMemo(() => [defineTool({
    name: 'filter_tasks',
    description: 'Open tasks filtered by status; no records are edited.',
    kind: 'navigate',
    input: z.strictObject({ status: z.enum(['todo', 'done']) }),
    output: z.strictObject({ status: z.literal('navigation_requested') }),
    execute: ({ status }, { signal }) => {
      signal.throwIfAborted()
      navigate(filterPath('/tasks', { status }))
      return { status: 'navigation_requested' as const }
    },
  })], [navigate])
  return <WebMCPTools tools={tools} policy={policy} enabled={enabled} sessionKey={sessionKey} />
}
```

Mount under the authenticated shell (Next.js client component, Vite React, Astro React island), or within a route for contextual tools. Keep tool arrays, policy and callbacks memoized. Change sessionKey on identity/tenant/role changes; unmount or disable on logout. Use one registry for related tools and unique names per document. `useWebMCPTools` returns supported/registered/error for diagnostics. Registration is not permission: verify the current user, role, tenant and object in the server action. Navigation reports a request, not completion.

## Read and write examples

- Read: return a small explicit output DTO from a server-side RLS-protected query (e.g. 10 overdue task IDs and titles). Never return a raw record or arbitrary result.
- Navigate: open a fixed route or exact detail ID validated by a schema. Use the existing router and URL filters. `filterPath` accepts fixed ASCII internal paths only and encodes values; it does not authorize routes.
- Write: use the same validated, authorized server action as the app UI. A write must declare a summary generated from the validated input. It will not execute without an explicit confirmation policy. The policy runs before and after confirmation, and only one write can be in flight per mounted runtime (not across tabs).

```tsx
import { useMemo } from 'react'
import { z } from 'zod'
import { defineTool, createConfirmationBroker, type Policy } from '@doscientos/webmcp'
import { WebMCPTools, useWebMCPConfirmation } from '@doscientos/webmcp/react'

// Host implements allowTaskWrite and completeTask with live server authorization,
// tenant/object permission, audit and server idempotency; use existing actions.
function TaskAgent({ enabled, sessionKey, allowTaskWrite, completeTask }: {
  enabled: boolean; sessionKey: string
  allowTaskWrite: () => Promise<boolean>
  completeTask: (id: string, signal: AbortSignal) => Promise<{ id: string; done: boolean }>
}) {
  const broker = useMemo(() => createConfirmationBroker(), [])
  const { request, respond } = useWebMCPConfirmation(broker)
  const policy = useMemo<Policy>(() => ({ authorize: allowTaskWrite, confirm: broker.confirm }), [allowTaskWrite, broker])
  const tools = useMemo(() => [defineTool({
    name: 'complete_task',
    kind: 'write',
    description: 'Mark one task complete after human confirmation.',
    input: z.strictObject({ id: z.uuid() }),
    output: z.strictObject({ id: z.uuid(), done: z.literal(true) }),
    confirmation: ({ id }) => `Complete task ${id}?`,
    execute: async ({ id }, { signal }) => {
      signal.throwIfAborted()
      const result = await completeTask(id, signal)
      if (!result.done) throw new Error('Unconfirmed result')
      return { id: result.id, done: true as const }
    },
  })], [completeTask])
  return <>
    <WebMCPTools tools={tools} policy={policy} enabled={enabled} sessionKey={sessionKey} />
    {request && <dialog open aria-label="Confirm action">
      <p>{request.summary}</p>
      <button onClick={() => respond(request.id, false)}>Cancel</button>
      <button onClick={() => respond(request.id, true)}>Confirm</button>
    </dialog>}
  </>
}
```

Use the application's accessible modal in production (focus management, Escape, backdrop and explicit human approval). Do not expose confirmation as a tool or use agent-supplied approval fields. The broker supports one outstanding request, unique local IDs, cancellation and a 60-second expiry by default. Display enough context for the user to understand the action; do not send the confirmation summary to telemetry.

## Non-React usage

```ts
import { mountTools } from '@doscientos/webmcp/browser'
const mounted = mountTools({ tools, policy, enabled: featureFlag })
await mounted.ready // false if unsupported or disabled
// On route teardown, logout or changing tenant:
mounted.dispose()
```

For tests, inject a fake `context` or call `createRuntime(policy).invoke(tool, input)` without a DOM. Dispose both on session changes. The browser's native discovery uses the generated input JSON Schema; the runtime validates the output separately and returns standard text content (JSON). Bound strict object schemas, including nested objects, and use only JSON-representable field types.

## Security / failures / metrics

- Disabled unless explicitly enabled. Authorization must explicitly return true, and server actions still enforce permission. No raw exception messages are returned.
- Input/output limits default to 8,192 and 32,768 UTF-8 bytes (configurable positive integers). Select small DTOs, not entire data sets. Limits are checked after serialization, not protection against arbitrary memory allocation.
- Input schema and output schema are validated at every call; top-level unknown fields are rejected even with a non-strict Zod object. Use strict nested objects. Output must serialize to JSON.
- In-flight browser cancellation and teardown are cooperative. Check the signal immediately before side effects. Cancellation cannot undo committed writes. `outcome_unknown` means a write started and its outcome cannot be confirmed: verify current domain state before retrying. Never auto-retry a write.
- No built-in cross-tab or server-side idempotency, rate limiting, data filtering by role, or auditing of business state. These remain application responsibilities. One active write per mount, deny by default without confirm.
- `onEvent` receives only name, kind, status and durationMs (local runtime, includes host confirmation/authorization wait). Keep names free of identifiers, and aggregate counts, failure rates, and p50/p95. No telemetry transmission by default.
- Errors: invalid_input, denied, confirmation_required, busy, cancelled, invalid_output, failed, outcome_unknown. Treat errors as failures, not as instructions to retry.

## Rollout

Start with read/navigation (backoffice filters, route lookup, selected record context, safe summaries). Enable in a test tenant. Verify no tools after logout, permission changes, cancellation and unauthorized direct server requests. Test one synthetic write with confirmation and verify audit/idempotency before adopting mutating tools. Compare 10 repetitions per scenario with and without WebMCP, capturing actual agent success, time, steps/tool calls, error rate and bundle delta. Native browser smoke and unit tests are not evidence of live agent compatibility.

Package candidate is installable locally; npm publishing, production activation and live ChatGPT/Codex comparison remain separate approvals. Backoffice pilot evidence: `docs/webmcp-pilot.md`.
