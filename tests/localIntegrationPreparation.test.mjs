import assert from 'node:assert/strict'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { after, test } from 'node:test'
import { assertDisposableEnvironmentAvailable, assertDisposableLocalServiceUrl, assertNoPortConflicts, assertNoProjectResourceConflicts, DISPOSABLE_MARKER, DISPOSABLE_MARKER_CONTENT, DISPOSABLE_PORTS, DISPOSABLE_PROJECT_ID, getDisposableEnvironmentOptions, getDisposableEnvironmentVariables, getInheritedLocalEnvironment, resolveDisposableSupabaseTestWorkdir, SUPABASE_CLI_VERSION, validateDisposableEnvironmentOptions } from '../scripts/disposableSupabaseTestEnv.mjs'

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const testRoot = await mkdtemp(join(tmpdir(), 'hands-free-integration-preflight-test-'))
const validConfig = `project_id = "${DISPOSABLE_PROJECT_ID}"\n[api]\nport = ${DISPOSABLE_PORTS.api}\n[db]\nport = ${DISPOSABLE_PORTS.db}\nshadow_port = ${DISPOSABLE_PORTS.shadow}\n[db.seed]\nenabled = true\nsql_paths = ["./seed.sql"]\n[studio]\nport = ${DISPOSABLE_PORTS.studio}\n[local_smtp]\nport = ${DISPOSABLE_PORTS.inbucket}\nsmtp_port = ${DISPOSABLE_PORTS.smtp}\n[analytics]\nport = ${DISPOSABLE_PORTS.analytics}\n`
const validWorkdir = join(testRoot, 'disposable-supabase')
const migrationsDirectory = join(validWorkdir, 'supabase', 'migrations')
const sqlTestsDirectory = join(validWorkdir, 'supabase', 'tests')
await mkdir(migrationsDirectory, { recursive: true })
await mkdir(sqlTestsDirectory, { recursive: true })
await cp(join(repositoryRoot, 'supabase', 'migrations'), migrationsDirectory, { recursive: true })
await cp(join(repositoryRoot, 'supabase', 'tests'), sqlTestsDirectory, { recursive: true })
await cp(join(repositoryRoot, 'supabase', 'seed.sql'), join(validWorkdir, 'supabase', 'seed.sql'))
await writeFile(join(validWorkdir, 'supabase', 'config.toml'), validConfig, 'utf8')
await writeFile(join(validWorkdir, DISPOSABLE_MARKER), DISPOSABLE_MARKER_CONTENT, 'utf8')
after(() => rm(testRoot, { recursive: true, force: true }))

async function createFixture(name, { config = validConfig, marker = DISPOSABLE_MARKER_CONTENT, includeMarker = true } = {}) {
  const workdir = join(testRoot, name)
  await mkdir(join(workdir, 'supabase', 'migrations'), { recursive: true })
  await mkdir(join(workdir, 'supabase', 'tests'), { recursive: true })
  await cp(join(repositoryRoot, 'supabase', 'migrations'), join(workdir, 'supabase', 'migrations'), { recursive: true })
  await cp(join(repositoryRoot, 'supabase', 'tests'), join(workdir, 'supabase', 'tests'), { recursive: true })
  await cp(join(repositoryRoot, 'supabase', 'seed.sql'), join(workdir, 'supabase', 'seed.sql'))
  await writeFile(join(workdir, 'supabase', 'config.toml'), config, 'utf8')
  if (includeMarker) await writeFile(join(workdir, DISPOSABLE_MARKER), marker, 'utf8')
  return workdir
}

test('disposable integration preflight accepts only the marked test project with current migrations', async () => {
  assert.equal(DISPOSABLE_PROJECT_ID, 'hfl-assessment-isolated')
  assert.deepEqual(DISPOSABLE_PORTS, { api: 56101, db: 56102, shadow: 56100, studio: 56103, inbucket: 56104, smtp: 56105, analytics: 56107 })
  assert.equal(SUPABASE_CLI_VERSION, '3.1.0')
  assert.equal(await resolveDisposableSupabaseTestWorkdir(validWorkdir, repositoryRoot), validWorkdir)
  await assert.rejects(resolveDisposableSupabaseTestWorkdir(repositoryRoot, repositoryRoot), /system temp directory/)
  await assert.rejects(resolveDisposableSupabaseTestWorkdir(homedir(), repositoryRoot), /system temp directory/)
  await assert.rejects(resolveDisposableSupabaseTestWorkdir(undefined, repositoryRoot), /Set SUPABASE_TEST_WORKDIR/)
})

