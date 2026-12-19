const decimal = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 })
const units = ['B', 'KB', 'MB', 'GB', 'TB']

export function documentSize(value: unknown) {
  const size = Number(value)
  if (value == null || !Number.isFinite(size) || size < 0) return '—'
  const unit = size < 1024 ? 0 : Math.min(Math.floor(Math.log2(size) / 10), units.length - 1)
  return `${decimal.format(size / 1024 ** unit)} ${units[unit]}`
}

export type SizeRow = { size_bytes: unknown }

export function sizeTotals(rows: SizeRow[] | null, filtered: boolean) {
  const values = rows?.flatMap(({ size_bytes: size }) =>
    size != null && Number.isFinite(Number(size)) && Number(size) >= 0 ? [Number(size)] : [],
  )
  const label =
    values?.length !== rows?.length ? 'Tamaño conocido' : filtered ? 'Total filtrado' : 'Total'
  return [
    {
      label,
      values: {
        tamano: values?.length ? documentSize(values.reduce((sum, size) => sum + size, 0)) : '—',
      },
    },
  ]
}
