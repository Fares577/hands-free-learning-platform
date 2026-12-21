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

function fakeClient({ userId = 'teacher-current', aal = 'aal1', errors = {}, storageRemoveError = null } = {}) {
  const calls = []
  const data = {
    courses: [{ id: 'course-1', owner_teacher_id: 'teacher-current', slug: 'course-one', scope: 'public', archived_at: null }, { id: 'course-other', owner_teacher_id: 'someone-else', slug: 'private-course', scope: 'public', archived_at: null }],
    course_versions: [{ id: version.id, course_id: version.courseId, version_number: 1, title: 'Draft', description: '', status: 'draft', published_at: null }],
    assessments: [], course_modules: [], lessons: [{ id: 'lesson-1', course_id: 'course-1', course_version_id: version.id }], lesson_contents: [], assessment_versions: [], assessment_questions: [], assessment_options: [], assessment_answer_keys: [],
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
        const rows = (data[table] ?? []).filter((row) => filters.every(([kind, column, value]) => {
          const actual = column.split('.').reduce((current, key) => current?.[key], row)
          return kind === 'eq' ? actual === value : kind === 'is' ? (actual ?? null) === value : kind === 'in' ? value.includes(actual) : true
        }))
        if (updating) {
          rows.forEach((row) => Object.assign(row, updating, { updated_at: `updated-${Date.now()}` }))
          return { data: rows, error: null }
        }
        return { data: rows, error: null }
      }
      return query
    },
    async rpc(name, args) {
      calls.push({ kind: 'rpc', name, args })
      if (errors[name]) return { data: null, error: errors[name] }
      if (name === 'create_draft_assessment') {
        const id = `assessment_versions-${data.assessment_versions.length + 1}`
        const assessmentId = `assessments-${data.assessments.length + 1}`
        data.assessments.push({ id: assessmentId, course_id: version.courseId, course_version_id: args.p_course_version_id, created_by: 'teacher-current' })
        data.assessment_versions.push({ id, assessment_id: assessmentId, version_number: 1, title: args.p_title, description: args.p_description, duration_minutes: args.p_duration_minutes, status: 'draft', updated_at: 'timestamp-1' })
        return { data: id, error: null }
      }
      if (name === 'get_draft_assessment_editor') {
        const assessmentVersion = data.assessment_versions.find((row) => row.id === args.p_version_id && row.status === 'draft')
        if (!assessmentVersion) return { data: null, error: { code: '42501' } }
        return { data: {
          id: assessmentVersion.id, assessment_id: assessmentVersion.assessment_id, version_number: assessmentVersion.version_number,
          title: assessmentVersion.title, description: assessmentVersion.description, duration_minutes: assessmentVersion.duration_minutes,
          status: assessmentVersion.status, updated_at: assessmentVersion.updated_at,
          questions: data.assessment_questions.filter((row) => row.assessment_version_id === assessmentVersion.id).sort((a, b) => a.position - b.position).map((question) => ({
            id: question.id, type: question.question_type, prompt: question.prompt, points: question.points, position: question.position,
            options: data.assessment_options.filter((option) => option.question_id === question.id).map((option) => ({ id: option.id, text: option.option_text })),
            correct_option_id: data.assessment_answer_keys.find((key) => key.question_id === question.id)?.correct_option_id ?? null,
            accepted_answers: data.assessment_answer_keys.find((key) => key.question_id === question.id)?.acceptable_text_answers ?? [],
            explanation: data.assessment_answer_keys.find((key) => key.question_id === question.id)?.explanation ?? '',
          })),
        }, error: null }
      }
      if (name === 'save_draft_assessment_question') {
        const assessmentVersion = data.assessment_versions.find((row) => row.id === args.p_version_id && row.status === 'draft')
        if (!assessmentVersion) return { data: null, error: { code: '42501' } }
        if (assessmentVersion.updated_at !== args.p_expected_updated_at) return { data: null, error: { code: '40001' } }
        let question = args.p_question_id ? data.assessment_questions.find((row) => row.id === args.p_question_id && row.assessment_version_id === args.p_version_id) : null
        if (!question) {
          question = { id: `assessment_questions-${data.assessment_questions.length + 1}`, assessment_version_id: args.p_version_id, position: data.assessment_questions.filter((row) => row.assessment_version_id === args.p_version_id).length + 1 }
          data.assessment_questions.push(question)
        }
        Object.assign(question, { question_type: args.p_question_type, prompt: args.p_prompt, points: args.p_points })
        data.assessment_options = data.assessment_options.filter((row) => row.question_id !== question.id)
        data.assessment_answer_keys = data.assessment_answer_keys.filter((row) => row.question_id !== question.id)
        const optionRows = (args.p_options ?? []).map((option_text, index) => ({ id: `assessment_options-${data.assessment_options.length + index + 1}`, question_id: question.id, option_text, position: index + 1 }))
        data.assessment_options.push(...optionRows)
        data.assessment_answer_keys.push({ question_id: question.id, correct_option_id: args.p_correct_option_index === null ? null : optionRows[args.p_correct_option_index - 1]?.id, acceptable_text_answers: args.p_accepted_text_answers, explanation: args.p_explanation })
        assessmentVersion.updated_at = `timestamp-${Number(assessmentVersion.updated_at.split('-')[1]) + 1}`
        return { data: { question_id: question.id, updated_at: assessmentVersion.updated_at }, error: null }
      }
      if (name === 'delete_draft_assessment_question') {
        const assessmentVersion = data.assessment_versions.find((row) => row.id === args.p_version_id && row.status === 'draft')
        if (!assessmentVersion || assessmentVersion.updated_at !== args.p_expected_updated_at) return { data: null, error: { code: '40001' } }
        data.assessment_questions = data.assessment_questions.filter((row) => row.id !== args.p_question_id)
        data.assessment_options = data.assessment_options.filter((row) => row.question_id !== args.p_question_id)
        data.assessment_answer_keys = data.assessment_answer_keys.filter((row) => row.question_id !== args.p_question_id)
        assessmentVersion.updated_at = `timestamp-${Number(assessmentVersion.updated_at.split('-')[1]) + 1}`
        return { data: { updated_at: assessmentVersion.updated_at }, error: null }
      }
      if (name === 'move_draft_assessment_question') {
        const assessmentVersion = data.assessment_versions.find((row) => row.id === args.p_version_id && row.status === 'draft')
        if (!assessmentVersion || assessmentVersion.updated_at !== args.p_expected_updated_at) return { data: null, error: { code: '40001' } }
        const questions = data.assessment_questions.filter((row) => row.assessment_version_id === args.p_version_id).sort((a, b) => a.position - b.position)
        const index = questions.findIndex((row) => row.id === args.p_question_id)
        const nextIndex = index + (args.p_direction === 'up' ? -1 : 1)
        if (index < 0) return { data: null, error: { code: '42501' } }
        if (questions[nextIndex]) [questions[index].position, questions[nextIndex].position] = [questions[nextIndex].position, questions[index].position]
        assessmentVersion.updated_at = `timestamp-${Number(assessmentVersion.updated_at.split('-')[1]) + 1}`
        return { data: { updated_at: assessmentVersion.updated_at }, error: null }
      }
      if (name === 'publish_assessment_version') {
        const assessmentVersion = data.assessment_versions.find((row) => row.id === args.p_version_id && row.status === 'draft')
        if (!assessmentVersion) return { data: null, error: { code: '42501' } }
        assessmentVersion.status = 'published'
      }
      return { data: null, error: null }
    },
    storage: { from(bucket) { return {
      async upload(path, _file, options) { calls.push({ kind: 'storage-upload', bucket, path, options }); return { data: { path }, error: null } },
      async remove(paths) { calls.push({ kind: 'storage-remove', bucket, paths }); return { data: null, error: storageRemoveError } },
    } } },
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

