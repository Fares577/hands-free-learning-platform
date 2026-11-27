import { spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveDisposableSupabaseTestWorkdir } from './disposableSupabaseTestEnv.mjs'

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
let testWorkdir
try {
  testWorkdir = await resolveDisposableSupabaseTestWorkdir(process.env.SUPABASE_TEST_WORKDIR, repositoryRoot)
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Invalid disposable Supabase test environment.')
  process.exit(1)
}

const result = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npx.cmd --yes supabase test db'], {
  cwd: testWorkdir,
  stdio: 'inherit',
  windowsHide: true,
  env: { ...process.env, CI: 'true', SUPABASE_YES: '1' },
})

if (result.error) {
  console.error('Could not start the PostgreSQL test suite. Ensure the Supabase CLI is available.')
  process.exit(1)
}
process.exit(result.status ?? 1)
