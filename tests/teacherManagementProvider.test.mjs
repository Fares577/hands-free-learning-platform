import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'

const directory = fileURLToPath(new URL('.', import.meta.url))
const suffix = `${process.pid}`
const modulePath = resolve(directory, `.teacher-provider-${suffix}.mjs`)
const authStubPath = resolve(directory, `.teacher-auth-${suffix}.mjs`)
const compiled = ts.transpile(readFileSync(resolve(directory, '../src/data/teacherManagementProvider.ts'), 'utf8'), { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 })
  .replace("'../auth/supabaseClient'", `'./.teacher-auth-${suffix}.mjs'`)
await writeFile(modulePath, compiled, 'utf8')
await writeFile(authStubPath, 'export function getSupabaseAuthClient() { throw new Error("unexpected default client") }\n', 'utf8')
const provider = await import(pathToFileURL(modulePath).href)
after(async () => Promise.all([rm(modulePath, { force: true }), rm(authStubPath, { force: true })]))

const version = { id: 'version-1', courseId: 'course-1', versionNumber: 1, title: 'Draft', description: '', status: 'draft', publishedAt: null }

function fakeClient({ userId = 'teacher-current', aal = 'aal1', errors = {} } = {}) {
  const calls = []
  const data = {
    courses: [{ id: 'course-1', owner_teacher_id: 'teacher-current', slug: 'course-one', scope: 'public', archived_at: null }, { id: 'course-other', owner_teacher_id: 'someone-else', slug: 'private-course', scope: 'public', archived_at: null }],
    course_versions: [{ id: version.id, course_id: version.courseId, version_number: 1, title: 'Draft', description: '', status: 'draft', published_at: null }],
    assessments: [], course_modules: [], lessons: [], lesson_contents: [], assessment_versions: [], assessment_questions: [], assessment_options: [],
  }
  const client = {
    auth: { getUser: async () => ({ data: { user: userId ? { id: userId } : null }, error: null }), mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: aal }, error: null }) } },
    from(table) {
      let inserted = null; let updating = null; const filters = []
      const query = {
        select(fields) { calls.push({ kind: 'select', table, fields }); return query },
        eq(column, value) { filters.push(['eq', column, value]); return query },
        is(column, value) { filters.push(['is', column, value]); return query },
        in(column, values) { filters.push(['in', column, values]); return query },
        order() { return query }, limit() { return query },
        insert(value) { inserted = value; calls.push({ kind: 'insert', table, value }); return query },
        update(value) { updating = value; calls.push({ kind: 'update', table, value }); return query },
        single() { return Promise.resolve(resolveData()).then((result) => ({ data: Array.isArray(result.data) ? result.data[0] : result.data, error: result.error })) },
        maybeSingle() { return Promise.resolve(resolveData()).then((result) => ({ data: Array.isArray(result.data) ? result.data[0] ?? null : result.data, error: result.error })) },
        then(resolve, reject) { return Promise.resolve(resolveData()).then(resolve, reject) },
      }
      function resolveData() {
        calls.push({ kind: 'query', table, filters })
        if (errors[table]) return { data: null, error: errors[table] }
        if (inserted) {
          const values = Array.isArray(inserted) ? inserted : [inserted]
          const result = values.map((value, index) => ({ id: `${table}-${index + 1}`, ...value, position: value.position ?? index + 1 }))
          data[table].push(...result)
          return { data: result, error: null }
        }
        if (updating) return { data: null, error: null }
        const rows = (data[table] ?? []).filter((row) => filters.every(([kind, column, value]) => {
          const actual = column.split('.').reduce((current, key) => current?.[key], row)
          return kind === 'eq' ? actual === value : kind === 'is' ? (actual ?? null) === value : kind === 'in' ? value.includes(actual) : true
        }))
        return { data: rows, error: null }
      }
      return query
    },
    async rpc(name, args) { calls.push({ kind: 'rpc', name, args }); return errors[name] ? { data: null, error: errors[name] } : { data: null, error: null } },
  }
  return { client, calls, data }
}

test('lists only courses owned by the current teacher and their versions', async () => {
  const { client, calls } = fakeClient()
  const courses = await provider.loadManagedCourses(client)
  assert.equal(courses.length, 1)
  assert.equal(courses[0].id, 'course-1')
  assert.equal(courses[0].versions[0].status, 'draft')
  assert.ok(calls.some((call) => call.kind === 'query' && call.table === 'courses'))
})

test('creates course and first course version as drafts only', async () => {
  const { client, calls } = fakeClient({ userId: 'teacher-current' })
  await provider.createDraftCourse('new-course', 'عنوان', 'وصف', client)
  assert.equal(calls.find((call) => call.kind === 'insert' && call.table === 'courses').value.scope, 'public')
  assert.equal(calls.find((call) => call.kind === 'insert' && call.table === 'course_versions').value.status, 'draft')
  assert.equal(calls.some((call) => call.kind === 'rpc' && call.name.includes('publish')), false)
})

test('teacher review submission calls the existing review workflow only for draft versions', async () => {
  const { client, calls } = fakeClient()
  await provider.submitTeacherCourseForReview(version, client)
  assert.deepEqual(calls.find((call) => call.kind === 'rpc'), { kind: 'rpc', name: 'submit_course_version_for_review', args: { p_version_id: version.id } })
  await assert.rejects(provider.submitTeacherCourseForReview({ ...version, status: 'published' }, client), (error) => error.kind === 'not-draft')
})

test('creates a new assessment draft under a published course and rejects frozen course states', async () => {
  const { client, calls, data } = fakeClient()
  const publishedVersion = { ...version, status: 'published' }
  await provider.createDraftAssessment(publishedVersion, 'New assessment', 'Instructions', 20, client)

  assert.equal(data.assessments.length, 1)
  assert.deepEqual(calls.find((call) => call.kind === 'insert' && call.table === 'assessments').value, {
    course_id: version.courseId, course_version_id: version.id, created_by: 'teacher-current',
  })
  assert.equal(calls.find((call) => call.kind === 'insert' && call.table === 'assessment_versions').value.status, 'draft')
  assert.equal(data.assessment_versions.length, 1)
  assert.equal(data.assessment_versions[0].assessment_id, data.assessments[0].id)

  for (const status of ['submitted', 'approved', 'rejected', 'retired']) {
    const previousInsertCount = calls.filter((call) => call.kind === 'insert').length
    await assert.rejects(
      provider.createDraftAssessment({ ...version, status }, 'Blocked assessment', '', 20, client),
      (error) => error.kind === 'not-draft',
    )
    assert.equal(calls.filter((call) => call.kind === 'insert').length, previousInsertCount, `${status} parent causes no insert`)
  }
})

test('draft assessment question persists options then delegates answer key to RPC', async () => {
  const { client, calls } = fakeClient()
  client.from = (table) => {
    const instance = fakeClient(); const query = instance.client.from(table)
    if (table === 'assessment_versions') { query.single = () => Promise.resolve({ data: { id: 'assessment-version-1', status: 'draft' }, error: null }); query.maybeSingle = query.single }
    return query
  }
  client.rpc = async (name, args) => { calls.push({ kind: 'rpc', name, args }); return { data: null, error: null } }
  await provider.addDraftAssessmentQuestion('assessment-version-1', { type: 'multiple_choice', prompt: 'Question', points: 1, options: ['A', 'B'], correctOptionIndex: 1 }, client)
  assert.equal(calls.some((call) => call.kind === 'rpc' && call.name === 'set_assessment_answer_key'), true)
})

