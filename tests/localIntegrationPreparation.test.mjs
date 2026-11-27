import assert from 'node:assert/strict'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { after, test } from 'node:test'
import { DISPOSABLE_MARKER, DISPOSABLE_MARKER_CONTENT, DISPOSABLE_PORTS, DISPOSABLE_PROJECT_ID, resolveDisposableSupabaseTestWorkdir } from '../scripts/disposableSupabaseTestEnv.mjs'

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const testRoot = await mkdtemp(join(tmpdir(), 'hands-free-integration-preflight-test-'))
const validConfig = `project_id = "${DISPOSABLE_PROJECT_ID}"\n[api]\nport = ${DISPOSABLE_PORTS.api}\n[db]\nport = ${DISPOSABLE_PORTS.db}\nshadow_port = ${DISPOSABLE_PORTS.shadow}\n[studio]\nport = ${DISPOSABLE_PORTS.studio}\n[inbucket]\nport = ${DISPOSABLE_PORTS.inbucket}\n[analytics]\nport = ${DISPOSABLE_PORTS.analytics}\n`
const validWorkdir = join(testRoot, 'disposable-supabase')
const migrationsDirectory = join(validWorkdir, 'supabase', 'migrations')
const sqlTestsDirectory = join(validWorkdir, 'supabase', 'tests')
await mkdir(migrationsDirectory, { recursive: true })
await mkdir(sqlTestsDirectory, { recursive: true })
await cp(join(repositoryRoot, 'supabase', 'migrations'), migrationsDirectory, { recursive: true })
await cp(join(repositoryRoot, 'supabase', 'tests'), sqlTestsDirectory, { recursive: true })
await writeFile(join(validWorkdir, 'supabase', 'config.toml'), validConfig, 'utf8')
await writeFile(join(validWorkdir, DISPOSABLE_MARKER), DISPOSABLE_MARKER_CONTENT, 'utf8')
after(() => rm(testRoot, { recursive: true, force: true }))

test('disposable integration preflight accepts only the marked test project with current migrations', async () => {
  assert.equal(await resolveDisposableSupabaseTestWorkdir(validWorkdir, repositoryRoot), validWorkdir)
  await assert.rejects(resolveDisposableSupabaseTestWorkdir(repositoryRoot, repositoryRoot), /repository Supabase project/)
  await assert.rejects(resolveDisposableSupabaseTestWorkdir(undefined, repositoryRoot), /Set SUPABASE_TEST_WORKDIR/)
})

test('disposable integration preflight rejects incomplete or stale test workdirs', async () => {
  const missingMarker = join(testRoot, 'missing-marker')
  await mkdir(join(missingMarker, 'supabase', 'migrations'), { recursive: true })
  await writeFile(join(missingMarker, 'supabase', 'config.toml'), validConfig, 'utf8')
  await assert.rejects(resolveDisposableSupabaseTestWorkdir(missingMarker, repositoryRoot), /missing its disposable Supabase config or safety marker/)

  const wrongMigrations = join(testRoot, 'stale-migrations')
  await mkdir(join(wrongMigrations, 'supabase', 'migrations'), { recursive: true })
  await writeFile(join(wrongMigrations, 'supabase', 'config.toml'), validConfig, 'utf8')
  await writeFile(join(wrongMigrations, DISPOSABLE_MARKER), DISPOSABLE_MARKER_CONTENT, 'utf8')
  await writeFile(join(wrongMigrations, 'supabase', 'migrations', 'old.sql'), '-- old', 'utf8')
  await assert.rejects(resolveDisposableSupabaseTestWorkdir(wrongMigrations, repositoryRoot), /copy of every current repository migration/)

  const missingSqlTests = join(testRoot, 'missing-sql-tests')
  await mkdir(join(missingSqlTests, 'supabase', 'migrations'), { recursive: true })
  await cp(join(repositoryRoot, 'supabase', 'migrations'), join(missingSqlTests, 'supabase', 'migrations'), { recursive: true })
  await writeFile(join(missingSqlTests, 'supabase', 'config.toml'), validConfig, 'utf8')
  await writeFile(join(missingSqlTests, DISPOSABLE_MARKER), DISPOSABLE_MARKER_CONTENT, 'utf8')
  await assert.rejects(resolveDisposableSupabaseTestWorkdir(missingSqlTests, repositoryRoot), /copy of every current PostgreSQL test/)

  const unsafePorts = join(testRoot, 'unsafe-ports')
  await mkdir(join(unsafePorts, 'supabase', 'migrations'), { recursive: true })
  await mkdir(join(unsafePorts, 'supabase', 'tests'), { recursive: true })
  await cp(join(repositoryRoot, 'supabase', 'migrations'), join(unsafePorts, 'supabase', 'migrations'), { recursive: true })
  await cp(join(repositoryRoot, 'supabase', 'tests'), join(unsafePorts, 'supabase', 'tests'), { recursive: true })
  await writeFile(join(unsafePorts, 'supabase', 'config.toml'), validConfig.replace(`port = ${DISPOSABLE_PORTS.api}`, 'port = 54321'), 'utf8')
  await writeFile(join(unsafePorts, DISPOSABLE_MARKER), DISPOSABLE_MARKER_CONTENT, 'utf8')
  await assert.rejects(resolveDisposableSupabaseTestWorkdir(unsafePorts, repositoryRoot), /isolated test ports/)
})

test('Auth, Storage, and PostgreSQL integration runners reject missing disposable workdir before CLI startup', async () => {
  for (const [script, args] of [['run-local-integration.mjs', ['auth']], ['run-local-db-tests.mjs', []]]) {
    const result = spawnSync(process.execPath, [join(repositoryRoot, 'scripts', script), ...args], {
      encoding: 'utf8',
      env: { ...process.env, SUPABASE_TEST_WORKDIR: '' },
    })
    assert.equal(result.status, 1)
    assert.match(`${result.stdout}\n${result.stderr}`, /Set SUPABASE_TEST_WORKDIR/)
    assert.doesNotMatch(`${result.stdout}\n${result.stderr}`, /Supabase local development setup is running|API_URL=/)
  }
  const dbRunner = await readFile(join(repositoryRoot, 'scripts', 'run-local-db-tests.mjs'), 'utf8')
  assert.match(dbRunner, /resolveDisposableSupabaseTestWorkdir\(process\.env\.SUPABASE_TEST_WORKDIR, repositoryRoot\)/)
  assert.match(dbRunner, /npx\.cmd --yes supabase test db/)
  assert.match(dbRunner, /cwd: testWorkdir/)
})