test('optional project and port settings preserve defaults and validate the isolated profile', async () => {
  assert.deepEqual(getDisposableEnvironmentOptions({}), { projectId: DISPOSABLE_PROJECT_ID, ports: DISPOSABLE_PORTS })
  const environment = {
    SUPABASE_TEST_PROJECT_ID: 'hfl-phase31-isolated-20261217',
    SUPABASE_TEST_API_PORT: '56301',
    SUPABASE_TEST_DB_PORT: '56302',
    SUPABASE_TEST_SHADOW_PORT: '56300',
    SUPABASE_TEST_STUDIO_PORT: '56303',
    SUPABASE_TEST_MAILPIT_PORT: '56304',
    SUPABASE_TEST_SMTP_PORT: '56305',
    SUPABASE_TEST_ANALYTICS_PORT: '56307',
  }
  const options = getDisposableEnvironmentOptions(environment)
  assert.deepEqual(options, {
    projectId: 'hfl-phase31-isolated-20261217',
    ports: { api: 56301, db: 56302, shadow: 56300, studio: 56303, inbucket: 56304, smtp: 56305, analytics: 56307 },
  })
  const customConfig = validConfig
    .replace(DISPOSABLE_PROJECT_ID, options.projectId)
    .replaceAll('56101', '56301')
    .replaceAll('56102', '56302')
    .replaceAll('56100', '56300')
    .replaceAll('56103', '56303')
    .replaceAll('56104', '56304')
    .replaceAll('56105', '56305')
    .replaceAll('56107', '56307')
  const customWorkdir = await createFixture('custom-project-and-ports', { config: customConfig })
  assert.equal(await resolveDisposableSupabaseTestWorkdir(customWorkdir, repositoryRoot, options), customWorkdir)
  assert.equal(await resolveDisposableSupabaseTestWorkdir(customWorkdir, repositoryRoot, {
    ...options,
    environment: { SUPABASE_URL: 'http://127.0.0.1:56301', DB_URL: 'postgresql://localhost:56302/postgres' },
  }), customWorkdir)
  await assert.rejects(resolveDisposableSupabaseTestWorkdir(customWorkdir, repositoryRoot, {
    ...options,
    environment: { SUPABASE_URL: 'http://127.0.0.1:56101' },
  }), /does not target the approved isolated local service/)
  await assert.rejects(resolveDisposableSupabaseTestWorkdir(customWorkdir, repositoryRoot, {
    ...options,
    environment: { PGHOSTADDR: '192.0.2.1' },
  }), /connection override PGHOSTADDR is not allowed/)
  assert.equal(assertDisposableLocalServiceUrl('http://127.0.0.1:56301', 56301, 'API_URL').port, '56301')
  assert.throws(() => assertDisposableLocalServiceUrl('http://127.0.0.1:54321', 56301, 'API_URL'), /loopback URL/)
  assert.equal(assertDisposableLocalServiceUrl('http://localhost:56304', 56304, 'MAILPIT_URL').port, '56304')
  assert.throws(() => assertDisposableLocalServiceUrl('http://127.0.0.1:56104', 56304, 'MAILPIT_URL'), /loopback URL/)
  assert.throws(() => assertDisposableLocalServiceUrl('https://project.supabase.co:56301', 56301, 'API_URL'), /loopback URL/)
  assert.deepEqual(getDisposableEnvironmentVariables(options), {
    SUPABASE_TEST_PROJECT_ID: 'hfl-phase31-isolated-20261217',
    SUPABASE_TEST_API_PORT: '56301',
    SUPABASE_TEST_DB_PORT: '56302',
    SUPABASE_TEST_SHADOW_PORT: '56300',
    SUPABASE_TEST_STUDIO_PORT: '56303',
    SUPABASE_TEST_MAILPIT_PORT: '56304',
    SUPABASE_TEST_SMTP_PORT: '56305',
    SUPABASE_TEST_ANALYTICS_PORT: '56307',
  })
  assert.deepEqual(getInheritedLocalEnvironment({ PATH: 'local', SUPABASE_URL: 'https://remote.supabase.co', VITE_SUPABASE_ANON_KEY: 'secret', API_URL: 'http://localhost:54321', DATABASE_URL: 'postgres://remote/db', PGHOSTADDR: '192.0.2.1' }), { PATH: 'local' })
  assert.throws(() => validateDisposableEnvironmentOptions({ projectId: 'hfl/unsafe', ports: options.ports }), /project ID/)
  assert.throws(() => getDisposableEnvironmentOptions({ SUPABASE_TEST_API_PORT: '56301x' }), /whole number/)
  assert.throws(() => validateDisposableEnvironmentOptions({ projectId: options.projectId, ports: { ...options.ports, api: options.ports.db } }), /must all be unique/)
  assert.throws(() => validateDisposableEnvironmentOptions({ projectId: options.projectId, ports: { ...options.ports, smtp: 70000 } }), /integer from 1024 through 65535/)
})

