# Doscientos Backoffice

Aplicación de gestión comercial y operativa de Doscientos, con áreas de proyectos, presupuestos, facturación y tareas.

## Tecnología

El proyecto utiliza Next.js, React y Supabase.

## Desarrollo

Requiere Node.js 26 y pnpm.

- Instalar dependencias: pnpm install
- Iniciar el entorno local: pnpm dev
- Ejecutar pruebas: pnpm test

## Publicación y migraciones

Cada push a `main` ejecuta `.github/workflows/version.yml`, que publica la versión y el changelog. Vercel omite la compilación del commit anterior y compila una sola vez el commit `chore(release): vX.Y.Z [skip ci]`. Las previews siguen compilándose normalmente. Un registro `CANCELED` del merge, seguido de una publicación de versión, es el comportamiento esperado.

Si falla el workflow de versión, producción conserva la publicación anterior: corrige o vuelve a ejecutar ese workflow. Para una recuperación manual, usa **Redeploy** en Vercel y desmarca **Use project's Ignore Build Step**. No omitas el paso de migraciones. Los despliegues sin metadatos Git y las ramas distintas de `main` mantienen el comportamiento habitual de Vercel.

En Vercel, configura `SUPABASE_MIGRATION_DB_URL` como secreto del entorno **Production**. Usa la conexión PostgreSQL directa o el **Session pooler** del proyecto `hnzyllbksqvamqfubhri` en el puerto 5432. Las previews solo compilan la app.

Vercel compila la app y aplica las migraciones versionadas antes de publicar en producción. Si falta la credencial, el destino es incorrecto o una migración falla, se conserva la publicación anterior. Los cambios de esquema deben ser compatibles con la versión que sigue activa durante la publicación.

El historial aplicado hasta el 21 de diciembre de 2026 está registrado en `supabase/production-migration-history.json`. En producción, el script comprueba que esas versiones ya estén en la base de datos. Conservamos los SQL históricos en el repositorio y ejecutamos únicamente las migraciones pendientes de ese punto de partida y las posteriores. Añade cada cambio de esquema en un archivo nuevo con un identificador de versión único.

Con la credencial de producción disponible en el entorno, `node scripts/deploy-migrations.mjs --dry-run` valida el historial y lista las migraciones pendientes sin aplicarlas.

## Próximas acciones (Inicio y MCP)

El servicio de lectura `lib/dashboard/next-actions.ts` prepara el briefing
personal de Inicio y del MCP (`POST /api/integrations/mcp-next-actions`).
Utiliza la sesión autenticada y RLS: no requiere claves administrativas, tablas
nuevas, migraciones o proveedor de IA. La ruta verifica identidad, miembro activo
y permiso de catálogo completo antes de permitir consultas de otros miembros o
datos de empresa. Las fuentes inaccesibles o truncadas se identifican explícitamente.
Los borradores de facturas y las delegaciones son candidatos para revisión, no acciones automáticas.

El briefing cruza tareas compartidas, eventos, historial de contactos, plazos aceptados
e intervalos de suscripción. Con Google Workspace ya configurado consulta en lectura
el calendario principal propio y metadatos de Gmail de hasta 40 contactos propios
no ambiguos (últimos 14 días), sin descargar cuerpos/adjuntos, crear correos, tareas o
eventos, ni acceder a buzones o calendarios ajenos. El sujeto de Google debe coincidir
exactamente con el correo confirmado de Auth y el miembro; jamás usa el fallback
administrativo. Los fallos y límites de las fuentes se devuelven explícitamente.
La ventana 09:00–18:00 Madrid es orientativa; solo propone huecos si las fuentes de
agenda son completas y los eventos tienen duración. Los plazos comerciales y
mantenimientos se revisan contra todas sus facturas vinculadas antes de recomendar
un nuevo borrador. El MCP conserva el mismo contrato de entrada y no necesita
nuevos scopes, herramientas, migraciones o configuración.

## Salud del negocio

En Finanzas → Salud y previsiones se muestran las bases netas de facturas
emitidas (incluidas las rectificativas con su signo), los gastos registrados
y un resultado operativo provisional. El resultado excluye las categorías
hardware, impuestos y otros hasta disponer de clasificación contable; no
es EBITDA contable ni duplica el coste de las horas imputadas con las nóminas.
La tesorería utiliza pagos confirmados y el importe residual de las facturas
marcadas como pagadas con fecha; no sustituye la conciliación bancaria.
Los socios que adelantan gastos no se consideran pagos de la cuenta bancaria.

MRR y ARR normalizan los contratos activos, mientras que la previsión de
facturación sigue el calendario real (mensual, trimestral, anual/prorrateado),
incluye borradores ya existentes y evita duplicar periodos. No garantiza
fechas de cobro. El objetivo trimestral orientativo aplica un 15% al trimestre
anterior si existen datos de sus tres meses; no modifica metas manuales.
Los importes no EUR y las fuentes incompletas se identifican explícitamente.
El MCP consulta el mismo cálculo mediante GET
`/api/integrations/mcp/financial-health` (propietario/administrador AAL2, RLS,
sin caché pública). No requiere migraciones ni nuevos paquetes.

### Nóminas privadas

Cada miembro puede consultar su sueldo y PDFs y consultar o editar su propio IBAN desde Ajustes > Perfil > Mis nóminas. Administradores con sesión AAL2 gestionan los datos desde Ajustes > Equipo > Nóminas. Los importes son mensuales (equivalentes anuales de 12 mensualidades); cambios efectivos por mes mantienen el historial. No se crean IBAN, nóminas ni transferencias automáticamente. Los PDF se guardan en un bucket privado con RLS; la publicación crea una notificación en el mismo commit de base de datos. El coste empresarial real permite registrar un gasto pendiente sin IVA o vincular uno existente, sin duplicarlo. Si se desconoce, el bruto sirve como límite mínimo de previsión y el documento queda pendiente de contabilizar. La salud financiera y MCP reciben solo totales agregados, sin información bancaria ni documentos personales.

## SEO y adquisición orgánica

Consulta [Marketing > SEO y configuración de Google](docs/seo.md). Comparte el informe de Search Console, GA4 y CRM con `get_seo_report` del MCP sin nuevas dependencias ni migraciones.

## Facturación interna (emisión externa)

Desde el 31/12/2026, Backoffice conserva los documentos nuevos como borradores
internos sin emisión fiscal, numeración ni envío a AEAT. El asesor debe emitir
las facturas legalmente fuera de Backoffice y dentro de los plazos aplicables.
No se modifica el histórico fiscal, sus CSV, QR ni registros de la AEAT.
Los cobros pueden registrarse separadamente; no cambian el estado fiscal de un
borrador. El webhook de Menos Líos conserva el registro idempotente del cobro
y el borrador, sin entregar una factura fiscal al cliente; devuelve
`invoice_review` para revisión por el equipo. El menú Libro registro permite descargar un CSV separado de borradores para gestoría. Las exportaciones del libro
registro siguen reservadas a documentos emitidos. Reactivar la emisión requiere
una migración revisada y un despliegue coordinado, no un botón o variable local.