test('teacher can build a draft course through lesson content and submit that draft for review', async () => {
  const { client, calls, data } = fakeClient()
  await provider.createDraftCourse('algebra-basics', 'مبادئ الجبر', 'مقدمة قصيرة', client)
  const draft = { ...version, id: 'course_versions-1', courseId: 'courses-1' }
  await provider.createDraftModule(draft, 'المعادلات', '', client)
  const moduleId = 'course_modules-1'
  const lessonId = await provider.createDraftLesson(draft, moduleId, 'حل معادلة', '', client)
  await provider.saveDraftLessonContent(draft, lessonId, 'حل معادلة', '', 'اعزل المتغير أولًا.', client)
  const assessmentVersionId = await provider.createDraftAssessment(draft, 'تقييم الجبر', '', 15, client)
  await provider.addDraftAssessmentQuestion(assessmentVersionId, { type: 'multiple_choice', prompt: 'ما قيمة س إذا س + 2 = 5؟', points: 1, options: ['٢', '٣'], correctOptionIndex: 1 }, client)
  await provider.submitTeacherCourseForReview(draft, client)

  assert.equal(data.courses.find((row) => row.id === 'courses-1').owner_teacher_id, 'teacher-current')
  assert.equal(data.course_versions.find((row) => row.id === draft.id).status, 'draft')
  assert.equal(data.course_modules.find((row) => row.id === moduleId).course_version_id, draft.id)
  assert.equal(data.lessons.find((row) => row.id === lessonId).module_id, moduleId)
  assert.equal(data.lesson_contents.find((row) => row.lesson_id === lessonId).body, 'اعزل المتغير أولًا.')
  assert.equal(data.assessment_questions.length, 1)
  assert.equal(calls.some((call) => call.kind === 'rpc' && call.name === 'submit_course_version_for_review'), true)
})

