/**
 * Fetch an ordered projection using the caller's RLS client. PostgREST may cap a
 * response below the requested range. Advance by rows actually returned and
 * never expose a partial result as a total.
 */
type Page<T> = {
  data: T[] | null
  count: number | null
  error: { message: string } | null
}

export async function readList<T>(
  range: (from: number, to: number) => PromiseLike<Page<T>>,
): Promise<{ data: T[]; error: null } | { data: null; error: { message: string } }> {
  const rows: T[] = []
  let expected: number | null = null
  do {
    const { data, error, count } = await range(rows.length, rows.length + 999)
    if (error) return { data: null, error }
    expected ??= count
    if (
      !data ||
      expected == null ||
      expected !== count ||
      rows.length + data.length > expected ||
      (!data.length && rows.length < expected)
    ) {
      return {
        data: null,
        error: { message: 'El listado ha cambiado. Vuelve a cargar los datos.' },
      }
    }
    rows.push(...data)
  } while (rows.length < expected)
  return { data: rows, error: null }
}

/** Reuse the page when it already contains every match. */
export async function matchingRows<T>(
  page: Page<T>,
  range: (from: number, to: number) => PromiseLike<Page<T>>,
): Promise<T[] | null> {
  if (page.error || !page.data) return null
  if (page.count === page.data.length) return page.data
  const result = await readList(range)
  return result.data?.length === page.count ? result.data : null
}
