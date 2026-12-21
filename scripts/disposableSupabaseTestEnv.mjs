import { existsSync } from 'node:fs'
import { readFile, readdir, realpath } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { resolve, join, relative, isAbsolute, sep } from 'node:path'
import { homedir, tmpdir } from 'node:os'

export const DISPOSABLE_PROJECT_ID = 'hfl-assessment-isolated'
export const DISPOSABLE_MARKER = '.hands-free-learning-platform-disposable-test'
export const DISPOSABLE_MARKER_CONTENT = 'Disposable local integration environment. Safe to reset.'
export const SUPABASE_CLI_VERSION = '3.1.0'
export const DISPOSABLE_PORTS = Object.freeze({ api: 56101, db: 56102, shadow: 56100, studio: 56103, inbucket: 56104, smtp: 56105, analytics: 56107 })
const PROJECT_ID_ENV = 'SUPABASE_TEST_PROJECT_ID'
const PORT_ENV = Object.freeze({
  api: 'SUPABASE_TEST_API_PORT',
  db: 'SUPABASE_TEST_DB_PORT',
  shadow: 'SUPABASE_TEST_SHADOW_PORT',
  studio: 'SUPABASE_TEST_STUDIO_PORT',
  inbucket: 'SUPABASE_TEST_MAILPIT_PORT',
  smtp: 'SUPABASE_TEST_SMTP_PORT',
  analytics: 'SUPABASE_TEST_ANALYTICS_PORT',
})

export function validateDisposableEnvironmentOptions({ projectId = DISPOSABLE_PROJECT_ID, ports = DISPOSABLE_PORTS } = {}) {
  if (typeof projectId !== 'string' || !/^[a-z][a-z0-9_-]{0,62}$/.test(projectId)) {
    throw new Error('The disposable Supabase project ID must start with a lowercase letter and contain only lowercase letters, digits, hyphens, or underscores.')
  }
  if (!ports || typeof ports !== 'object') throw new Error('Disposable Supabase ports must be provided as a port map.')
  const entries = Object.entries(PORT_ENV).map(([name]) => [name, ports[name]])
  for (const [name, port] of entries) {
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      throw new Error(`The disposable Supabase ${name} port must be an integer from 1024 through 65535.`)
    }
  }
  if (new Set(entries.map(([, port]) => port)).size !== entries.length) {
    throw new Error('Disposable Supabase service ports must all be unique.')
  }
  return Object.freeze({ projectId, ports: Object.freeze(Object.fromEntries(entries)) })
}

export function getDisposableEnvironmentOptions(environment = process.env) {
  const projectId = environment[PROJECT_ID_ENV]?.trim() || DISPOSABLE_PROJECT_ID
  const ports = Object.fromEntries(Object.entries(PORT_ENV).map(([name, variable]) => {
    const rawValue = environment[variable]
    if (rawValue === undefined || rawValue.trim() === '') return [name, DISPOSABLE_PORTS[name]]
    if (!/^\d+$/.test(rawValue.trim())) throw new Error(`The disposable Supabase ${name} port must be a whole number.`)
    return [name, Number(rawValue)]
  }))
  return validateDisposableEnvironmentOptions({ projectId, ports })
}

export function getDisposableEnvironmentVariables(options = {}) {
  const { projectId, ports } = validateDisposableEnvironmentOptions(options)
  return {
    [PROJECT_ID_ENV]: projectId,
    ...Object.fromEntries(Object.entries(PORT_ENV).map(([name, variable]) => [variable, String(ports[name])])),
  }
}

export function assertDisposableLocalServiceUrl(value, expectedPort, serviceName) {
  let url
  try { url = new URL(value) } catch {
    throw new Error(`${serviceName} must be a valid loopback URL on its dedicated test port.`)
  }
  const host = url.hostname.toLowerCase()
  const isLoopback = host === 'localhost' || host === '::1' || host === '[::1]' || host === '127.0.0.1' || host.startsWith('127.')
  if (url.protocol !== 'http:' || !isLoopback || Number(url.port) !== expectedPort || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error(`${serviceName} must be a loopback URL on its dedicated test port.`)
  }
  return url
}

