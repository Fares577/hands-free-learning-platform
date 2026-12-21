import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assertDisposableLocalServiceUrl, getDisposableEnvironmentOptions, getDisposableEnvironmentVariables, getInheritedLocalEnvironment, resolveDisposableSupabaseTestWorkdir, SUPABASE_CLI_VERSION } from './disposableSupabaseTestEnv.mjs'

const targets = {
  storage: new URL('./storage-api.integration.mjs', import.meta.url),
  auth: new URL('./auth-api.integration.mjs', import.meta.url),
}

const target = targets[process.argv[2]]
assert.ok(target, 'Choose the local Storage or Auth integration suite.')

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const inheritedLocalEnv = getInheritedLocalEnvironment(process.env)
let disposableOptions
let testWorkdir
try {
  disposableOptions = getDisposableEnvironmentOptions(process.env)
  testWorkdir = await resolveDisposableSupabaseTestWorkdir(process.env.SUPABASE_TEST_WORKDIR, repositoryRoot, {
    environment: process.env,
    ...disposableOptions,
  })
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Invalid disposable Supabase test environment.')
  process.exit(1)
}

// Prefer an explicitly selected local CLI, then fall back to the existing
// package resolution path. CLI output can contain keys, so keep it captured.
const cliExecutable = process.env.SUPABASE_CLI_EXECUTABLE?.trim()
const cliResult = spawnSync(
  cliExecutable || process.env.ComSpec || 'cmd.exe',
  cliExecutable ? ['status', '-o', 'env'] : ['/d', '/s', '/c', `npx.cmd --yes supabase@${SUPABASE_CLI_VERSION} status -o env`],
  {
  encoding: 'utf8',
  cwd: testWorkdir,
  windowsHide: true,
  env: { ...inheritedLocalEnv, CI: 'true', SUPABASE_TELEMETRY_DISABLED: '1' },
  maxBuffer: 1024 * 1024,
  },
)

if (cliResult.error || cliResult.status !== 0) {
  console.error('Could not read local Supabase settings. Ensure the local stack is running and the Supabase CLI is available.')
  process.exit(1)
}

function parseEnvOutput(output) {
  const values = new Map()
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim().replace(/^export\s+/, '')
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/)
    if (!match) continue
    let value = match[2].trim()
    if (value.startsWith('"') && value.endsWith('"')) {
      try { value = JSON.parse(value) } catch { value = value.slice(1, -1) }
    } else if (value.startsWith("'") && value.endsWith("'")) {
      value = value.slice(1, -1).replaceAll("'\\''", "'")
    }
    values.set(match[1], value)
  }
  return values
}

const local = parseEnvOutput(cliResult.stdout)
const apiUrl = local.get('API_URL') || local.get('SUPABASE_URL')
// The HTTP integration scripts intentionally use legacy JWT keys: the service
// role JWT is sent in Authorization, which an opaque sb_secret_* key cannot
// replace. Prefer the low-privilege legacy anon JWT in these local suites.
const anonKey = local.get('ANON_KEY')
const serviceRoleKey = local.get('SERVICE_ROLE_KEY')
const missing = [
  ['API_URL', apiUrl],
  ['ANON_KEY (legacy JWT)', anonKey],
  ['SERVICE_ROLE_KEY (legacy JWT)', serviceRoleKey],
].filter(([, value]) => !value).map(([name]) => name)

if (missing.length) {
  const newKeysFound = Boolean(local.get('PUBLISHABLE_KEY') && local.get('SECRET_KEY'))
  console.error(`Local Supabase status is missing required settings: ${missing.join(', ')}.`)
  if (newKeysFound) console.error('This HTTP harness requires the legacy anon/service_role JWT pair; sb_publishable/sb_secret keys are not interchangeable with its Bearer JWT headers.')
  process.exit(1)
}

assertDisposableLocalServiceUrl(apiUrl, disposableOptions.ports.api, 'API_URL')
const mailpitUrl = local.get('MAILPIT_URL') || local.get('INBUCKET_URL') || `http://127.0.0.1:${disposableOptions.ports.inbucket}`
assertDisposableLocalServiceUrl(mailpitUrl, disposableOptions.ports.inbucket, 'MAILPIT_URL')

const env = {
  ...inheritedLocalEnv,
  ...(cliExecutable ? { SUPABASE_CLI_EXECUTABLE: cliExecutable } : {}),
  ...getDisposableEnvironmentVariables(disposableOptions),
  SUPABASE_TEST_WORKDIR: testWorkdir,
  SUPABASE_URL: apiUrl,
  SUPABASE_ANON_KEY: anonKey,
  SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey,
  MAILPIT_URL: mailpitUrl,
}

for (const key of ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'MAILPIT_URL']) {
  if (key === 'SUPABASE_URL' || key === 'MAILPIT_URL') {
    const expectedPort = key === 'SUPABASE_URL' ? disposableOptions.ports.api : disposableOptions.ports.inbucket
    assertDisposableLocalServiceUrl(env[key], expectedPort, key)
  }
}

const child = spawn(process.execPath, [fileURLToPath(target)], { cwd: testWorkdir, env, stdio: 'inherit', windowsHide: true })
child.on('error', () => {
  console.error('Could not start the local integration test process.')
  process.exitCode = 1
})
child.on('exit', (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0)
})
