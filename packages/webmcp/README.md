# @doscientos/webmcp (candidato experimental, no publicado)

Adaptador React/TypeScript de `use-webmcp-tool` 0.5.0 de Google Chrome Labs. Conserva el ciclo de vida nativo, valida los argumentos con Zod 4, declara JSON Schema y normaliza los errores públicos. No instala polyfills, no añade transportes ni modifica `document.modelContext`.

Backoffice prueba esta fuente con un alias de TypeScript/Vitest. Para generar el artefacto independiente desde el repositorio: `pnpm exec tsc -p packages/webmcp/tsconfig.build.json`. El manifiesto declara dependencias y exports de JS/TS generados; `private: true` impide publicarlo accidentalmente. El primer consumo externo y la publicación quedan pendientes de validar el flujo con ChatGPT/Codex y una sesión aislada (la prueba nativa con boundaries sintéticos sí pasa).

```tsx
useWebMCPTool({
  name: 'filter_projects',
  description: 'Open projects filtered by status',
  schema: z.strictObject({ status: z.enum(['active', 'done']) }),
  enabled: featureEnabled && canReadProjects,
  readOnly: false, // changes visible navigation, not business data
  execute: async ({ status }, signal) => {
    await authorizeCurrentSessionOnServer()
    if (signal?.aborted) throw new Error('Cancelled')
    // use the app router, only with validated same-origin targets
    router.push(`/projects?status=${status}`)
    return { status: 'navigation_requested' }
  },
})
```

The host application defines permissions, RLS, read and write policies, DTOs, confirmations, audit and session revocation. Tool `enabled` and `readOnly` are not security controls. The wrapper does not implement confirmations, audit or idempotency; app-specific writes require these safeguards before adoption. Keep the tool scoped to a route or authenticated shell; do not capture tokens/PII or return unfiltered records. Validate the server action directly for every invocation. Use bounded, strict Zod schemas representable as JSON Schema. Do not expose raw error details.

Fallback is a no-op on unsupported browsers. The hook handles registration/unregistration; cancellation is cooperative and the handler must check the signal before effects. Never claim navigation completed until verified by the page. See `docs/webmcp-pilot.md` in Backoffice for evidence and outstanding acceptance checks.
