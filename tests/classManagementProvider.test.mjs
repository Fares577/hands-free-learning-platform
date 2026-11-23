import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'

const directory = fileURLToPath(new URL('.', import.meta.url))
const suffix = `${process.pid}`
const modulePath = resolve(directory, `.class-provider-${suffix}.mjs`)
const authStubPath = resolve(directory, `.class-auth-${suffix}.mjs`)
const compiled = ts.transpile(readFileSync(resolve(directory, '../src/data/classManagementProvider.ts'), 'utf8'), { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 })
  .replace("'../auth/supabaseClient'", `'./.class-auth-${suffix}.mjs'`)
await writeFile(modulePath, compiled, 'utf8')
await writeFile(authStubPath, 'export function getSupabaseAuthClient() { throw new Error("unexpected default client") }\n', 'utf8')
const provider = await import(pathToFileURL(modulePath).href)
after(async () => Promise.all([rm(modulePath, { force: true }), rm(authStubPath, { force: true })]))

function fakeClient({ userId = 'teacher-a', role = 'teacher', errors = {} } = {}) {
  const calls = []
  const client = {
    auth: { getUser: async () => ({ data: { user: userId ? { id: userId } : null }, error: null }) },
    from(table) {
      const filters = []; let updating = null
      const query = {
        select() { return query }, eq(column, value) { filters.push(['eq', column, value]); return query }, is(column, value) { filters.push(['is', column, value]); return query },
        in(column, value) { filters.push(['in', column, value]); return query }, order() { return query },
        update(value) { updating = value; calls.push({ kind: 'update', table, value }); return query },
        then(resolve, reject) {
          calls.push({ kind: 'query', table, filters })
          if (errors[table]) return Promise.resolve({ data: null, error: errors[table] }).then(resolve, reject)
          const data = table === 'user_roles' && role === 'teacher' ? [{ role: 'teacher', user_id: 'teacher-a', revoked_at: null }] : []
          if (updating) return Promise.resolve({ data: null, error: null }).then(resolve, reject)
          return Promise.resolve({ data: data.filter((row) => filters.every(([kind, column, value]) => kind === 'eq' ? row[column] === value : kind === 'is' ? (row[column] ?? null) === value : true)), error: null }).then(resolve, reject)
        },
      }
      return query
    },
    async rpc(name, args) { calls.push({ kind: 'rpc', name, args }); return errors[name] ? { data: null, error: errors[name] } : { data: 'class-created-id', error: null } },
  }
  return { client, calls }
}

test('class creation requires an authenticated teacher and calls only the owner-safe existing RPC', async () => {
  const student = fakeClient({ role: 'student' })
  await assert.rejects(provider.createManagedClass('علوم', '', student.client), (error) => error.kind === 'access-denied')
  assert.equal(student.calls.some((call) => call.kind === 'rpc'), false)

  const teacher = fakeClient()
  const created = await provider.createManagedClass('علوم', 'الصف الأول', teacher.client)
  assert.equal(created.id, 'class-created-id')
  assert.match(created.joinCode, /^[A-Fa-f0-9]{32}$/)
  const rpc = teacher.calls.find((call) => call.kind === 'rpc')
  assert.equal(rpc.name, 'create_class')
  assert.equal(rpc.args.p_name, 'علوم')
  assert.equal('teacher_id' in rpc.args || 'user_id' in rpc.args || 'role' in rpc.args, false)
  assert.equal(teacher.calls.some((call) => call.kind === 'update' || call.kind === 'insert'), false)
})

test('editing and membership decisions use the selected class id and existing protected RPCs', async () => {
  const { client, calls } = fakeClient()
  await provider.editManagedClass('class-owned', 'الاسم الجديد', '', client)
  const update = calls.find((call) => call.kind === 'update')
  assert.equal(update.table, 'classes')
  assert.ok(calls.find((call) => call.kind === 'query' && call.table === 'classes').filters.some(([kind, column, value]) => kind === 'eq' && column === 'id' && value === 'class-owned'))
  await provider.decideClassMembership('enrollment-1', true, client)
  assert.deepEqual(calls.find((call) => call.kind === 'rpc'), { kind: 'rpc', name: 'review_class_join_request', args: { p_enrollment_id: 'enrollment-1', p_approve: true } })
  await provider.removeClassMembership('enrollment-1', client)
  assert.deepEqual(calls.filter((call) => call.kind === 'rpc')[1], { kind: 'rpc', name: 'remove_class_student', args: { p_enrollment_id: 'enrollment-1' } })
})

test('class edits surface server RLS denial instead of treating a forbidden write as success', async () => {
  const denied = fakeClient({ errors: { classes: { code: '42501', status: 403 } } })
  await assert.rejects(provider.editManagedClass('another-teachers-class', 'تغيير', '', denied.client), (error) => error.kind === 'access-denied')
})