export function getInheritedLocalEnvironment(environment = process.env) {
  const connectionOverrides = /^(?:API_URL|MAILPIT_URL|INBUCKET_URL|DATABASE_URL|DB_URL|PG[A-Z0-9_]*)$/i
  return Object.fromEntries(Object.entries(environment).filter(([key]) => !/SUPABASE/i.test(key) && !connectionOverrides.test(key)))
}

function dockerCliPath() {
  if (process.platform !== 'win32') return 'docker'
  const candidates = [
    join(homedir(), 'AppData', 'Local', 'Programs', 'DockerDesktop', 'resources', 'bin', 'docker.exe'),
    'C:\\Program Files\\Docker\\Docker\\resources\\bin\\docker.exe',
    'docker.exe',
  ]
  return candidates.find((candidate) => candidate === 'docker.exe' || existsSync(candidate))
}

function runDocker(args) {
  const executable = dockerCliPath()
  if (!executable) throw new Error('Docker CLI is unavailable; refusing to prepare an isolated test environment.')
  const result = spawnSync(executable, args, { encoding: 'utf8', windowsHide: true, timeout: 15000 })
  if (result.error || result.status !== 0) {
    throw new Error('Docker Engine could not be verified; refusing to prepare an isolated test environment.')
  }
  return result.stdout.trim()
}

function getListeningPorts(ports) {
  if (process.platform !== 'win32') throw new Error('Local listener verification is currently supported only on Windows.')
  const script = `$ErrorActionPreference='Stop'; $ports=@(${ports.join(',')}); @(Get-NetTCPConnection -State Listen -LocalPort $ports -ErrorAction SilentlyContinue | Select-Object -ExpandProperty LocalPort -Unique) -join ','`
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    encoding: 'utf8', windowsHide: true, timeout: 15000,
  })
  if (result.error || result.status !== 0) {
    throw new Error('Local port availability could not be verified; refusing to prepare an isolated test environment.')
  }
  return new Set((result.stdout.match(/\d+/g) ?? []).map(Number))
}

export function assertNoProjectResourceConflicts(projectId, { containers = '', volumes = '', networks = '' } = {}) {
  if ([containers, volumes, networks].some((inventory) => inventory.includes(projectId))) {
    throw new Error(`Docker resources already exist for project ${projectId}; refusing to reuse or replace them.`)
  }
}

export function assertNoPortConflicts(ports, containerInventory, listeningPorts) {
  const publishedPorts = new Set([...(containerInventory.matchAll(/:(\d+)->/g))].map((match) => Number(match[1])))
  const conflicts = ports.filter((port) => publishedPorts.has(port) || listeningPorts.has(port))
  if (conflicts.length) {
    throw new Error(`Dedicated local test ports are already in use (${conflicts.join(', ')}); refusing to prepare.`)
  }
}

export function assertDisposableEnvironmentAvailable({
  projectId = DISPOSABLE_PROJECT_ID,
  ports = DISPOSABLE_PORTS,
  runDockerCommand = runDocker,
  readListeningPorts = getListeningPorts,
} = {}) {
  const options = validateDisposableEnvironmentOptions({ projectId, ports })
  runDockerCommand(['version', '--format', '{{.Server.Version}}'])
  const containers = runDockerCommand(['ps', '-a', '--format', '{{.Names}}|{{.Ports}}|{{.Labels}}'])
  const volumes = runDockerCommand(['volume', 'ls', '--format', '{{.Name}}|{{.Labels}}'])
  const networks = runDockerCommand(['network', 'ls', '--format', '{{.Name}}|{{.Labels}}'])
  assertNoProjectResourceConflicts(options.projectId, { containers, volumes, networks })
  const requestedPorts = Object.values(options.ports)
  assertNoPortConflicts(requestedPorts, containers, readListeningPorts(requestedPorts))
}

function isLoopbackHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  return host === 'localhost' || host === '::1' || host === '127.0.0.1' || host.startsWith('127.')
}

export function assertNoRemoteSupabaseUrls(config, environment = process.env, ports = DISPOSABLE_PORTS) {
  const configuredUrls = config.match(/https?:\/\/[^\s"'<>]+/gi) ?? []
  for (const rawUrl of configuredUrls) {
    let parsed
    try { parsed = new URL(rawUrl.replace(/[),;]+$/, '')) } catch {
      throw new Error('Supabase config contains an invalid URL; refusing to use an unverified target.')
    }
    if (!isLoopbackHost(parsed.hostname)) {
      throw new Error('Remote URLs are not allowed in the disposable Supabase test config.')
    }
  }

  for (const [name, value] of Object.entries(environment)) {
    if (typeof value !== 'string' || !value.trim()) continue
    if (/^PG[A-Z0-9_]*$/i.test(name)) {
      throw new Error(`Environment connection override ${name} is not allowed for local database tests.`)
    }
    const isConnectionUrl = /(?:SUPABASE.*URL|(?:DATABASE|DB)_URL|^API_URL$)/i.test(name)
    const containsRemoteSupabaseHost = /https?:\/\/[^\s/"']+\.supabase\.(?:co|com)(?=[:/]|$)/i.test(value)
    if (!isConnectionUrl && !containsRemoteSupabaseHost) continue
    let parsed
    try { parsed = new URL(value) } catch {
      throw new Error(`Environment URL ${name} is invalid; refusing to run local database tests.`)
    }
    if (!isLoopbackHost(parsed.hostname)) {
      throw new Error(`Environment URL ${name} targets a remote host; refusing to run local database tests.`)
    }
    const isDatabaseUrl = /(?:DATABASE|DB)_URL$/i.test(name)
    const expectedPort = isDatabaseUrl ? ports.db : ports.api
    const expectedProtocol = isDatabaseUrl ? /^(?:postgres|postgresql):$/i : /^http:$/i
    if (Number(parsed.port) !== expectedPort || !expectedProtocol.test(parsed.protocol)) {
      throw new Error(`Environment URL ${name} does not target the approved isolated local service.`)
    }
  }
}

function sectionValues(config, sectionName) {
  let active = false
  const values = new Map()
  for (const line of config.split(/\r?\n/)) {
    const section = line.match(/^\[([^\]]+)\]\s*$/)
    if (section) { active = section[1] === sectionName; continue }
    if (!active) continue
    const value = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(\d+)\s*$/)
    if (value) values.set(value[1], Number(value[2]))
  }
  return values
}

function sectionContent(config, sectionName) {
  let active = false
  const lines = []
  for (const line of config.split(/\r?\n/)) {
    const section = line.match(/^\[([^\]]+)\]\s*$/)
    if (section) {
      if (active) break
      active = section[1] === sectionName
      continue
    }
    if (active) lines.push(line)
  }
  return lines.join('\n')
}

function pathContains(parent, child) {
  const path = relative(parent, child)
  return path === '' || (path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path))
}

async function assertSqlCopiesMatch(repositoryDirectory, testDirectory, description) {
  const expected = (await readdir(repositoryDirectory)).filter((name) => name.endsWith('.sql')).sort()
  const actual = (await readdir(testDirectory).catch(() => [])).filter((name) => name.endsWith('.sql')).sort()
  if (expected.length === 0 || expected.join('\n') !== actual.join('\n')) {
    throw new Error(`The disposable test workdir must contain a copy of every current ${description}.`)
  }
  for (const name of expected) {
    const [source, copy] = await Promise.all([
      readFile(join(repositoryDirectory, name)),
      readFile(join(testDirectory, name)),
    ])
    if (!source.equals(copy)) throw new Error(`The disposable test workdir contains a stale ${description} copy: ${name}.`)
  }
}

