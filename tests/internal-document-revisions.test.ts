// @vitest-environment node
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { it } from 'vitest'

const execFileAsync = promisify(execFile)

it('keeps stable and legacy internal document paths compatible in PostgreSQL', async () => {
  const script = fileURLToPath(
    new URL('../supabase/tests/internal-document-revisions.mjs', import.meta.url),
  )
  await execFileAsync(process.execPath, [script])
}, 20_000)