test('preflight rejects the old project id and does not accept its local endpoint', async () => {
  const oldProject = await createFixture('old-project-id', {
    config: validConfig.replace(DISPOSABLE_PROJECT_ID, 'hfl-disposable-test'),
  })
  await assert.rejects(resolveDisposableSupabaseTestWorkdir(oldProject, repositoryRoot), /must use project_id = "hfl-assessment-isolated"/)

  await assert.rejects(resolveDisposableSupabaseTestWorkdir(validWorkdir, repositoryRoot, {
    environment: { SUPABASE_URL: 'http://127.0.0.1:56001' },
  }), /does not target the approved isolated local service/)
})

test('preflight rejects remote Supabase URLs from config or environment without printing their values', async () => {
  const remoteConfig = await createFixture('remote-config-url', {
    config: `${validConfig}\n[auth]\nsite_url = "https://example.supabase.co"\n`,
  })
  await assert.rejects(resolveDisposableSupabaseTestWorkdir(remoteConfig, repositoryRoot), /Remote URLs are not allowed/)
  await assert.rejects(resolveDisposableSupabaseTestWorkdir(validWorkdir, repositoryRoot, {
    environment: { VITE_SUPABASE_URL: 'https://example.supabase.co' },
  }), /targets a remote host/)
})

test('preflight requires the exact isolation marker and rejects ordinary directories', async () => {
  const missingMarker = await createFixture('unmarked-workdir', { includeMarker: false })
  await assert.rejects(resolveDisposableSupabaseTestWorkdir(missingMarker, repositoryRoot), /missing its disposable Supabase config or safety marker/)
  const wrongMarker = await createFixture('wrong-marker', { marker: 'Not the approved marker.' })
  await assert.rejects(resolveDisposableSupabaseTestWorkdir(wrongMarker, repositoryRoot), /safety marker is invalid/)
  await assert.rejects(resolveDisposableSupabaseTestWorkdir(repositoryRoot, repositoryRoot), /system temp directory/)
})

