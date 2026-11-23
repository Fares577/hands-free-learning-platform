import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'

const directory = fileURLToPath(new URL('.', import.meta.url))
const suffix = `${process.pid}`
const modulePath = resolve(directory, `.student-lessons-provider-${suffix}.mjs`)
const authStubPath = resolve(directory, `.student-lessons-auth-${suffix}.mjs`)
const source = readFileSync(resolve(directory, '../src/data/studentLessonsProvider.ts'), 'utf8')
const compiled = ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 })
  .replace("'../auth/supabaseClient'", `'./.student-lessons-auth-${suffix}.mjs'`)

await writeFile(modulePath, compiled, 'utf8')
await writeFile(authStubPath, 'export function getSupabaseAuthClient() { throw new Error("unexpected default client") }\n', 'utf8')
const { loadStudentCourseLessons, completeStudentLesson, StudentLessonsError } = await import(pathToFileURL(modulePath).href)

after(async () => {
  await Promise.all([rm(modulePath, { force: true }), rm(authStubPath, { force: true })])
})

const ids = {
  course: '22222222-2222-4222-8222-222222222222',
  version: '11111111-1111-4111-8111-111111111111',
  module: '33333333-3333-4333-8333-333333333333',
  lesson: '44444444-4444-4444-8444-444444444444',
  lesson2: '55555555-5555-4555-8555-555555555555',
}
const studentCourse = { id: ids.version, courseId: ids.course, title: 'مقرر حي', description: 'وصف', iconKey: null, source: 'public' }

function fakeClient({ noLessons = false, errors = {}, completed = [], userId = 'student-current' } = {}) {
  const calls = []
  const data = {
    course_versions: [{ id: ids.version, course_id: ids.course, title: 'مقرر حي', description: 'وصف', icon_key: null, status: 'published' }],
    course_modules: [{ id: ids.module, course_version_id: ids.version, title: 'الوحدة الأولى', description: 'مقدمة', position: 1 }],
    lessons: noLessons ? [] : [
      { id: ids.lesson, course_version_id: ids.version, module_id: ids.module, title: 'الدرس الأول', description: 'وصف الدرس', duration_minutes: 8, lesson_mode: 'reading', content_type: 'text', position: 1 },
      { id: ids.lesson2, course_version_id: ids.version, module_id: ids.module, title: 'الدرس الثاني', description: 'الوصف الثاني', duration_minutes: 10, lesson_mode: 'practice', content_type: 'text', position: 2 },
    ],
    lesson_contents: [
      { id: 'block-b', lesson_id: ids.lesson, block_position: 2, content_type: 'text', body: 'الفقرة الثانية' },
      { id: 'block-a', lesson_id: ids.lesson, block_position: 1, content_type: 'text', body: 'الفقرة الأولى' },
    ],
    lesson_attachments: [{ id: 'attachment-1', lesson_id: ids.lesson, bucket_id: 'lesson-documents', object_path: `${ids.course}/${ids.version}/${ids.lesson}/guide.pdf`, display_name: 'الدليل.pdf', mime_type: 'application/pdf', content_type: 'pdf', size_bytes: 2048 }],
    lesson_completions: completed.map((lesson_id) => ({ lesson_id, completed_at: '2026-11-11T10:00:00Z', student_id: userId, course_version_id: ids.version })),
    student_progress: [],
  }
  const client = {
    auth: { getUser: async () => ({ data: { user: userId ? { id: userId } : null }, error: null }) },
    storage: { from: (bucket) => ({ createSignedUrl: async (path) => {
      calls.push({ kind: 'signed-url', bucket, path })
      return { data: { signedUrl: `https://signed.invalid/${bucket}/${path}` }, error: null }
    } }) },
    from(table) {
      const filters = []
      const query = {
        select(value) { calls.push({ kind: 'select', table, value }); return query },
        eq(column, value) { filters.push(['eq', column, value]); return query },
        is(column, value) { filters.push(['is', column, value]); return query },
        in(column, value) { filters.push(['in', column, value]); return query },
        order(column) { calls.push({ kind: 'order', table, column }); return query },
        maybeSingle() { const result = resolveQuery(); return Promise.resolve({ ...result, data: Array.isArray(result.data) ? (result.data[0] ?? null) : result.data }) },
        then(resolve, reject) { return Promise.resolve(resolveQuery()).then(resolve, reject) },
      }
      function resolveQuery() {
        calls.push({ kind: 'query', table, filters: [...filters] })
        if (errors[table]) return { data: null, error: errors[table] }
        const matches = (row) => filters.every(([kind, column, value]) => {
          if (kind === 'eq') return row[column] === value
          if (kind === 'is') return (row[column] ?? null) === value
          if (kind === 'in') return value.includes(row[column])
          return true
        })
        let rows = (data[table] ?? []).filter(matches)
        if (table === 'lessons') rows = rows.filter((row) => row.archived_at == null)
        if (table === 'lesson_completions') rows = rows.filter((row) => row.student_id === userId)
        if (table === 'student_progress') rows = data.lesson_completions.filter((row) => row.student_id === userId && row.course_version_id === ids.version)
          .length ? [{ completed_lessons: data.lesson_completions.filter((row) => row.student_id === userId && row.course_version_id === ids.version).length, last_activity_at: '2026-11-11T10:00:00Z' }] : []
        return { data: filters.length && rows.length === 0 && (table === 'course_versions' || (table === 'lessons' && calls.some((call) => call.kind === 'select' && call.table === table && call.value === 'id'))) ? null : rows, error: null }
      }
      return query
    },
    async rpc(name, args) {
      calls.push({ kind: 'rpc', name, args })
      if (errors.rpc) return { data: null, error: errors.rpc }
      if (data.lesson_completions.some((row) => row.lesson_id === args.p_lesson_id && row.student_id === userId)) return { data: false, error: null }
      data.lesson_completions.push({ lesson_id: args.p_lesson_id, completed_at: '2026-11-11T11:00:00Z', student_id: userId, course_version_id: ids.version })
      return { data: true, error: null }
    },
  }
  return { client, calls, data }
}

