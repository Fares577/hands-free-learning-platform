import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'

const directory = fileURLToPath(new URL('.', import.meta.url))
const suffix = `${process.pid}`
const modulePath = resolve(directory, `.student-assessments-provider-${suffix}.mjs`)
const authStubPath = resolve(directory, `.student-assessments-auth-${suffix}.mjs`)
const source = readFileSync(resolve(directory, '../src/data/studentAssessmentsProvider.ts'), 'utf8')
const compiled = ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 })
  .replace("'../auth/supabaseClient'", `'./.student-assessments-auth-${suffix}.mjs'`)
await writeFile(modulePath, compiled, 'utf8')
await writeFile(authStubPath, 'export function getSupabaseAuthClient() { throw new Error("unexpected default client") }\n', 'utf8')
const provider = await import(pathToFileURL(modulePath).href)
after(async () => Promise.all([rm(modulePath, { force: true }), rm(authStubPath, { force: true })]))

const ids = { version: '11111111-1111-4111-8111-111111111111', assessment: '22222222-2222-4222-8222-222222222222', question: '33333333-3333-4333-8333-333333333333', option: '44444444-4444-4444-8444-444444444444', attempt: '55555555-5555-4555-8555-555555555555' }
const assessmentRow = { id: ids.version, assessment_id: ids.assessment, title: 'اختبار تجريبي', description: 'تعليمات', duration_minutes: 20, status: 'published', assessments: { id: ids.assessment, course_id: 'course-id', course_version_id: 'course-version', class_id: null, archived_at: null } }
const questionRow = { id: ids.question, assessment_version_id: ids.version, question_type: 'multiple_choice', prompt: 'سؤال', points: 2, position: 1 }
const reviewRow = { question_id: ids.question, prompt: 'سؤال', question_type: 'multiple_choice', response_text: null, selected_option: 'الخيار', correct: true, correct_option: 'الخيار', accepted_text_answers: null, explanation: 'توضيح' }

function fakeClient({ errors = {}, signedIn = true, latestAttempt = null, savedAnswers = [] } = {}) {
  const calls = []
  const rows = {
    assessment_versions: [assessmentRow], assessment_attempts: latestAttempt ? [latestAttempt] : [],
    assessment_questions: [questionRow], assessment_options: [{ id: ids.option, question_id: ids.question, option_text: 'الخيار', position: 1 }],
    assessment_answers: savedAnswers,
  }
  const client = {
    auth: { getUser: async () => ({ data: { user: signedIn ? { id: 'current-student' } : null }, error: null }) },
    from(table) {
      const filters = []
      const query = {
        select(fields) { calls.push({ kind: 'select', table, fields }); return query },
        eq(column, value) { filters.push(['eq', column, value]); return query },
        is(column, value) { filters.push(['is', column, value]); return query },
        in(column, value) { filters.push(['in', column, value]); return query },
        order() { return query },
        maybeSingle() { return Promise.resolve(resolveRows()[0] ?? null).then((data) => ({ data, error: errors[table] ?? null })) },
        then(resolve, reject) { return Promise.resolve({ data: resolveRows(), error: errors[table] ?? null }).then(resolve, reject) },
      }
      function resolveRows() {
        calls.push({ kind: 'query', table, filters })
        return (rows[table] ?? []).filter((row) => filters.every(([kind, column, value]) => {
          const actual = column.includes('.') ? column.split('.').reduce((current, key) => current?.[key], row) : row[column]
          return kind === 'eq' ? actual === value : kind === 'is' ? (actual ?? null) === value : kind === 'in' ? value.includes(actual) : true
        }))
      }
      return query
    },
    async rpc(name, args) {
      calls.push({ kind: 'rpc', name, args })
      if (errors[name]) return { data: null, error: errors[name] }
      if (name === 'start_assessment_attempt') {
        if (!rows.assessment_attempts.length) rows.assessment_attempts.push({ id: ids.attempt, assessment_version_id: ids.version, student_id: 'current-student', status: 'in_progress', started_at: '2026-11-11T10:00:00Z', score: null, max_score: null, submitted_at: null })
        return { data: ids.attempt, error: null }
      }
      if (name === 'save_assessment_answer') {
        rows.assessment_answers = [{ attempt_id: args.p_attempt_id, question_id: args.p_question_id, selected_option_id: args.p_option_id, response_text: args.p_text }]
        return { data: null, error: null }
      }
      if (name === 'submit_assessment_attempt') return { data: [{ result_score: 2, result_max_score: 2, result_submitted_at: '2026-11-11T10:05:00Z' }], error: null }
      if (name === 'get_assessment_review') return { data: [reviewRow], error: null }
      return { data: null, error: null }
    },
  }
  return { client, calls, rows }
}