test('failed attachment metadata removes the newly uploaded object when the server confirmed rejection', async () => {
  const { client, calls } = fakeClient({ errors: { lesson_attachments: { code: '42501', status: 403 } } })
  const file = Object.assign(new Blob(['sample'], { type: 'application/pdf' }), { name: 'lesson.pdf' })
  await assert.rejects(provider.uploadDraftLessonAttachment(version, 'lesson-1', file, client), (error) => error.kind === 'access-denied')
  const uploaded = calls.find((call) => call.kind === 'storage-upload')
  const removed = calls.find((call) => call.kind === 'storage-remove')
  assert.ok(uploaded)
  assert.deepEqual(removed, { kind: 'storage-remove', bucket: 'lesson-documents', paths: [uploaded.path] })
})

test('attachment upload reports partial state when cleanup fails or metadata outcome is unknown', async () => {
  const file = Object.assign(new Blob(['sample'], { type: 'application/pdf' }), { name: 'lesson.pdf' })
  const cleanupFailure = fakeClient({ errors: { lesson_attachments: { code: '23514' } }, storageRemoveError: { statusCode: '404' } })
  await assert.rejects(provider.uploadDraftLessonAttachment(version, 'lesson-1', file, cleanupFailure.client), (error) => error.kind === 'partial-upload')

  const uncertain = fakeClient({ errors: { lesson_attachments: Object.assign(new TypeError('network response lost'), { code: 'ECONNRESET' }) } })
  await assert.rejects(provider.uploadDraftLessonAttachment(version, 'lesson-1', file, uncertain.client), (error) => error.kind === 'partial-upload')
  assert.equal(uncertain.calls.some((call) => call.kind === 'storage-remove'), false, 'do not delete a possibly committed attachment after an unknown network outcome')
})

