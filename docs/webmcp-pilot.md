# Piloto WebMCP — 31/12/2026

## Decisión y límites (histórico: 0.1.0)

Next.js + React 19 existentes; `use-webmcp-tool` 0.5.0 (Google Chrome Labs), Zod 4 existente. No polyfill, ni nuevo servidor MCP, ni cambio en `@doscientos/ui`. `packages/webmcp` encapsula únicamente el contrato React/Zod, compilable como paquete independiente. No publicado; integración local mediante alias del consumidor. No se habilita sin `WEBMCP_PILOT=true` en un entorno aislado. No usar credenciales/datos reales para pruebas.

La integración en el layout autenticado solo monta las herramientas con la sesión habilitada. La función server-side `authorizeWebMcp` verifica la bandera, usuario activo, identidad, onboarding, MFA administrativo y rol actual en cada invocación. Adicionalmente, las páginas conservan sus propios controles y RLS. El agente no obtiene credenciales, records, PII ni acceso directo a la DB. No se exponen finanzas, equipo, ajustes, bóveda ni mutaciones. El resultado `navigation_requested` no implica que la página ya esté cargada.

| Herramienta     | Resultado                                           | Permiso                   |
| --------------- | --------------------------------------------------- | ------------------------- |
| list_sections   | Rutas y etiquetas permitidas (no datos de clientes) | Sesión activa             |
| open_section    | Navega a una de seis secciones aprobadas            | Permiso actual de sección |
| filter_leads    | Vista nueva, búsqueda, estado, atención y vista     | leads.read                |
| filter_projects | Vista nueva, búsqueda y estado                      | projects.read             |
| filter_tasks    | Lista nueva, búsqueda, estado, prioridad y bloqueos | tasks.read                |

Secciones posibles: Inicio, Agenda, Tareas, Leads, Propuestas, Proyectos. Entrega y contabilidad no reciben leads. Cada filtro sustituye la vista anterior (sin filtros invisibles ni página antigua). `q` acepta hasta 120 caracteres; valores enumerados, claves desconocidas denegadas. No se crean enlaces arbitrarios.

## Medición reproducible (histórico: 0.1.0, Node 26.15.1)

- `pnpm exec vitest run lib/webmcp components/webmcp`: 39/39 pruebas en 3 archivos antes (5,62 s) y después de extraer el wrapper (5,78 s). Google hook real, registro nativo simulado en happy-dom, router y función servidor simulados en integración; tests del servidor simulan estado de sesión. No es E2E de un agente ni verifica la base de datos real.
- `node --import tsx scripts/webmcp-benchmark.ts`: 3.000 iteraciones de calentamiento + 30.000 operaciones de validación y URL (3 escenarios ficticios), p50 0,00190–0,00203 ms, p95 0,00422–0,01657 ms, p99 0,0301–0,1062 ms, total 252–336 ms en dos ensayos. Excluye red, servidor, navegador y latencia de modelo. No se interpreta la variación como mejora por la extracción.
- `pnpm exec tsc -p packages/webmcp/tsconfig.build.json`: compila JS y declaración TS. `node_modules/.bin/esbuild packages/webmcp/src/index.ts --bundle --minify --format=esm --external:react --external:zod --outfile=/tmp/webmcp-adapter.min.js` + `gzip -n -c ... | wc -c`: 2.439 bytes minificados, 1.045 bytes gzip (wrapper + hook Google; React y Zod ya disponibles, excluidos). No mide el delta total del chunk Next.js ni transferencia del RSC.

### Pasos lógicos del flujo (estimación estructural, no cronómetro ni experimento con usuarios)

Desde Inicio, una interacción lógica cuenta abrir ruta, cambiar vista o aplicar cada filtro. Un desplegable puede requerir más de un clic físico. Un agente puede elegir otros caminos, por lo que la columna manual es una referencia conservadora de la UI, no una medición de tokens o latencia.

| Escenario                                        | Operaciones manuales mínimas | Llamadas WebMCP — verificadas en Chromium con boundaries simulados |
| ------------------------------------------------ | ---------------------------: | -----------------------------------------------------------------: |
| Abrir agenda                                     |                            1 |                                                                  1 |
| Leads nuevos y urgentes en lista                 |                            4 |                                                                  1 |
| Proyectos activos                                |                            2 |                                                                  1 |
| Tareas pendientes, urgentes, bloqueadas en lista |                            5 |                                                                  1 |
| Total                                            |                           12 |                                                                  4 |

Reducción estructural: 8/12 (66,7%). No equivale al ahorro de tiempo o coste real de un agente. La consulta de secciones es una quinta herramienta, se excluye del comparativo de navegación; si se necesita llamarla primero, serían 5 llamadas totales.

