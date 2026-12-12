# Jira → Backoffice: Sardà, fase 1

La integración solo lee Jira y modifica el estado de tareas ya vinculadas del proyecto
`8308264a-bd8f-43e7-8682-66ee492fdac7`. La creación inicial se hace por el flujo de tareas
del Backoffice, no por el webhook. No sincroniza títulos, notas, comentarios, adjuntos,
fechas ni visibilidad del portal.

## Vinculación

En la descripción interna de cada tarea, en su propia línea:

```text
Jira: DEV-181 — https://doscientos.atlassian.net/browse/DEV-181
```

Se acepta el guion (-) o la raya Unicode U+2014 como separador. Sustituye la clave en ambos lugares. Solo se aceptan DEV-181 a DEV-193, hijos de DEV-180.
Si falta el enlace o está repetido o una tarea enlaza varias incidencias, se omite y queda
un aviso en los logs internos. Corrige el enlace antes de repetir la entrega. No incluyas
la referencia privada en el resumen destinado al cliente.

## Configuración

1. Aplica la migración `20261212110404_sarda_jira_task_status.sql` al Supabase del
   Backoffice y despliega la versión que incorpora el endpoint. Sin los valores del
   siguiente paso la ruta no está habilitada.
2. En la configuración **solo de servidor** de este despliegue existente, añade:
   - **JIRA_SARDA_WEBHOOK_SECRET**: secreto aleatorio exclusivo, por ejemplo 32 bytes en
     hex. Compártelo con Jira únicamente al registrar el webhook.
   - **JIRA_SARDA_API_EMAIL**: cuenta de Atlassian con acceso de lectura al proyecto DEV.
   - **JIRA_SARDA_API_TOKEN**: token **con ámbitos** de esa cuenta, con el ámbito
     **read:jira-work**, sin ámbitos de escritura. Aplica los permisos Jira mínimos de
     lectura y programa la rotación antes del vencimiento. No compartas estas credenciales
     con previews ni las guardes en el repositorio.
3. En **Administración de Jira → Sistema → WebHooks**, crea un webhook de administración
   firmado, no uno OAuth de corta duración:
   - URL: **https://app.doscientos.es/api/webhooks/jira-sarda**.
   - Secreto: mismo valor que **JIRA_SARDA_WEBHOOK_SECRET**.
   - Evento: solo **Issue updated / Incidencia actualizada**. Incluye el cuerpo.
   - Filtro JQL:

```jql
key in (DEV-181, DEV-182, DEV-183, DEV-184, DEV-185, DEV-186, DEV-187, DEV-188, DEV-189, DEV-190, DEV-191, DEV-192, DEV-193)
```

Si el hosting restringe orígenes, permite el tráfico saliente de Atlassian según su
documentación. No desactives la firma para solucionar fallos de entrega.

## Estados y comprobación

| Estado Jira (ID)                     | Estado Backoffice |
| ------------------------------------ | ----------------- |
| Por hacer (10000)                    | Pendiente         |
| En curso (10001)                     | En curso          |
| En revisión (10002), Pruebas (10003) | En revisión       |
| Hecho (10004)                        | Hecho             |

Un nuevo estado Jira no mapeado queda sin aplicar y genera un aviso interno. El webhook
verifica la firma sobre los bytes recibidos, exige que el evento cambie el campo de estado
y consulta la versión vigente en la API de Jira. El cuerpo firmado puede incluir más datos, pero no se registra, no se guarda ni se devuelve. El sitio, la épica y el rango permitido
están fijados en servidor. La escritura se hace en una sola transacción que conserva el
último timestamp de Jira por vínculo. Una entrega repetida, antigua o que no cambia el
estado mostrado no crea otra tarea ni otro evento de auditoría.

Comprueba los 13 vínculos y reconcilia una vez su estado con Jira al habilitar. Revisa de nuevo justo después: registrar el webhook no recupera las transiciones anteriores. La reconciliación inicial puede hacerse desde Jira y Backoffice; no habilites una sincronización inversa. Las pruebas locales usan solicitudes firmadas sintéticas y una base efímera; no apuntan al Jira ni al Supabase reales.
Después, verifica la primera transición **real** que ya esté prevista: entrega HTTP 204
en Jira, estado correcto y un único evento interno de auditoría. Un HTTP 204 por sí solo
no prueba que se haya actualizado una tarea. No muevas una incidencia real solo para
probar la integración. Los fallos temporales devuelven 503 para que Jira reintente; si
se agotan los reintentos, consulta los logs y corrige o reenvía desde Jira. Para pausar,
deshabilita el webhook o retira el secreto del servidor; esto no modifica las tareas.

Referencias: [Webhooks de administración de Jira](https://developer.atlassian.com/cloud/jira/platform/webhooks/#secure-admin-webhooks)
y [tokens con ámbitos](https://support.atlassian.com/atlassian-account/docs/manage-api-tokens-for-your-atlassian-account/).
