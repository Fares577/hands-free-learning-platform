import { spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getDisposableEnvironmentOptions, getInheritedLocalEnvironment, resolveDisposableSupabaseTestWorkdir, SUPABASE_CLI_VERSION } from './disposableSupabaseTestEnv.mjs'

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
let testWorkdir
try {
  const disposableOptions = getDisposableEnvironmentOptions(process.env)
  testWorkdir = await resolveDisposableSupabaseTestWorkdir(process.env.SUPABASE_TEST_WORKDIR, repositoryRoot, {
    environment: process.env,
    ...disposableOptions,
  })
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Invalid disposable Supabase test environment.')
  process.exit(1)
}

const cliExecutable = process.env.SUPABASE_CLI_EXECUTABLE?.trim()
const result = spawnSync(cliExecutable || process.env.ComSpec || 'cmd.exe', cliExecutable
  ? ['test', 'db']
  : ['/d', '/s', '/c', `npx.cmd --yes supabase@${SUPABASE_CLI_VERSION} test db`], {
  cwd: testWorkdir,
  stdio: 'inherit',
  windowsHide: true,
  env: { ...getInheritedLocalEnvironment(process.env), CI: 'true', SUPABASE_TELEMETRY_DISABLED: '1' },
})

if (result.error) {
  console.error('Could not start the PostgreSQL test suite. Ensure the Supabase CLI is available.')
  process.exit(1)
}
process.exit(result.status ?? 1)
