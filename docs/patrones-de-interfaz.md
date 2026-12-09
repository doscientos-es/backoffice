# Patrones de interfaz del Backoffice

- **Jerarquía:** un título compacto y una acción principal. La referencia de un registro
  va en los datos secundarios, no como rótulo decorativo sobre el título.
- **Color y forma:** conserva marca, tipografía y tokens del tema. Usa bordes compactos en
  listas, superficies neutras y los estados de `StatusBadge`; nunca solo color para comunicar
  un estado. Reutiliza el UI de Doscientos, no importes otro sistema de diseño para imitar una referencia.
- **Listas:** usa `ListPage`. La primera columna identifica el registro con un enlace de
  teclado; mantiene separados los enlaces y acciones relacionados. Los importes se alinean
  a la derecha con cifras tabulares. Pasa el orden efectivo del servidor en `sortState`.
  La búsqueda, filtros, orden y página se reflejan en la URL. En móvil prioriza identificador,
  importe, estado y acciones; no escondas acciones detrás de un gesto de ratón.
- **Estados:** distingue una lista sin registros, una búsqueda sin coincidencias y un
  error con reintento. Usa `ListPageSkeleton` para mantener el título visible durante la carga.
  No muestres exportación sin filas. Si un total abarca solo la página, indícalo expresamente.
- **Detalle y edición:** usa página propia para procesos largos (por ejemplo, editar una propuesta),
  panel lateral para consulta sin abandonar la lista, y diálogo para decisiones breves o
  destructivas. Mantén visibles las acciones al editar y conserva el formulario al fallar.
- **Divulgación progresiva:** la lista de facturas prioriza el cobro. El estado técnico de
  Verifactu se abre por defecto si hay bloqueo, reintento, cola no disponible o alerta de certificado.

Referencias de patrones: [Geist](https://vercel.com/geist) y
[Stripe Apps](https://docs.stripe.com/stripe-apps/patterns/full-page-apps).
