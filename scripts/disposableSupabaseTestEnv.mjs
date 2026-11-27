import { readFile, readdir } from 'node:fs/promises'
import { resolve, join } from 'node:path'

export const DISPOSABLE_PROJECT_ID = 'hands-free-learning-platform-disposable-test'
export const DISPOSABLE_MARKER = '.hands-free-learning-platform-disposable-test'
export const DISPOSABLE_MARKER_CONTENT = 'Disposable local integration environment. Safe to reset.'
export const DISPOSABLE_PORTS = Object.freeze({ api: 55431, db: 55432, shadow: 55430, studio: 55433, inbucket: 55434, analytics: 55437 })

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

export async function resolveDisposableSupabaseTestWorkdir(workdir, repositoryRoot) {
  if (!workdir) throw new Error('Set SUPABASE_TEST_WORKDIR to the path printed by prepare-local-integration.mjs.')
  const resolvedWorkdir = resolve(workdir)
  const root = resolve(repositoryRoot)
  if (resolvedWorkdir === root || resolvedWorkdir === resolve(root, 'supabase')) {
    throw new Error('The repository Supabase project is not an isolated integration-test environment.')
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
  if (!new RegExp(`^project_id\\s*=\\s*["']${DISPOSABLE_PROJECT_ID}["']\\s*$`, 'm').test(config)) {
    throw new Error(`The test workdir must use project_id = "${DISPOSABLE_PROJECT_ID}".`)
  }
  if (marker.trim() !== DISPOSABLE_MARKER_CONTENT) throw new Error('The disposable Supabase safety marker is invalid.')
  const apiPort = sectionValues(config, 'api').get('port')
  const dbPorts = sectionValues(config, 'db')
  const studioPort = sectionValues(config, 'studio').get('port')
  const inbucketPort = sectionValues(config, 'inbucket').get('port')
  const analyticsPort = sectionValues(config, 'analytics').get('port')
  if (apiPort !== DISPOSABLE_PORTS.api || dbPorts.get('port') !== DISPOSABLE_PORTS.db || dbPorts.get('shadow_port') !== DISPOSABLE_PORTS.shadow || studioPort !== DISPOSABLE_PORTS.studio || inbucketPort !== DISPOSABLE_PORTS.inbucket || analyticsPort !== DISPOSABLE_PORTS.analytics) {
    throw new Error('The disposable Supabase workdir must use the isolated test ports from its generated config.')
  }

  const repositoryMigrations = await readdir(join(root, 'supabase', 'migrations'))
  const testMigrations = await readdir(join(resolvedWorkdir, 'supabase', 'migrations')).catch(() => [])
  const expected = repositoryMigrations.filter((name) => name.endsWith('.sql')).sort()
  const actual = testMigrations.filter((name) => name.endsWith('.sql')).sort()
  if (expected.length === 0 || expected.join('\n') !== actual.join('\n')) {
    throw new Error('The disposable test workdir must contain a copy of every current repository migration.')
  }
  const repositoryTests = await readdir(join(root, 'supabase', 'tests'))
  const testWorkdirTests = await readdir(join(resolvedWorkdir, 'supabase', 'tests')).catch(() => [])
  const expectedTests = repositoryTests.filter((name) => name.endsWith('.sql')).sort()
  const actualTests = testWorkdirTests.filter((name) => name.endsWith('.sql')).sort()
  if (expectedTests.length === 0 || expectedTests.join('\n') !== actualTests.join('\n')) {
    throw new Error('The disposable test workdir must contain a copy of every current PostgreSQL test.')
  }
  return resolvedWorkdir
}