test('creates a new assessment draft under a published course and rejects frozen course states', async () => {
  const { client, calls, data } = fakeClient()
  const publishedVersion = { ...version, status: 'published' }
  await provider.createDraftAssessment(publishedVersion, 'New assessment', 'Instructions', 20, client)

  assert.equal(data.assessments.length, 1)
  assert.deepEqual(calls.find((call) => call.kind === 'rpc' && call.name === 'create_draft_assessment').args, {
    p_course_version_id: version.id, p_title: 'New assessment', p_description: 'Instructions', p_duration_minutes: 20,
  })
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
  const { client, calls, data } = fakeClient()
  const id = await provider.createDraftAssessment(version, 'Assessment', '', 20, client)
  await provider.addDraftAssessmentQuestion(id, { type: 'multiple_choice', prompt: 'Question', points: 1, options: ['A', 'B'], correctOptionIndex: 1 }, client)
  assert.equal(calls.some((call) => call.kind === 'rpc' && call.name === 'save_draft_assessment_question'), true)
  assert.equal(data.assessment_questions.length, 1)
  assert.equal(data.assessment_options.length, 2)
  assert.ok(data.assessment_answer_keys[0].correct_option_id)
})

test('draft editor restores answer keys, settings, and question options through the protected editor RPC', async () => {
  const { client, calls } = fakeClient()
  const id = await provider.createDraftAssessment(version, 'Saved quiz', 'Saved instructions', 25, client)
  await provider.addDraftAssessmentQuestion(id, { type: 'multiple_choice', prompt: 'Pick one', points: 2, options: ['A', 'B'], correctOptionIndex: 1, explanation: 'Because B.' }, client)
  const editor = await provider.loadDraftAssessmentEditor(id, client)

  assert.equal(editor.title, 'Saved quiz')
  assert.equal(editor.description, 'Saved instructions')
  assert.equal(editor.durationMinutes, 25)
  assert.equal(editor.questions[0].options[1].text, 'B')
  assert.equal(editor.questions[0].correctOptionId, editor.questions[0].options[1].id)
  assert.deepEqual(editor.questions[0].acceptedAnswers, [])
  assert.equal(calls.some((call) => call.table === 'assessment_answer_keys'), false)
  assert.deepEqual(provider.validateAssessmentEditor(editor), [])
})

test('draft settings use an updated_at compare-and-set and survive a fresh retrieval', async () => {
  const { client } = fakeClient()
  const id = await provider.createDraftAssessment(version, 'Before', '', 20, client)
  const editor = await provider.loadDraftAssessmentEditor(id, client)
  await provider.saveDraftAssessmentSettings(editor, { title: 'After', description: 'Updated', durationMinutes: 35 }, client)
  const restored = await provider.loadDraftAssessmentEditor(id, client)
  assert.equal(restored.title, 'After')
  assert.equal(restored.description, 'Updated')
  assert.equal(restored.durationMinutes, 35)
  assert.notEqual(restored.updatedAt, editor.updatedAt)
})

test('draft question edits replace options and keys, deletes remove the complete draft question, and stale writes conflict', async () => {
  const { client, data } = fakeClient()
  const id = await provider.createDraftAssessment(version, 'Editable', '', 15, client)
  await provider.addDraftAssessmentQuestion(id, { type: 'multiple_choice', prompt: 'Original', points: 1, options: ['A', 'B'], correctOptionIndex: 0 }, client)
  const first = await provider.loadDraftAssessmentEditor(id, client)
  const question = first.questions[0]
  await provider.saveDraftAssessmentQuestion(id, first.updatedAt, { type: 'true_false', prompt: 'Edited', points: 3, options: ['True', 'False'], correctOptionIndex: 1 }, question.id, client)
  const edited = await provider.loadDraftAssessmentEditor(id, client)
  assert.equal(edited.questions[0].prompt, 'Edited')
  assert.deepEqual(edited.questions[0].options.map((option) => option.text), ['True', 'False'])
  assert.equal(edited.questions[0].correctOptionId, edited.questions[0].options[1].id)
  await assert.rejects(provider.deleteDraftAssessmentQuestion(id, question.id, first.updatedAt, client), (error) => error.kind === 'conflict')
  await provider.deleteDraftAssessmentQuestion(id, question.id, edited.updatedAt, client)
  assert.equal((await provider.loadDraftAssessmentEditor(id, client)).questions.length, 0)
  assert.equal(data.assessment_answer_keys.length, 0)
})

