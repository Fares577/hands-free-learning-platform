import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'

const directory = fileURLToPath(new URL('.', import.meta.url))
const suffix = `${process.pid}`
const modulePath = resolve(directory, `.student-courses-provider-${suffix}.mjs`)
const authStubPath = resolve(directory, `.student-courses-auth-${suffix}.mjs`)
const source = readFileSync(resolve(directory, '../src/data/studentCoursesProvider.ts'), 'utf8')
const compiled = ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 })
  .replace("'../auth/supabaseClient'", `'./.student-courses-auth-${suffix}.mjs'`)

await writeFile(modulePath, compiled, 'utf8')
await writeFile(authStubPath, 'export function getSupabaseAuthClient() { throw new Error("unexpected default client") }\n', 'utf8')
const { joinClassByCode, loadStudentCourses, loadStudentCourseProgress, respondToClassInvitation, StudentCoursesError } = await import(pathToFileURL(modulePath).href)

after(async () => {
  await Promise.all([rm(modulePath, { force: true }), rm(authStubPath, { force: true })])
})

function fakeClient({ userId = 'student-a', roles = [{ user_id: 'student-a', role: 'student', revoked_at: null }], enrollments = [], publicCourses = [], assignments = [], modules = [], lessons = [], completions = [], errors = {}, rpcErrors = {} } = {}) {
  const calls = []
  const client = {
    auth: { getUser: async () => ({ data: { user: userId ? { id: userId } : null }, error: null }) },
    from(table) {
      const filters = []
      const call = { table, select: '', filters }
      calls.push(call)
      const query = {
        select(value) { call.select = value; return query },
        eq(column, value) { filters.push(['eq', column, value]); return query },
        is(column, value) { filters.push(['is', column, value]); return query },
        in(column, value) { filters.push(['in', column, value]); return query },
        order() { return query },
        then(resolveResult, rejectResult) {
          if (errors[table]) return Promise.resolve({ data: null, error: errors[table] }).then(resolveResult, rejectResult)
          const eq = (column) => filters.find(([kind, key]) => kind === 'eq' && key === column)?.[2]
          const inValues = (column) => filters.find(([kind, key]) => kind === 'in' && key === column)?.[2] ?? []
          let data = []
          if (table === 'user_roles') data = roles.filter((row) => row.user_id === eq('user_id') && row.role === eq('role') && row.revoked_at === null)
          if (table === 'class_enrollments') data = enrollments.filter((row) => row.student_id === eq('student_id') && row.status === eq('status'))
          if (table === 'course_versions') data = publicCourses.filter((row) => row.status === eq('status') && row.courses?.scope === eq('courses.scope'))
          if (table === 'class_courses') data = assignments.filter((row) => inValues('class_id').includes(row.class_id) && row.unassigned_at === null && row.course_version?.status === eq('course_version.status'))
          if (table === 'course_modules') data = modules.filter((row) => inValues('course_version_id').includes(row.course_version_id))
          if (table === 'lessons') data = lessons.filter((row) => inValues('course_version_id').includes(row.course_version_id) && row.archived_at == null)
          if (table === 'lesson_completions') data = completions.filter((row) => row.student_id === eq('student_id') && inValues('course_version_id').includes(row.course_version_id))
          return Promise.resolve({ data, error: null }).then(resolveResult, rejectResult)
        },
      }
      return query
    },
    async rpc(name, args) {
      calls.push({ kind: 'rpc', name, args })
      return { data: null, error: rpcErrors[name] ?? null }
    },
  }
  return { client, calls }
}

const version = (id, status = 'published', courseId = `course-${id}`) => ({
  id, course_id: courseId, title: `مقرر ${id}`, description: 'وصف', icon_key: 'book', status, published_at: status === 'published' ? '2026-01-01T00:00:00Z' : null,
})