test('loads published modules, ordered lesson content, signed attachments, and own progress', async () => {
  const { client, calls } = fakeClient({ completed: [ids.lesson2] })
  const result = await loadStudentCourseLessons(studentCourse, client)
  assert.equal(result.status, 'success')
  assert.equal(result.data.percent, 50)
  assert.equal(result.data.completedLessons, 1)
  assert.deepEqual(result.data.modules[0].lessons[0].contents.map((block) => block.body), ['الفقرة الأولى', 'الفقرة الثانية'])
  assert.equal(result.data.modules[0].lessons[0].attachments[0].url.startsWith('https://signed.invalid/'), true)
  assert.ok(calls.some((call) => call.kind === 'query' && call.table === 'student_progress' && call.filters.some((filter) => filter[1] === 'student_id' && filter[2] === 'student-current')))
})

test('returns empty when an accessible published course has no lessons', async () => {
  const { client } = fakeClient({ noLessons: true })
  const result = await loadStudentCourseLessons(studentCourse, client)
  assert.equal(result.status, 'empty')
  assert.equal(result.data.percent, 0)
})

test('maps RLS rejection to access denied', async () => {
  const { client } = fakeClient({ errors: { course_versions: { code: '42501', status: 403 } } })
  await assert.rejects(loadStudentCourseLessons(studentCourse, client), (error) => error instanceof StudentLessonsError && error.kind === 'access-denied')
})

test('maps a lesson query outage to unavailable', async () => {
  const { client } = fakeClient({ errors: { lessons: { code: 'FETCH_ERROR', status: 503 } } })
  await assert.rejects(loadStudentCourseLessons(studentCourse, client), (error) => error instanceof StudentLessonsError && error.kind === 'unavailable')
})

test('calls complete_lesson with the verified lesson id and current session', async () => {
  const { client, calls } = fakeClient()
  const result = await completeStudentLesson(ids.version, ids.lesson, client)
  assert.deepEqual(result, { status: 'completed' })
  assert.deepEqual(calls.find((call) => call.kind === 'rpc'), { kind: 'rpc', name: 'complete_lesson', args: { p_lesson_id: ids.lesson } })
})

test('does not call complete_lesson again for an existing student completion', async () => {
  const { client, calls } = fakeClient({ completed: [ids.lesson] })
  const result = await completeStudentLesson(ids.version, ids.lesson, client)
  assert.deepEqual(result, { status: 'already-complete' })
  assert.equal(calls.some((call) => call.kind === 'rpc'), false)
})

test('refreshing completion rows updates the lesson and course percentage', async () => {
  const { client } = fakeClient()
  const before = await loadStudentCourseLessons(studentCourse, client)
  assert.equal(before.data.percent, 0)
  await completeStudentLesson(ids.version, ids.lesson, client)
  const after = await loadStudentCourseLessons(studentCourse, client)
  assert.equal(after.data.modules[0].lessons[0].completed, true)
  assert.equal(after.data.percent, 50)
})
