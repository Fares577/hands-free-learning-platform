import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'

const directory = fileURLToPath(new URL('.', import.meta.url))
const suffix = `${process.pid}`
const modulePath = resolve(directory, `.admin-review-provider-${suffix}.mjs`)
const authStubPath = resolve(directory, `.admin-review-auth-${suffix}.mjs`)
const compiled = ts.transpile(readFileSync(resolve(directory, '../src/data/adminReviewProvider.ts'), 'utf8'), { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 })
  .replace("'../auth/supabaseClient'", `'./.admin-review-auth-${suffix}.mjs'`)
await writeFile(modulePath, compiled, 'utf8')
await writeFile(authStubPath, 'export function getSupabaseAuthClient() { throw new Error("unexpected default client") }\n', 'utf8')
const provider = await import(pathToFileURL(modulePath).href)
after(async () => Promise.all([rm(modulePath, { force: true }), rm(authStubPath, { force: true })]))

function fakeClient({ aal = 'aal2', role = 'administrator', errors = {}, profiles = [], roleRows } = {}) {
  const calls = []
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'admin-current' } }, error: null }), mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: aal }, error: null }) } },
    from(table) {
      const filters = []; const query = {
        select(_columns, options) { query.countRequested = options?.count === 'exact'; return query }, eq(column, value) { filters.push(['eq', column, value]); return query }, is(column, value) { filters.push(['is', column, value]); return query },
        in(column, values) { filters.push(['in', column, values]); return query }, order() { return query },
        range(start, end) { query.rangeValue = [start, end]; return query },
        then(resolve, reject) {
          calls.push({ kind: 'select', table, filters })
          if (errors[table]) return Promise.resolve({ data: null, error: errors[table] }).then(resolve, reject)
          const data = table === 'profiles' ? profiles : table === 'user_roles' ? roleRows ?? (role === 'administrator' ? [{ role, user_id: 'admin-current', granted_at: '2026-01-01', revoked_at: null }] : []) : []
          const filtered = data.filter((row) => filters.every(([kind, column, value]) => kind === 'eq' ? row[column] === value : kind === 'is' ? (row[column] ?? null) === value : kind === 'in' ? value.includes(row[column]) : true))
          const paged = query.rangeValue ? filtered.slice(query.rangeValue[0], query.rangeValue[1] + 1) : filtered
          return Promise.resolve({ data: paged, count: table === 'profiles' && query.countRequested ? filtered.length : null, error: null }).then(resolve, reject)
        },
      }
      return query
    },
    async rpc(name, args) { calls.push({ kind: 'rpc', name, args }); return errors[name] ? { data: null, error: errors[name] } : { data: null, error: null } },
  }
  return { client, calls }
}

const pendingItem = { reviewId: 'review-1', versionId: 'version-1', courseId: 'course-1', slug: 'course', scope: 'public', title: 'Course', description: '', versionNumber: 2, versionStatus: 'submitted', reviewStatus: 'pending', note: null, createdAt: '2026-11-11' }

test('requires the live AAL2 level before any review RPC', async () => {
  const { client, calls } = fakeClient({ aal: 'aal1' })
  await assert.rejects(provider.decideCourseReview(pendingItem.versionId, true, '', client), (error) => error.kind === 'aal2-required')
  assert.equal(calls.some((call) => call.kind === 'rpc'), false)
})

test('checks administrator role and AAL2 before reading queue data', async () => {
  const nonAdmin = fakeClient({ role: 'student' })
  await assert.rejects(provider.loadAdminReviewQueue(nonAdmin.client), (error) => error.kind === 'access-denied')
  assert.equal(nonAdmin.calls.some((call) => call.table === 'content_reviews'), false)
  const admin = fakeClient()
  await provider.assertAdministratorAal2(admin.client)
  assert.equal(admin.calls.some((call) => call.table === 'user_roles'), true)
})

test('rejects revoked or other-user administrator roles and blocks detail reads until live AAL2', async () => {
  for (const roleRow of [
    { role: 'administrator', user_id: 'admin-current', granted_at: '2026-01-01', revoked_at: '2026-02-01' },
    { role: 'administrator', user_id: 'another-user', granted_at: '2026-01-01', revoked_at: null },
  ]) {
    const denied = fakeClient({ roleRows: [roleRow] })
    await assert.rejects(provider.loadAdminReviewQueue(denied.client), (error) => error.kind === 'access-denied')
    assert.equal(denied.calls.some((call) => call.table === 'content_reviews'), false)
    assert.deepEqual(denied.calls.find((call) => call.table === 'user_roles').filters, [
      ['eq', 'user_id', 'admin-current'], ['eq', 'role', 'administrator'], ['is', 'revoked_at', null],
    ])
  }

  const lowAssurance = fakeClient({ aal: 'aal1' })
  await assert.rejects(provider.loadReviewDetails(pendingItem, lowAssurance.client), (error) => error.kind === 'aal2-required')
  assert.equal(lowAssurance.calls.some((call) => call.table === 'course_modules' || call.table === 'lessons'), false)
  assert.equal(lowAssurance.calls.some((call) => call.table === 'user_roles'), false)
})