test('loads only published public courses and active class assignments through the authenticated client', async () => {
  const { client, calls } = fakeClient({
    enrollments: [{ student_id: 'student-a', class_id: 'class-a', status: 'active' }],
    publicCourses: [{ ...version('public-v1'), courses: { scope: 'public' } }, { ...version('draft-v1', 'draft'), courses: { scope: 'public' } }],
    assignments: [
      { class_id: 'class-a', unassigned_at: null, course_version: version('class-v1') },
      { class_id: 'class-a', unassigned_at: null, course_version: version('draft-class-v1', 'draft') },
    ],
  })

  const result = await loadStudentCourses(client)
  assert.equal(result.status, 'success')
  assert.deepEqual(result.courses.map((course) => course.id), ['class-v1', 'public-v1'])
  assert.ok(calls.find((call) => call.table === 'class_enrollments').filters.some(([kind, column, value]) => kind === 'eq' && column === 'student_id' && value === 'student-a'))
  assert.ok(calls.find((call) => call.table === 'class_enrollments').filters.some(([kind, column, value]) => kind === 'eq' && column === 'status' && value === 'active'))
  assert.ok(calls.find((call) => call.table === 'course_versions').filters.some(([kind, column, value]) => kind === 'eq' && column === 'status' && value === 'published'))
  assert.ok(calls.find((call) => call.table === 'class_courses').filters.some(([kind, column]) => kind === 'is' && column === 'unassigned_at'))
})

test('returns the explicit empty state when no published course is available', async () => {
  const { client } = fakeClient({ enrollments: [{ student_id: 'student-a', class_id: 'class-a', status: 'active' }] })
  assert.deepEqual(await loadStudentCourses(client), { status: 'empty', courses: [] })
})

test('maps connectivity failures to a safe unavailable error', async () => {
  const { client } = fakeClient({ errors: { course_versions: { status: 503, code: 'FETCH_ERROR' } } })
  await assert.rejects(loadStudentCourses(client), (error) => error instanceof StudentCoursesError && error.kind === 'unavailable')
})

test('maps RLS denial to access denied without falling back to demo data', async () => {
  const { client } = fakeClient({ errors: { class_enrollments: { status: 403, code: '42501' } } })
  await assert.rejects(loadStudentCourses(client), (error) => error instanceof StudentCoursesError && error.kind === 'access-denied')
})

test('scopes enrollment lookup to the current user and cannot mix another student class', async () => {
  const enrollments = [
    { student_id: 'student-a', class_id: 'class-a', status: 'active' },
    { student_id: 'student-b', class_id: 'class-b', status: 'active' },
  ]
  const assignments = [
    { class_id: 'class-a', unassigned_at: null, course_version: version('course-a') },
    { class_id: 'class-b', unassigned_at: null, course_version: version('course-b') },
  ]
  const studentA = fakeClient({ userId: 'student-a', enrollments, assignments })
  const studentB = fakeClient({ userId: 'student-b', enrollments, assignments })

  const resultA = await loadStudentCourses(studentA.client)
  const resultB = await loadStudentCourses(studentB.client)
  assert.deepEqual(resultA.courses.map((course) => course.id), ['course-a'])
  assert.deepEqual(resultB.courses.map((course) => course.id), ['course-b'])
})

test('treats a missing authenticated user as access denied', async () => {
  const { client } = fakeClient({ userId: null })
  await assert.rejects(loadStudentCourses(client), (error) => error instanceof StudentCoursesError && error.kind === 'access-denied')
})

