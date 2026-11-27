import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveDisposableSupabaseTestWorkdir } from './disposableSupabaseTestEnv.mjs'

const targets = {
  storage: new URL('./storage-api.integration.mjs', import.meta.url),
  auth: new URL('./auth-api.integration.mjs', import.meta.url),
}

const target = targets[process.argv[2]]
assert.ok(target, 'Choose the local Storage or Auth integration suite.')

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
let testWorkdir
try {
  testWorkdir = await resolveDisposableSupabaseTestWorkdir(process.env.SUPABASE_TEST_WORKDIR, repositoryRoot)
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Invalid disposable Supabase test environment.')
  process.exit(1)
}

// Prefer a CLI already installed on PATH. Fall back to npx's normal local CLI
// resolution/download without writing CLI output or secrets to the console.
const cliResult = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npx.cmd --yes supabase status -o env'], {
  encoding: 'utf8',
  cwd: testWorkdir,
  windowsHide: true,
  env: { ...process.env, CI: 'true', SUPABASE_YES: '1' },
  maxBuffer: 1024 * 1024,
})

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

let parsedUrl
try { parsedUrl = new URL(apiUrl) } catch { parsedUrl = null }
assert.ok(parsedUrl && parsedUrl.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(parsedUrl.hostname), 'Integration suites are restricted to the local Supabase API.')

const env = {
  ...process.env,
  SUPABASE_URL: apiUrl,
  SUPABASE_ANON_KEY: anonKey,
  SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey,
  MAILPIT_URL: local.get('MAILPIT_URL') || local.get('INBUCKET_URL') || process.env.MAILPIT_URL || 'http://127.0.0.1:54324',
}

for (const key of ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'MAILPIT_URL']) {
  if (key === 'SUPABASE_URL' || key === 'MAILPIT_URL') {
    const url = new URL(env[key])
    assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(url.hostname), `${key} must point to a loopback service.`)
  }
}

const child = spawn(process.execPath, [fileURLToPath(target)], { env, stdio: 'inherit', windowsHide: true })
child.on('error', () => {
  console.error('Could not start the local integration test process.')
  process.exitCode = 1
})
child.on('exit', (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0)
})