test('sends approval and rejection reason through the existing review RPC', async () => {
  const { client, calls } = fakeClient()
  await provider.decideCourseReview(pendingItem.versionId, false, 'راجع المحتوى', client)
  assert.deepEqual(calls.find((call) => call.kind === 'rpc'), { kind: 'rpc', name: 'review_course_version', args: { p_version_id: pendingItem.versionId, p_approve: false, p_note: 'راجع المحتوى' } })
  await assert.rejects(provider.decideCourseReview(pendingItem.versionId, false, '', client), (error) => error.kind === 'invalid')
})

test('only attempts to publish an approved public version through the existing RPC', async () => {
  const { client, calls } = fakeClient()
  await assert.rejects(provider.publishApprovedCourse({ ...pendingItem, versionStatus: 'submitted', reviewStatus: 'pending' }, client), (error) => error.kind === 'invalid')
  await provider.publishApprovedCourse({ ...pendingItem, versionStatus: 'approved', reviewStatus: 'approved' }, client)
  assert.deepEqual(calls.find((call) => call.kind === 'rpc'), { kind: 'rpc', name: 'publish_course_version', args: { p_version_id: pendingItem.versionId } })
})

test('teacher application decisions require live AAL2 and use the existing atomic review RPC', async () => {
  const lowAssurance = fakeClient({ aal: 'aal1' })
  await assert.rejects(provider.decideTeacherApplication('application-1', true, '', lowAssurance.client), (error) => error.kind === 'aal2-required')
  assert.equal(lowAssurance.calls.some((call) => call.kind === 'rpc'), false)
  const { client, calls } = fakeClient()
  await provider.decideTeacherApplication('application-1', true, '', client)
  assert.deepEqual(calls.find((call) => call.kind === 'rpc'), { kind: 'rpc', name: 'review_teacher_application', args: { p_id: 'application-1', p_approve: true, p_note: null } })
  await provider.decideTeacherApplication('application-2', false, 'راجع المؤهل', client)
  assert.deepEqual(calls.filter((call) => call.kind === 'rpc')[1], { kind: 'rpc', name: 'review_teacher_application', args: { p_id: 'application-2', p_approve: false, p_note: 'راجع المؤهل' } })
})

test('teacher application rejection requires a note and duplicate decisions map to invalid state', async () => {
  const { client } = fakeClient()
  await assert.rejects(provider.decideTeacherApplication('application-1', false, '', client), (error) => error.kind === 'invalid')
  const duplicate = fakeClient({ errors: { review_teacher_application: { code: '22023' } } })
  await assert.rejects(provider.decideTeacherApplication('application-1', true, '', duplicate.client), (error) => error.kind === 'invalid')
})

test('loads paged profiles with only active roles after the administrator check', async () => {
  const { client, calls } = fakeClient({
    profiles: [{ id: 'user-1', display_name: 'ليلى', created_at: '2026-02-01' }, { id: 'user-2', display_name: 'علي', created_at: '2026-01-01' }],
    roleRows: [
      { user_id: 'admin-current', role: 'administrator', granted_at: '2026-01-01', revoked_at: null },
      { user_id: 'user-1', role: 'teacher', granted_at: '2026-02-02', revoked_at: null },
      { user_id: 'user-2', role: 'student', granted_at: '2026-01-02', revoked_at: '2026-01-03' },
    ],
  })
  const result = await provider.loadAdminUsers(0, 25, client)
  assert.equal(result.total, 2)
  assert.equal(result.currentUserId, 'admin-current')
  assert.deepEqual(result.users.map(({ id, activeRole }) => [id, activeRole]), [['user-1', 'teacher'], ['user-2', null]])
  assert.equal(calls.find((call) => call.table === 'profiles').filters.length, 0)
  assert.deepEqual(calls.filter((call) => call.table === 'user_roles').at(-1).filters, [['in', 'user_id', ['user-1', 'user-2']], ['is', 'revoked_at', null]])
})

test('routes account role changes through the existing audited RPC and requires a reason', async () => {
  const { client, calls } = fakeClient()
  await provider.changeAdminUserRole('user-1', 'student', true, 'تفعيل حساب الطالب', client)
  assert.deepEqual(calls.find((call) => call.kind === 'rpc'), { kind: 'rpc', name: 'change_user_role', args: { p_user_id: 'user-1', p_role: 'student', p_grant: true, p_note: 'تفعيل حساب الطالب' } })
  await assert.rejects(provider.changeAdminUserRole('user-1', 'student', false, ' ', client), (error) => error.kind === 'invalid')
  const lastAdmin = fakeClient({ errors: { change_user_role: { code: '23514' } } })
  await assert.rejects(provider.changeAdminUserRole('admin-current', 'administrator', false, 'handover', lastAdmin.client), (error) => error.kind === 'invalid')
})