test('student class membership uses the authenticated student role and existing join and invitation RPCs', async () => {
  const { client, calls } = fakeClient()
  await joinClassByCode(' abcdEFGH1234 ', client)
  await respondToClassInvitation('invitation-1', true, client)
  await respondToClassInvitation('invitation-2', false, client)
  assert.deepEqual(calls.filter((call) => call.kind === 'rpc'), [
    { kind: 'rpc', name: 'request_class_join', args: { p_join_code: 'abcdEFGH1234' } },
    { kind: 'rpc', name: 'respond_to_class_invitation', args: { p_invitation_id: 'invitation-1', p_accept: true } },
    { kind: 'rpc', name: 'respond_to_class_invitation', args: { p_invitation_id: 'invitation-2', p_accept: false } },
  ])

  const teacher = fakeClient({ roles: [{ user_id: 'student-a', role: 'teacher', revoked_at: null }] })
  await assert.rejects(joinClassByCode('abcdEFGH1234', teacher.client), (error) => error instanceof StudentCoursesError && error.kind === 'access-denied')
  assert.equal(teacher.calls.some((call) => call.kind === 'rpc'), false)
  await assert.rejects(joinClassByCode('short', client), (error) => error instanceof StudentCoursesError && error.kind === 'unavailable')
})

test('class invitation responses require a signed-in student and surface server authorization failures', async () => {
  const anonymous = fakeClient({ userId: null })
  await assert.rejects(respondToClassInvitation('invitation-1', true, anonymous.client), (error) => error instanceof StudentCoursesError && error.kind === 'access-denied')
  assert.equal(anonymous.calls.some((call) => call.kind === 'rpc'), false)

  const denied = fakeClient({ rpcErrors: { respond_to_class_invitation: { status: 403, code: '42501' } } })
  await assert.rejects(respondToClassInvitation('invitation-owned-by-another-student', true, denied.client), (error) => error instanceof StudentCoursesError && error.kind === 'access-denied')
})

test('builds progress summaries in module and lesson order and returns the next incomplete lesson', async () => {
  const { client, calls } = fakeClient({
    modules: [{ id: 'module-2', course_version_id: 'course-v1', position: 2 }, { id: 'module-1', course_version_id: 'course-v1', position: 1 }],
    lessons: [
      { id: 'lesson-3', course_version_id: 'course-v1', module_id: 'module-2', title: 'الدرس الثالث', position: 1 },
      { id: 'lesson-2', course_version_id: 'course-v1', module_id: 'module-1', title: 'الدرس الثاني', position: 2 },
      { id: 'lesson-1', course_version_id: 'course-v1', module_id: 'module-1', title: 'الدرس الأول', position: 1 },
    ],
    completions: [
      { student_id: 'student-a', course_version_id: 'course-v1', lesson_id: 'lesson-1' },
      { student_id: 'student-a', course_version_id: 'course-v1', lesson_id: 'lesson-3' },
      { student_id: 'student-other', course_version_id: 'course-v1', lesson_id: 'lesson-2' },
    ],
  })
  const result = await loadStudentCourseProgress([
    { id: 'course-v1', courseId: 'course-1', title: 'مقرر', description: '', iconKey: null, source: 'public' },
    { id: 'course-empty', courseId: 'course-2', title: 'مقرر بلا دروس', description: '', iconKey: null, source: 'class' },
  ], client)
  assert.deepEqual(result['course-v1'], { courseVersionId: 'course-v1', totalLessons: 3, completedLessons: 2, percent: 67, nextLessonId: 'lesson-2', nextLessonTitle: 'الدرس الثاني' })
  assert.deepEqual(result['course-empty'], { courseVersionId: 'course-empty', totalLessons: 0, completedLessons: 0, percent: 0, nextLessonId: null, nextLessonTitle: null })
  assert.ok(calls.find((call) => call.table === 'lesson_completions').filters.some(([kind, column, value]) => kind === 'eq' && column === 'student_id' && value === 'student-a'))
})

test('does not expose course progress after lesson RLS denies the current student', async () => {
  const { client } = fakeClient({ errors: { lessons: { status: 403, code: '42501' } } })
  await assert.rejects(loadStudentCourseProgress([
    { id: 'course-v1', courseId: 'course-1', title: 'مقرر', description: '', iconKey: null, source: 'public' },
  ], client), (error) => error instanceof StudentCoursesError && error.kind === 'access-denied')
})