test('runs the student attempt lifecycle through existing RPCs', async () => {
  const { client, calls } = fakeClient()
  const list = await provider.loadStudentAssessments(client)
  assert.equal(list.status, 'success')
  const assessment = list.assessments[0]
  const detail = await provider.loadStudentAssessmentDetail(assessment, client)
  assert.equal(detail.questions[0].options[0].text, 'الخيار')
  const active = await provider.startOrResumeAssessmentAttempt(assessment, client)
  assert.equal(active.attempt.id, ids.attempt)
  await provider.saveStudentAssessmentAnswer(ids.attempt, detail.questions[0], { questionId: ids.question, optionId: ids.option, text: null }, client)
  const submitted = await provider.submitStudentAssessmentAttempt(ids.attempt, client)
  assert.deepEqual(submitted.result, { score: 2, maxScore: 2, submittedAt: '2026-11-11T10:05:00Z' })
  assert.equal(submitted.review[0].correct, true)
  assert.deepEqual(calls.filter((call) => call.kind === 'rpc').map((call) => call.name), ['start_assessment_attempt', 'save_assessment_answer', 'submit_assessment_attempt', 'get_assessment_review'])
  assert.ok(calls.filter((call) => call.kind === 'select').every((call) => !call.fields.includes('assessment_answer_keys')))
})

test('resumes an in-progress assessment with answers saved before leaving the page', async () => {
  const latestAttempt = { id: ids.attempt, assessment_version_id: ids.version, student_id: 'current-student', status: 'in_progress', score: null, max_score: null, started_at: '2026-11-11T10:00:00Z', submitted_at: null }
  const savedAnswer = { attempt_id: ids.attempt, question_id: ids.question, selected_option_id: ids.option, response_text: null }
  const { client, calls } = fakeClient({ latestAttempt, savedAnswers: [savedAnswer] })

  const available = await provider.loadStudentAssessments(client)
  assert.equal(available.assessments[0].latestAttempt.id, ids.attempt)
  const resumed = await provider.startOrResumeAssessmentAttempt(available.assessments[0], client)
  assert.deepEqual(resumed, {
    attempt: { id: ids.attempt, assessmentVersionId: ids.version, status: 'in_progress', score: null, maxScore: null, startedAt: latestAttempt.started_at, submittedAt: null },
    responses: [{ questionId: ids.question, optionId: ids.option, text: null }],
  })
  assert.ok(calls.some((call) => call.kind === 'query' && call.table === 'assessment_answers' && call.filters.some(([kind, column, value]) => kind === 'eq' && column === 'attempt_id' && value === ids.attempt)))
  assert.equal(calls.some((call) => call.kind === 'select' && call.fields.includes('assessment_answer_keys')), false)
})

test('returns empty when no published assessments are visible', async () => {
  const { client } = fakeClient()
  client.from = (table) => {
    const query = { select: () => query, eq: () => query, is: () => query, in: () => query, order: () => query, then: (resolve) => Promise.resolve({ data: table === 'assessment_versions' ? [] : [], error: null }).then(resolve) }
    return query
  }
  assert.deepEqual(await provider.loadStudentAssessments(client), { status: 'empty', assessments: [] })
})

test('classifies missing session and RLS rejection as access denied', async () => {
  const anonymous = fakeClient({ signedIn: false })
  await assert.rejects(provider.loadStudentAssessments(anonymous.client), (error) => error.kind === 'access-denied')
  const denied = fakeClient({ errors: { assessment_versions: { code: '42501', status: 403 } } })
  await assert.rejects(provider.loadStudentAssessments(denied.client), (error) => error.kind === 'access-denied')
})

test('does not call save RPC for a response that is not an option on the question', async () => {
  const { client, calls } = fakeClient()
  const detail = await provider.loadStudentAssessmentDetail(assessmentRow, client)
  await assert.rejects(provider.saveStudentAssessmentAnswer(ids.attempt, detail.questions[0], { questionId: ids.question, optionId: 'another-student-option', text: null }, client), (error) => error.kind === 'invalid-answer')
  assert.equal(calls.some((call) => call.kind === 'rpc' && call.name === 'save_assessment_answer'), false)
})

test('reports answer-save outage without treating it as saved', async () => {
  const { client } = fakeClient({ errors: { save_assessment_answer: { code: 'FETCH_ERROR', status: 503 } } })
  const detail = await provider.loadStudentAssessmentDetail(assessmentRow, client)
  await assert.rejects(provider.saveStudentAssessmentAnswer(ids.attempt, detail.questions[0], { questionId: ids.question, optionId: ids.option, text: null }, client), (error) => error.kind === 'unavailable')
})

test('recovers the saved result after a repeated submission response', async () => {
  const submittedAttempt = { id: ids.attempt, assessment_version_id: ids.version, student_id: 'current-student', status: 'submitted', score: 2, max_score: 2, started_at: '2026-11-11T10:00:00Z', submitted_at: '2026-11-11T10:05:00Z' }
  const { client } = fakeClient({ latestAttempt: submittedAttempt, errors: { submit_assessment_attempt: { code: '42501', status: 403 } } })
  const recovered = await provider.submitStudentAssessmentAttempt(ids.attempt, client)
  assert.equal(recovered.result.score, 2)
  assert.equal(recovered.review[0].correct, true)
})
