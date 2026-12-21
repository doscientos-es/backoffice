# Doscientos Backoffice

Aplicación de gestión comercial y operativa de Doscientos, con áreas de proyectos, presupuestos, facturación y tareas.

## Tecnología

El proyecto utiliza Next.js, React y Supabase.

## Desarrollo

Requiere Node.js 22 y pnpm.

- Instalar dependencias: pnpm install
- Iniciar el entorno local: pnpm dev
- Ejecutar pruebas: pnpm test

## Publicación y migraciones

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
