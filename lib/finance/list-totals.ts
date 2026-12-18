const currencies = new Map<string, Intl.NumberFormat>()

export function formatAmount(amount: number | null, code = 'EUR') {
  if (amount == null || !Number.isFinite(amount)) return '—'
  const currency = code.trim().toUpperCase()
  if (!/^[A-Z]{3}$/.test(currency)) return '—'
  let formatter = currencies.get(currency)
  if (!formatter) {
    formatter = new Intl.NumberFormat('es-ES', { style: 'currency', currency })
    currencies.set(currency, formatter)
  }
  return formatter.format(amount)
}

/** Monetary columns in the backoffice are persisted at two decimal places. */
export function sumMoney<T>(rows: readonly T[] | null, value: (row: T) => unknown) {
  if (!rows) return null
  let cents = 0
  let present = false
  for (const row of rows) {
    const amount = value(row)
    if (amount == null || amount === '') continue
    const n = Number(amount)
    if (!Number.isFinite(n)) return null
    cents += Math.round(n * 100)
    present = true
  }
  return present ? cents / 100 : null
}

export function groupAmounts<T>(
  rows: readonly T[],
  group: (row: T) => string,
  amount: (row: T) => unknown,
) {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const key = group(row)
    const values = groups.get(key) ?? []
    values.push(row)
    groups.set(key, values)
  }
  return Array.from(groups, ([key, values]) => ({ key, total: sumMoney(values, amount) })).sort(
    (a, b) => a.key.localeCompare(b.key, 'es'),
  )
}