test('preparation refuses Docker project, network, volume, published-port, and listening-port conflicts', () => {
  assert.throws(() => assertNoProjectResourceConflicts(DISPOSABLE_PROJECT_ID, {
    containers: 'supabase_db_hfl-assessment-isolated',
  }), /Docker resources already exist/)
  assert.throws(() => assertNoProjectResourceConflicts(DISPOSABLE_PROJECT_ID, {
    volumes: 'hfl-assessment-isolated-data',
  }), /Docker resources already exist/)
  assert.throws(() => assertNoProjectResourceConflicts(DISPOSABLE_PROJECT_ID, {
    networks: 'hfl-assessment-isolated-network',
  }), /Docker resources already exist/)
  assert.throws(() => assertNoPortConflicts(Object.values(DISPOSABLE_PORTS), '0.0.0.0:56102->5432/tcp', new Set()), /56102/)
  assert.throws(() => assertNoPortConflicts(Object.values(DISPOSABLE_PORTS), '', new Set([56103])), /56103/)
  assert.doesNotThrow(() => assertNoPortConflicts(Object.values(DISPOSABLE_PORTS), '', new Set()))

  const calls = []
  assert.doesNotThrow(() => assertDisposableEnvironmentAvailable({
    runDockerCommand(args) {
      calls.push(args)
      return ''
    },
    readListeningPorts() { return new Set() },
  }))
  assert.deepEqual(calls.map(([command]) => command), ['version', 'ps', 'volume', 'network'])

  const newOptions = getDisposableEnvironmentOptions({
    SUPABASE_TEST_PROJECT_ID: 'hfl-phase31-isolated-20261217',
    SUPABASE_TEST_API_PORT: '56301',
    SUPABASE_TEST_DB_PORT: '56302',
    SUPABASE_TEST_SHADOW_PORT: '56300',
    SUPABASE_TEST_STUDIO_PORT: '56303',
    SUPABASE_TEST_MAILPIT_PORT: '56304',
    SUPABASE_TEST_SMTP_PORT: '56305',
    SUPABASE_TEST_ANALYTICS_PORT: '56307',
  })
  const newCalls = []
  assert.doesNotThrow(() => assertDisposableEnvironmentAvailable({
    ...newOptions,
    runDockerCommand(args) {
      newCalls.push(args)
      if (args[0] === 'ps') return 'supabase_db_hfl-assessment-isolated|0.0.0.0:56102->5432/tcp|'
      if (args[0] === 'volume') return 'supabase_db_hfl-assessment-isolated'
      if (args[0] === 'network') return 'hfl-assessment-isolated'
      return ''
    },
    readListeningPorts(ports) {
      assert.deepEqual(ports, Object.values(newOptions.ports))
      return new Set()
    },
  }))
  assert.deepEqual(newCalls.map(([command]) => command), ['version', 'ps', 'volume', 'network'])
  assert.doesNotThrow(() => assertNoPortConflicts(Object.values(newOptions.ports), '0.0.0.0:56102->5432/tcp', new Set()))
  assert.throws(() => assertNoProjectResourceConflicts(newOptions.projectId, {
    containers: `supabase_db_${newOptions.projectId}`,
  }), /Docker resources already exist/)
})

