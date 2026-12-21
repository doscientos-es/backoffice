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
