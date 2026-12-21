import { cp, mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assertDisposableEnvironmentAvailable, assertNoRemoteSupabaseUrls, DISPOSABLE_MARKER, DISPOSABLE_MARKER_CONTENT, getDisposableEnvironmentOptions, resolveDisposableSupabaseTestWorkdir } from './disposableSupabaseTestEnv.mjs'

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const disposableOptions = getDisposableEnvironmentOptions(process.env)
let config = await readFile(join(repositoryRoot, 'supabase', 'config.toml'), 'utf8')
assertNoRemoteSupabaseUrls(config, process.env, disposableOptions.ports)
assertDisposableEnvironmentAvailable(disposableOptions)

const testWorkdir = await mkdtemp(join(tmpdir(), 'hands-free-learning-disposable-supabase-'))
const testSupabaseDir = join(testWorkdir, 'supabase')
const migrationsDir = join(testSupabaseDir, 'migrations')
const testsDir = join(testSupabaseDir, 'tests')
await mkdir(migrationsDir, { recursive: true })
await mkdir(testsDir, { recursive: true })

config = config.replace(/^project_id\s*=\s*.*$/m, `project_id = "${disposableOptions.projectId}"`)
config = config.replace(/^port\s*=\s*54322$/m, `port = ${disposableOptions.ports.db}`)
config = config.replace(/^shadow_port\s*=\s*54320$/m, `shadow_port = ${disposableOptions.ports.shadow}`)
config = config.replace(/^\[api\]$/m, `[api]\nport = ${disposableOptions.ports.api}`)
config += `\n[studio]\nport = ${disposableOptions.ports.studio}\n\n[local_smtp]\nport = ${disposableOptions.ports.inbucket}\nsmtp_port = ${disposableOptions.ports.smtp}\n\n[analytics]\nport = ${disposableOptions.ports.analytics}\n`

await writeFile(join(testSupabaseDir, 'config.toml'), config, 'utf8')
await cp(join(repositoryRoot, 'supabase', 'migrations'), migrationsDir, { recursive: true })
await cp(join(repositoryRoot, 'supabase', 'tests'), testsDir, { recursive: true })
await cp(join(repositoryRoot, 'supabase', 'seed.sql'), join(testSupabaseDir, 'seed.sql'))
await writeFile(join(testWorkdir, DISPOSABLE_MARKER), DISPOSABLE_MARKER_CONTENT, 'utf8')
await resolveDisposableSupabaseTestWorkdir(testWorkdir, repositoryRoot, {
  environment: process.env,
  ...disposableOptions,
})

console.log(`Prepared and verified an isolated Supabase workdir: ${testWorkdir}`)
console.log(`Set the workdir in PowerShell with: $env:SUPABASE_TEST_WORKDIR = "${testWorkdir}"`)
console.log(`Verified project ID: ${disposableOptions.projectId}`)
console.log(`Verified service ports: ${Object.entries(disposableOptions.ports).map(([name, port]) => `${name}=${port}`).join(', ')}`)
console.log('Supabase services, migrations, and database tests were not started or executed.')
