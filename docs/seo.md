# SEO de Doscientos

Marketing > SEO y el MCP `get_seo_report` comparten el servicio de lectura
`lib/seo/report.ts`, sin nuevas tablas, cron, modelos de IA ni dependencias.
Solo propietarios/administradores con los permisos existentes pueden acceder.
Las respuestas externas agregadas se cachean una hora; la inspección de índice,
24 horas. La cohorte del CRM se lee con la sesión/RLS, nunca se cachea entre usuarios.

## Activación (producción)

1. En el proyecto Google Cloud correspondiente a `GOOGLE_SA_CLIENT_EMAIL` existente,
   habilitar Search Console API y Google Analytics Data API.
2. En Search Console > Ajustes > Usuarios y permisos, añadir ese email de service
   account a la propiedad de Doscientos como usuario restringido inicialmente.
   No es necesario entregar la clave a nadie ni cambiar la delegación de Workspace.
   Si la inspección no está permitida, comprobar su acceso antes de ampliar permisos.
3. En GA4 > Administrar > Gestión de acceso a la propiedad, añadir ese email como
   Lector a la propiedad exclusiva de la landing de Doscientos.
4. En Vercel > Backoffice > Settings > Environment Variables (Production):
   - `GOOGLE_SEARCH_CONSOLE_SITE_URL`: identificador exacto, p. ej.
     `sc-domain:doscientos.es` si es de dominio o `https://doscientos.es/` si es prefijo.
   - `GOOGLE_ANALYTICS_PROPERTY_ID`: ID numérico de propiedad, no G-XXXXXXXX.
   - Reutilizar `GOOGLE_SA_CLIENT_EMAIL` y `GOOGLE_SA_PRIVATE_KEY_BASE64`.
5. Redeploy de Backoffice después de configurar; abrir /marketing/seo y comprobar
   las tres fuentes. Las consultas en desarrollo/prueba deben usar credenciales y
   propiedades de prueba, no las de producción.
6. Tras publicar la versión del servidor MCP, refrescar la lista de herramientas
   y ejecutar `get_seo_report({days: 28, audit: true})` con OAuth de admin y MFA.

No se necesita API key adicional. La cuenta de servicio accede directamente a las
propiedades y solo solicita scopes `webmasters.readonly` y `analytics.readonly`.
Sin credenciales o acceso, la fuente se señala como no configurada/no disponible;
no se generan métricas ni recomendaciones ficticias.

## Operativa semanal

- Comparar periodos finalizados equivalentes de 28 días; usar 90 días cuando haya
  poca muestra. Priorizar búsquedas no de marca y páginas que ya han captado leads.
- Usar las recomendaciones como hipótesis; confirmar intención comercial y
  estacionalidad. Crear tareas/PR únicamente tras revisión humana.
- La auditoría opcional muestrea portada, /349 y hasta tres páginas principales.
  No sustituye a los checks de build de la landing ni a un rastreador completo.
- No sumar clics, sesiones y leads como si compartiesen denominador. La atribución
  de CRM es de una cohorte de leads, no una unión por keyword. Facturación neta EUR
  acumulada de clientes de la cohorte no es beneficio, caja ni ingresos del periodo.
- Las fechas de Search Console son de California, GA4 de su propiedad y CRM UTC.
  Las consultas visibles no cubren las búsquedas anonimizadas y la API puede truncar
  resultados. Las recomendaciones no prometen rankings.

## Análisis de oportunidades

El reporte distingue intención comercial, informativa, marca propia, marca de
cliente detectada en casos de éxito y consultas sin clasificar. Las prioridades
favorecen páginas comerciales con impresiones y poca captación de clics, y
consolidan acciones de crecimiento por URL. Los cambios de clics y posición
se comparan solo cuando existen filas en ambos periodos; los huecos no son cero.
El explorador incluye las páginas y consultas principales por clics e impresiones,
con hasta cinco consultas visibles por página. La clasificación y prioridad son
heurísticas, no una previsión de tráfico ni una atribución de ventas.

## Centro de decisión y nuevas fuentes

El informe cruza los datos de SEO con el flujo de eventos de conversión que la
landing ya registra (CTA, WhatsApp, formularios, reservas). Solo después de la
autorización administrativa existente se lee una proyección acotada de eventos;
no salen identificadores, IP ni payloads. Hasta 5000 eventos recientes del periodo,
marcados como muestra parcial si se supera el límite. La atribución por evento
es una señal, no un recorrido inequívoco ni una tasa de conversión de usuarios.

Cloudflare es opcional: crear un token limitado a la zona doscientos.es con
Zone > Analytics > Read. Introducir CLOUDFLARE_SEO_ZONE_ID y
CLOUDFLARE_SEO_ANALYTICS_TOKEN en Vercel Production (no en el chat) y redeploy.
El dataset HTTP adaptativo estima peticiones, 404 y 5xx de ambos hostnames de
la landing, durante siete días UTC hasta el cierre SEO. No son sesiones ni
tráfico orgánico; incluye bots y recursos. Si no está autorizado o falla, se
muestra como no disponible sin afectar a otras fuentes. No exige un plan de pago.

Las ideas de contenido usan consultas visibles en Search Console: sugieren
mejorar la página actual, investigar una guía o validar una nueva landing.
Son hipótesis, no volúmenes del mercado. Contrastar la intención y la tendencia
en España (enlaces Google/Trends) y comprobar el catálogo existente antes de
crear una URL. No publica automáticamente.

UptimeRobot: se reutiliza la clave existente de producción para comprobar el
estado actual del monitor de la landing, con caché de cinco minutos. No se
interpreta como disponibilidad histórica ni se incluyen otros monitores.
