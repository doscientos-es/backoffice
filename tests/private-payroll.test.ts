// @vitest-environment node
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { it } from 'vitest'

const execute = promisify(execFile)
it('isolates private payroll rows and files, accounts expenses exactly once and persists the alert', async () => {
  const script = fileURLToPath(new URL('../supabase/tests/private-payroll.mjs', import.meta.url))
  await execute(process.execPath, [script])
}, 20_000)
