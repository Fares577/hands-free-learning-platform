import { cp, mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DISPOSABLE_MARKER, DISPOSABLE_MARKER_CONTENT, DISPOSABLE_PORTS, DISPOSABLE_PROJECT_ID } from './disposableSupabaseTestEnv.mjs'

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const testWorkdir = await mkdtemp(join(tmpdir(), 'hands-free-learning-disposable-supabase-'))
const testSupabaseDir = join(testWorkdir, 'supabase')
const migrationsDir = join(testSupabaseDir, 'migrations')
const testsDir = join(testSupabaseDir, 'tests')
await mkdir(migrationsDir, { recursive: true })
await mkdir(testsDir, { recursive: true })

let config = await readFile(join(repositoryRoot, 'supabase', 'config.toml'), 'utf8')
config = config.replace(/^project_id\s*=\s*.*$/m, `project_id = "${DISPOSABLE_PROJECT_ID}"`)
config = config.replace(/^port\s*=\s*54322$/m, `port = ${DISPOSABLE_PORTS.db}`)
config = config.replace(/^shadow_port\s*=\s*54320$/m, `shadow_port = ${DISPOSABLE_PORTS.shadow}`)
config = config.replace(/^\[api\]$/m, `[api]\nport = ${DISPOSABLE_PORTS.api}`)
config += `\n[studio]\nport = ${DISPOSABLE_PORTS.studio}\n\n[inbucket]\nport = ${DISPOSABLE_PORTS.inbucket}\n\n[analytics]\nport = ${DISPOSABLE_PORTS.analytics}\n`
config = config.replace(/(\[db\.seed\][\s\S]*?enabled\s*=\s*)true/, '$1false')
config = config.replace(/(\[db\.seed\][\s\S]*?sql_paths\s*=\s*)\[[^\]]*\]/, '$1[]')
await writeFile(join(testSupabaseDir, 'config.toml'), config, 'utf8')
await cp(join(repositoryRoot, 'supabase', 'migrations'), migrationsDir, { recursive: true })
await cp(join(repositoryRoot, 'supabase', 'tests'), testsDir, { recursive: true })
await writeFile(join(testWorkdir, DISPOSABLE_MARKER), DISPOSABLE_MARKER_CONTENT, 'utf8')

console.log(`Prepared an isolated Supabase workdir: ${testWorkdir}`)
console.log('Start the disposable stack and apply the copied migrations:')
console.log(`  npx supabase start --workdir "${testWorkdir}"`)
console.log(`  npx supabase db reset --workdir "${testWorkdir}"`)
console.log('Then run these package scripts from the repository:')
console.log(`  $env:SUPABASE_TEST_WORKDIR = "${testWorkdir}"`)
console.log('  npm run test:auth')
console.log('  npm run test:storage')
console.log('  npm run test:db')