## Puertas de aceptación del piloto inicial (0.1.0)

- Contratos, seguridad negativa y ciclo de vida simulado: PASA (39/39).
- Compilación independiente del módulo: PASA.
- Regresiones seleccionadas de navegación, permisos y piloto: PASA (66/66, 7 archivos, 10,70 s en el último ensayo). Biome sobre 11 archivos del piloto: PASA. Formato de archivos modificados: PASA.
- Prueba nativa del navegador: PASA en HeadlessChrome 158.0.8127.0 (componente real con router y autorización sintéticos; no es una sesión real de Backoffice). `CHROMIUM_BIN=/ruta/chromium node scripts/webmcp-browser-smoke.mjs`: 5/5 herramientas descubiertas, 40/40 navegaciones (10 por escenario), 1 consulta de secciones, 1 llamada denegada sin navegación; 4 herramientas tras cambiar a delivery y 0 al desmontar. Dos ensayos completos: 80/80 navegaciones nativas; p50 13,5 y 9,7 ms, p95 423,6 y 60,5 ms respectivamente (incluye programación del navegador bajo carga variable, no red ni LLM).
- Prueba ChatGPT/Codex con sesión aislada: pendiente. Usar cuentas y fixtures aisladas, registrar número de herramientas descubiertas e invocadas, resultados visibles, pasos reales, p50/p95 end-to-end y fallos; repetir los cuatro escenarios 10 veces con y sin WebMCP y comprobar rol sin leads, expiración y logout. No afirmar que una invocación simulada es una ejecución real.
- Publicación del paquete, adopción en otros proyectos, activación en producción: pendientes de prueba con agente real y autorización.
- No hay migraciones, cambios de datos ni secretos.

- Typecheck y build global no certificados. La suite global se interrumpió: hubo fallos observados en NDA PDF y el envío de kickoff del portal, y una suite de DB omitida; no se ha validado que sean preexistentes. Una carga de la prueba WebMCP durante la extracción falló por edición concurrente; su rerun aislado pasó 39/39. No declarar quality/build global verde hasta repetir sobre la rama inmutable.

## 01/01/2027 — paquete instalable 0.2.0

El candidato de la sección anterior (0.1.0, Google hook) evoluciona a un adaptador directo de la API nativa, sin dependencia del hook de terceros: núcleo Zod independiente de React, registro/cleanup, adaptador React, broker de confirmación, autorización repetida, límite UTF-8 y telemetría local sin payloads. Las cinco herramientas reales siguen exclusivamente en lectura/navegación. Las escrituras de test usan datos ficticios y no llaman a servidor. El paquete continúa privado, opt-in y sin publicar.

| Métrica | Resultado |
| --- | ---: |
| Pruebas independientes del paquete | 32/32 |
| Paquete + integración y autorización del piloto | 71/71 |
| Chromium 158, navegaciones reales con router/auth sintéticos (último ensayo) | 40/40 |
| Chromium, escenarios ficticios de escritura (sin confirmación / rechazo / aprobación) | 3/3 |
| Escrituras ficticias efectivamente realizadas | 1 |
| Registro después de cambio de rol / desmontaje | 4 / 0 |
| p50 / p95 navegación nativa, último ensayo | 2,3 / 16,2 ms |
| Runtime de lectura local, p50 / p95 (10.000 operaciones) | 0,00342 / 0,00766 ms |
| Runtime de escritura local, p50 / p95 (10.000 operaciones, autorización y aprobación sintéticas) | 0,00298 / 0,00462 ms |
| Bundle minificado y gzip, exports raíz + React con chunks compartidos (esbuild, React/Zod externos) | 2.516 bytes |
| Dependencias runtime propias | 0 (Zod peer; React peer opcional) |
| Tarball instalable | 8.751 bytes |

Reproducir: `cd packages/webmcp && pnpm check && pnpm benchmark && pnpm pack`; desde raíz `pnpm exec vitest run packages/webmcp/src/core.test.ts components/webmcp/pilot-tools.test.tsx lib/webmcp` y `CHROMIUM_BIN=/ruta/chromium node scripts/webmcp-browser-smoke.mjs`. Medición de tamaño: esbuild bundle de `src/index.ts` y `src/react.ts`, splitting ESM, minify, external react/zod, suma de gzip de cada chunk. Los microbenchmarks no incluyen red, LLM ni interacción humana; no se atribuye mejora de rendimiento al cambio de adaptador sin ensayo controlado. Aún pendiente la comparación con agente real y validación de una sesión aislada con backend real. El tarball se puede consumir sin publicar; no desplegado.