export async function resolveDisposableSupabaseTestWorkdir(workdir, repositoryRoot, {
  environment = process.env,
  projectId = DISPOSABLE_PROJECT_ID,
  ports = DISPOSABLE_PORTS,
} = {}) {
  const options = validateDisposableEnvironmentOptions({ projectId, ports })
  if (!workdir) throw new Error('Set SUPABASE_TEST_WORKDIR to the path printed by prepare-local-integration.mjs.')
  let resolvedWorkdir
  let root
  let tempRoot
  try {
    [resolvedWorkdir, root, tempRoot] = await Promise.all([
      realpath(resolve(workdir)),
      realpath(resolve(repositoryRoot)),
      realpath(tmpdir()),
    ])
  } catch {
    throw new Error('The disposable workdir, repository, or system temp directory is unavailable.')
  }
  if (!pathContains(tempRoot, resolvedWorkdir) || resolvedWorkdir === tempRoot) {
    throw new Error('The disposable Supabase workdir must be a child directory of the system temp directory.')
  }
  if (pathContains(root, resolvedWorkdir)) {
    throw new Error('The repository tree is not an isolated integration-test environment.')
  }

  let config
  let marker
  try {
    [config, marker] = await Promise.all([
      readFile(join(resolvedWorkdir, 'supabase', 'config.toml'), 'utf8'),
      readFile(join(resolvedWorkdir, DISPOSABLE_MARKER), 'utf8'),
    ])
  } catch {
    throw new Error('The test workdir is missing its disposable Supabase config or safety marker.')
  }
  assertNoRemoteSupabaseUrls(config, environment, options.ports)
  if (!new RegExp(`^project_id\\s*=\\s*["']${options.projectId}["']\\s*$`, 'm').test(config)) {
    throw new Error(`The test workdir must use project_id = "${options.projectId}".`)
  }
  if (marker.trim() !== DISPOSABLE_MARKER_CONTENT) throw new Error('The disposable Supabase safety marker is invalid.')
  const apiPort = sectionValues(config, 'api').get('port')
  const dbPorts = sectionValues(config, 'db')
  const studioPort = sectionValues(config, 'studio').get('port')
  const inbucketPort = sectionValues(config, 'local_smtp').get('port')
  const smtpPort = sectionValues(config, 'local_smtp').get('smtp_port')
  const analyticsPort = sectionValues(config, 'analytics').get('port')
  if (apiPort !== options.ports.api || dbPorts.get('port') !== options.ports.db || dbPorts.get('shadow_port') !== options.ports.shadow || studioPort !== options.ports.studio || inbucketPort !== options.ports.inbucket || smtpPort !== options.ports.smtp || analyticsPort !== options.ports.analytics) {
    throw new Error('The disposable Supabase workdir must use the isolated test ports from its generated config.')
  }
  const seedSection = sectionContent(config, 'db.seed')
  if (!/^\s*enabled\s*=\s*true\s*$/m.test(seedSection) || !/^\s*sql_paths\s*=\s*\[\s*["']\.\/seed\.sql["']\s*\]\s*$/m.test(seedSection)) {
    throw new Error('The disposable Supabase workdir must enable the repository seed.sql file.')
  }

  const [seedSource, seedCopy] = await Promise.all([
    readFile(join(root, 'supabase', 'seed.sql')),
    readFile(join(resolvedWorkdir, 'supabase', 'seed.sql')).catch(() => null),
  ])
  if (!seedCopy || !seedSource.equals(seedCopy)) {
    throw new Error('The disposable test workdir is missing the current repository seed.sql copy.')
  }

  await assertSqlCopiesMatch(join(root, 'supabase', 'migrations'), join(resolvedWorkdir, 'supabase', 'migrations'), 'repository migration')
  await assertSqlCopiesMatch(join(root, 'supabase', 'tests'), join(resolvedWorkdir, 'supabase', 'tests'), 'PostgreSQL test')
  return resolvedWorkdir
}