test('draft question order can move without changing question identity or keys', async () => {
  const { client } = fakeClient()
  const id = await provider.createDraftAssessment(version, 'Ordered', '', 20, client)
  await provider.addDraftAssessmentQuestion(id, { type: 'short_answer', prompt: 'First', points: 1, acceptedAnswers: ['one'] }, client)
  let editor = await provider.loadDraftAssessmentEditor(id, client)
  const firstId = editor.questions[0].id
  await provider.addDraftAssessmentQuestion(id, { type: 'short_answer', prompt: 'Second', points: 1, acceptedAnswers: ['two'] }, client)
  editor = await provider.loadDraftAssessmentEditor(id, client)
  const secondId = editor.questions[1].id
  await provider.moveDraftAssessmentQuestion(id, secondId, 'up', editor.updatedAt, client)
  editor = await provider.loadDraftAssessmentEditor(id, client)
  assert.deepEqual(editor.questions.map((question) => question.prompt), ['Second', 'First'])
  assert.deepEqual(new Set(editor.questions.map((question) => question.id)), new Set([firstId, secondId]))
})

test('publish validation blocks empty assessments and publish RPC failures preserve the draft', async () => {
  const { client, data } = fakeClient({ errors: { publish_assessment_version: { code: '42501', status: 403 } } })
  const id = await provider.createDraftAssessment(version, 'Not ready', '', 15, client)
  await assert.rejects(provider.publishDraftAssessment(id, client), (error) => error.kind === 'invalid')
  await provider.addDraftAssessmentQuestion(id, { type: 'short_answer', prompt: 'Answer', points: 1, acceptedAnswers: ['Yes'] }, client)
  await assert.rejects(provider.publishDraftAssessment(id, client), (error) => error.kind === 'access-denied')
  assert.equal(data.assessment_versions[0].status, 'draft')
})

test('loadTeacherWorkspace lists saved assessments and questions without reading answer keys', async () => {
  const { client, calls } = fakeClient()
  const assessmentVersionId = await provider.createDraftAssessment(version, 'تقييم الوحدة', 'تعليمات', 15, client)
  await provider.addDraftAssessmentQuestion(assessmentVersionId, {
    type: 'multiple_choice', prompt: 'ما ناتج 2 + 2؟', points: 1, options: ['3', '4'], correctOptionIndex: 1,
  }, client)

  const workspace = await provider.loadTeacherWorkspace(version, client)
  assert.equal(workspace.assessments.length, 1)
  assert.equal(workspace.assessments[0].id, assessmentVersionId)
  assert.equal(workspace.assessments[0].title, 'تقييم الوحدة')
  assert.equal(workspace.assessments[0].status, 'draft')
  assert.equal(workspace.assessments[0].questions.length, 1)
  assert.equal(workspace.assessments[0].questions[0].prompt, 'ما ناتج 2 + 2؟')
  assert.equal(calls.some((call) => call.table === 'assessment_answer_keys'), false, 'teacher answer keys are returned by the owner-checked RPC, not direct table access')
})

test('publishDraftAssessment calls publish_assessment_version only for draft assessments with questions', async () => {
  const { client, calls, data } = fakeClient()
  const assessmentVersionId = await provider.createDraftAssessment(version, 'اختبار بدون أسئلة', '', 10, client)
  await assert.rejects(provider.publishDraftAssessment(assessmentVersionId, client), (error) => error.kind === 'invalid')

  await provider.addDraftAssessmentQuestion(assessmentVersionId, {
    type: 'true_false', prompt: 'الشمس نجم.', points: 1, options: ['صحيح', 'خطأ'], correctOptionIndex: 0,
  }, client)
  await provider.publishDraftAssessment(assessmentVersionId, client)
  assert.deepEqual(
    calls.find((call) => call.kind === 'rpc' && call.name === 'publish_assessment_version'),
    { kind: 'rpc', name: 'publish_assessment_version', args: { p_version_id: assessmentVersionId } },
  )

  data.assessment_versions[0].status = 'published'
  await assert.rejects(provider.publishDraftAssessment(assessmentVersionId, client), (error) => error.kind === 'not-draft')
})