test('preparation checks availability before creating a folder and never starts Supabase or resets a database', async () => {
  const script = await readFile(join(repositoryRoot, 'scripts', 'prepare-local-integration.mjs'), 'utf8')
  assert.ok(script.indexOf('getDisposableEnvironmentOptions(process.env)') < script.indexOf('mkdtemp('))
  assert.ok(script.indexOf('assertDisposableEnvironmentAvailable(disposableOptions)') < script.indexOf('mkdtemp('))
  assert.match(script, /assertNoRemoteSupabaseUrls\(config, process\.env, disposableOptions\.ports\)/)
  assert.match(script, /resolveDisposableSupabaseTestWorkdir\(testWorkdir, repositoryRoot, \{/)
  assert.doesNotMatch(script, /supabase\.start|db reset|test:db|migrations.*apply/i)
})

test('disposable integration preflight rejects incomplete or stale test workdirs', async () => {
  const missingMarker = join(testRoot, 'missing-marker')
  await mkdir(join(missingMarker, 'supabase', 'migrations'), { recursive: true })
  await writeFile(join(missingMarker, 'supabase', 'config.toml'), validConfig, 'utf8')
  await assert.rejects(resolveDisposableSupabaseTestWorkdir(missingMarker, repositoryRoot), /missing its disposable Supabase config or safety marker/)

  const wrongMigrations = join(testRoot, 'stale-migrations')
  await mkdir(join(wrongMigrations, 'supabase', 'migrations'), { recursive: true })
  await cp(join(repositoryRoot, 'supabase', 'seed.sql'), join(wrongMigrations, 'supabase', 'seed.sql'))
  await writeFile(join(wrongMigrations, 'supabase', 'config.toml'), validConfig, 'utf8')
  await writeFile(join(wrongMigrations, DISPOSABLE_MARKER), DISPOSABLE_MARKER_CONTENT, 'utf8')
  await writeFile(join(wrongMigrations, 'supabase', 'migrations', 'old.sql'), '-- old', 'utf8')
  await assert.rejects(resolveDisposableSupabaseTestWorkdir(wrongMigrations, repositoryRoot), /copy of every current repository migration/)

  const missingSqlTests = join(testRoot, 'missing-sql-tests')
  await mkdir(join(missingSqlTests, 'supabase', 'migrations'), { recursive: true })
  await cp(join(repositoryRoot, 'supabase', 'migrations'), join(missingSqlTests, 'supabase', 'migrations'), { recursive: true })
  await cp(join(repositoryRoot, 'supabase', 'seed.sql'), join(missingSqlTests, 'supabase', 'seed.sql'))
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

  const unsafeSeed = join(testRoot, 'unsafe-seed')
  await mkdir(join(unsafeSeed, 'supabase', 'migrations'), { recursive: true })
  await mkdir(join(unsafeSeed, 'supabase', 'tests'), { recursive: true })
  await cp(join(repositoryRoot, 'supabase', 'migrations'), join(unsafeSeed, 'supabase', 'migrations'), { recursive: true })
  await cp(join(repositoryRoot, 'supabase', 'tests'), join(unsafeSeed, 'supabase', 'tests'), { recursive: true })
  await writeFile(join(unsafeSeed, 'supabase', 'config.toml'), validConfig.replace('enabled = true', 'enabled = false'), 'utf8')
  await writeFile(join(unsafeSeed, DISPOSABLE_MARKER), DISPOSABLE_MARKER_CONTENT, 'utf8')
  await assert.rejects(resolveDisposableSupabaseTestWorkdir(unsafeSeed, repositoryRoot), /must enable the repository seed\.sql file/)
  const missingSeed = join(testRoot, 'missing-seed')
  await mkdir(join(missingSeed, 'supabase', 'migrations'), { recursive: true })
  await mkdir(join(missingSeed, 'supabase', 'tests'), { recursive: true })
  await cp(join(repositoryRoot, 'supabase', 'migrations'), join(missingSeed, 'supabase', 'migrations'), { recursive: true })
  await cp(join(repositoryRoot, 'supabase', 'tests'), join(missingSeed, 'supabase', 'tests'), { recursive: true })
  await writeFile(join(missingSeed, 'supabase', 'config.toml'), validConfig, 'utf8')
  await writeFile(join(missingSeed, DISPOSABLE_MARKER), DISPOSABLE_MARKER_CONTENT, 'utf8')
  await assert.rejects(resolveDisposableSupabaseTestWorkdir(missingSeed, repositoryRoot), /missing the current repository seed\.sql copy/)

  const staleSeed = join(testRoot, 'stale-seed')
  await mkdir(join(staleSeed, 'supabase', 'migrations'), { recursive: true })
  await mkdir(join(staleSeed, 'supabase', 'tests'), { recursive: true })
  await cp(join(repositoryRoot, 'supabase', 'migrations'), join(staleSeed, 'supabase', 'migrations'), { recursive: true })
  await cp(join(repositoryRoot, 'supabase', 'tests'), join(staleSeed, 'supabase', 'tests'), { recursive: true })
  await cp(join(repositoryRoot, 'supabase', 'seed.sql'), join(staleSeed, 'supabase', 'seed.sql'))
  await writeFile(join(staleSeed, 'supabase', 'config.toml'), validConfig, 'utf8')
  await writeFile(join(staleSeed, DISPOSABLE_MARKER), DISPOSABLE_MARKER_CONTENT, 'utf8')
  await writeFile(join(staleSeed, 'supabase', 'seed.sql'), '-- stale seed copy', 'utf8')
  await assert.rejects(resolveDisposableSupabaseTestWorkdir(staleSeed, repositoryRoot), /missing the current repository seed\.sql copy/)

  const staleContent = join(testRoot, 'stale-content')
  await mkdir(join(staleContent, 'supabase', 'migrations'), { recursive: true })
  await mkdir(join(staleContent, 'supabase', 'tests'), { recursive: true })
  await cp(join(repositoryRoot, 'supabase', 'migrations'), join(staleContent, 'supabase', 'migrations'), { recursive: true })
  await cp(join(repositoryRoot, 'supabase', 'tests'), join(staleContent, 'supabase', 'tests'), { recursive: true })
  await cp(join(repositoryRoot, 'supabase', 'seed.sql'), join(staleContent, 'supabase', 'seed.sql'))
  await writeFile(join(staleContent, 'supabase', 'config.toml'), validConfig, 'utf8')
  await writeFile(join(staleContent, DISPOSABLE_MARKER), DISPOSABLE_MARKER_CONTENT, 'utf8')
  const copiedMigration = join(staleContent, 'supabase', 'migrations', '20261109000000_initial_learning_schema.sql')
  await writeFile(copiedMigration, `${await readFile(copiedMigration, 'utf8')}\n-- stale copy\n`, 'utf8')
  await assert.rejects(resolveDisposableSupabaseTestWorkdir(staleContent, repositoryRoot), /stale repository migration copy/)
})

test('Auth, Storage, and PostgreSQL integration runners reject missing disposable workdir before CLI startup', async () => {
  for (const [script, args] of [['run-local-integration.mjs', ['auth']], ['run-local-integration.mjs', ['storage']], ['run-local-db-tests.mjs', []]]) {
    const result = spawnSync(process.execPath, [join(repositoryRoot, 'scripts', script), ...args], {
      encoding: 'utf8',
      env: { ...process.env, SUPABASE_TEST_WORKDIR: '' },
    })
    assert.equal(result.status, 1)
    assert.match(`${result.stdout}\n${result.stderr}`, /Set SUPABASE_TEST_WORKDIR/)
    assert.doesNotMatch(`${result.stdout}\n${result.stderr}`, /Supabase local development setup is running|API_URL=/)
  }
  const dbRunner = await readFile(join(repositoryRoot, 'scripts', 'run-local-db-tests.mjs'), 'utf8')
  const integrationRunner = await readFile(join(repositoryRoot, 'scripts', 'run-local-integration.mjs'), 'utf8')
  const authRunner = await readFile(join(repositoryRoot, 'scripts', 'auth-api.integration.mjs'), 'utf8')
  const storageRunner = await readFile(join(repositoryRoot, 'scripts', 'storage-api.integration.mjs'), 'utf8')
  assert.match(dbRunner, /getDisposableEnvironmentOptions\(process\.env\)/)
  assert.match(dbRunner, /resolveDisposableSupabaseTestWorkdir\(process\.env\.SUPABASE_TEST_WORKDIR, repositoryRoot, \{/)
  assert.match(dbRunner, /getInheritedLocalEnvironment\(process\.env\)/)
  assert.ok(dbRunner.includes(`supabase@\${SUPABASE_CLI_VERSION} test db`))
  assert.match(dbRunner, /cwd: testWorkdir/)
  assert.match(integrationRunner, /getDisposableEnvironmentOptions\(process\.env\)/)
  assert.match(integrationRunner, /assertDisposableLocalServiceUrl\(apiUrl, disposableOptions\.ports\.api/)
  assert.match(integrationRunner, /assertDisposableLocalServiceUrl\(mailpitUrl, disposableOptions\.ports\.inbucket/)
  assert.match(integrationRunner, /getDisposableEnvironmentVariables\(disposableOptions\)/)
  assert.match(integrationRunner, /SUPABASE_TEST_WORKDIR: testWorkdir/)
  assert.match(integrationRunner, /getInheritedLocalEnvironment\(process\.env\)/)
  assert.ok(integrationRunner.includes(`supabase@\${SUPABASE_CLI_VERSION} status -o env`))
  assert.match(integrationRunner, /cwd: testWorkdir, env, stdio: 'inherit'/)
  assert.match(authRunner, /getDisposableEnvironmentOptions\(process\.env\)/)
  assert.match(authRunner, /assertDisposableLocalServiceUrl\(baseUrl, disposableOptions\.ports\.api/)
  assert.match(authRunner, /assertDisposableLocalServiceUrl\(mailpitUrl, disposableOptions\.ports\.inbucket/)
  assert.match(storageRunner, /getDisposableEnvironmentOptions\(process\.env\)/)
  assert.match(storageRunner, /assertDisposableLocalServiceUrl\(baseUrl, disposableOptions\.ports\.api/)
  assert.match(storageRunner, /resolveDisposableSupabaseTestWorkdir\(process\.env\.SUPABASE_TEST_WORKDIR/)
  assert.match(storageRunner, /cwd: testWorkdir, env: localCliEnv/)
  assert.doesNotMatch(integrationRunner, /process\.env\.MAILPIT_URL/)
  assert.match(integrationRunner, /getInheritedLocalEnvironment\(process\.env\)/)
  assert.ok(storageRunner.includes(`supabase@\${SUPABASE_CLI_VERSION} db query`))
})
