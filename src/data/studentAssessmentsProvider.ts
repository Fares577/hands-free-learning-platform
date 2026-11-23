import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseAuthClient } from '../auth/supabaseClient'

export type StudentAssessment = {
  id: string
  assessmentId: string
  courseId: string
  courseVersionId: string
  title: string
  description: string
  durationMinutes: number
  latestAttempt: StudentAssessmentAttempt | null
}
export type StudentAssessmentAttempt = {
  id: string
  assessmentVersionId: string
  status: 'in_progress' | 'submitted' | 'abandoned'
  score: number | null
  maxScore: number | null
  startedAt: string
  submittedAt: string | null
}
export type AssessmentOption = { id: string; text: string }
export type AssessmentQuestion = {
  id: string
  type: 'multiple_choice' | 'true_false' | 'short_answer'
  prompt: string
  points: number
  options: AssessmentOption[]
}
export type AssessmentResponse = { questionId: string; optionId: string | null; text: string | null }
export type AssessmentReview = {
  questionId: string
  prompt: string
  type: AssessmentQuestion['type']
  responseText: string | null
  selectedOption: string | null
  correct: boolean
  correctOption: string | null
  explanation: string
}
export type AssessmentResult = { score: number; maxScore: number; submittedAt: string }
export type StudentAssessmentDetail = { assessment: StudentAssessment; questions: AssessmentQuestion[] }
export type ActiveAssessmentAttempt = { attempt: StudentAssessmentAttempt; responses: AssessmentResponse[] }
export type StudentAssessmentsResult = { status: 'success'; assessments: StudentAssessment[] } | { status: 'empty'; assessments: [] }

export class StudentAssessmentsError extends Error {
  readonly kind: 'access-denied' | 'unavailable' | 'invalid-attempt' | 'invalid-answer' | 'already-submitted'
  constructor(kind: StudentAssessmentsError['kind']) {
    super(kind)
    this.name = 'StudentAssessmentsError'
    this.kind = kind
  }
}
type DbError = { code?: string; status?: number; message?: string } | null
const isDenied = (error: DbError) => error?.status === 401 || error?.status === 403 || error?.code === '42501'
const isInvalid = (error: DbError) => error?.code === '22023' || error?.code === '23514'
function fail(error: DbError): never {
  if (isDenied(error)) throw new StudentAssessmentsError('access-denied')
  if (isInvalid(error)) throw new StudentAssessmentsError('invalid-attempt')
  throw new StudentAssessmentsError('unavailable')
}
function ensure<T>(value: unknown, error: DbError): T {
  if (error) fail(error)
  return value as T
}
function mapAttempt(row: Record<string, unknown>): StudentAssessmentAttempt {
  return {
    id: String(row.id), assessmentVersionId: String(row.assessment_version_id),
    status: row.status as StudentAssessmentAttempt['status'],
    score: typeof row.score === 'number' ? row.score : row.score == null ? null : Number(row.score),
    maxScore: typeof row.max_score === 'number' ? row.max_score : row.max_score == null ? null : Number(row.max_score),
    startedAt: String(row.started_at), submittedAt: typeof row.submitted_at === 'string' ? row.submitted_at : null,
  }
}
function mapAssessment(row: Record<string, unknown>, latestAttempt: StudentAssessmentAttempt | null): StudentAssessment {
  const parent = row.assessments as Record<string, unknown>
  return {
    id: String(row.id), assessmentId: String(row.assessment_id), courseId: String(parent.course_id),
    courseVersionId: String(parent.course_version_id), title: String(row.title),
    description: typeof row.description === 'string' ? row.description : '',
    durationMinutes: Number(row.duration_minutes), latestAttempt,
  }
}

/** Loads only published assessment versions visible through the current authenticated Supabase session and RLS. */
export async function loadStudentAssessments(client: SupabaseClient = getSupabaseAuthClient()): Promise<StudentAssessmentsResult> {
  let auth
  try { auth = await client.auth.getUser() } catch { return fail({ status: 503 }) }
  if (auth.error) return fail(auth.error)
  const studentId = auth.data.user?.id
  if (!studentId) return fail({ status: 401 })

  let versions
  try {
    versions = await client.from('assessment_versions')
      .select('id,assessment_id,title,description,duration_minutes,status,published_at,assessments!inner(id,course_id,course_version_id,class_id,archived_at)')
      .eq('status', 'published').is('assessments.archived_at', null)
  } catch { return fail({ status: 503 }) }
  const rows = ensure<Record<string, unknown>[]>(versions.data ?? [], versions.error)
    .filter((row) => row.status === 'published' && row.assessments && typeof row.assessments === 'object')
  if (!rows.length) return { status: 'empty', assessments: [] }

  let attempts
  try {
    attempts = await client.from('assessment_attempts')
      .select('id,assessment_version_id,status,score,max_score,started_at,submitted_at')
      .eq('student_id', studentId).in('assessment_version_id', rows.map((row) => row.id)).order('started_at', { ascending: false })
  } catch { return fail({ status: 503 }) }
  const byVersion = new Map<string, StudentAssessmentAttempt>()
  for (const row of ensure<Record<string, unknown>[]>(attempts.data ?? [], attempts.error)) {
    if (!byVersion.has(String(row.assessment_version_id))) byVersion.set(String(row.assessment_version_id), mapAttempt(row))
  }
  const assessments = rows.map((row) => mapAssessment(row, byVersion.get(String(row.id)) ?? null))
    .sort((a, b) => a.title.localeCompare(b.title, 'ar'))
  return assessments.length ? { status: 'success', assessments } : { status: 'empty', assessments: [] }
}

export async function loadStudentAssessmentDetail(assessment: StudentAssessment, client: SupabaseClient = getSupabaseAuthClient()): Promise<StudentAssessmentDetail> {
  const { data: questionsData, error: questionsError } = await client.from('assessment_questions')
    .select('id,assessment_version_id,question_type,prompt,points,position')
    .eq('assessment_version_id', assessment.id).order('position', { ascending: true })
  const rows = ensure<Record<string, unknown>[]>(questionsData ?? [], questionsError)
  const ids = rows.map((question) => String(question.id))
  let options: Record<string, unknown>[] = []
  if (ids.length) {
    const result = await client.from('assessment_options').select('id,question_id,option_text,position').in('question_id', ids).order('position', { ascending: true })
    options = ensure<Record<string, unknown>[]>(result.data ?? [], result.error)
  }
  const questions = rows.map((question): AssessmentQuestion => ({
    id: String(question.id), type: question.question_type as AssessmentQuestion['type'],
    prompt: String(question.prompt), points: Number(question.points),
    options: options.filter((option) => option.question_id === question.id).map((option) => ({ id: String(option.id), text: String(option.option_text) })),
  }))
  return { assessment, questions }
}

async function loadAttempt(attemptId: string, assessment: StudentAssessment, client: SupabaseClient): Promise<ActiveAssessmentAttempt> {
  const attemptResult = await client.from('assessment_attempts').select('id,assessment_version_id,status,score,max_score,started_at,submitted_at')
    .eq('id', attemptId).eq('student_id', (await client.auth.getUser()).data.user?.id ?? '').maybeSingle()
  const row = ensure<Record<string, unknown> | null>(attemptResult.data, attemptResult.error)
  if (!row || row.assessment_version_id !== assessment.id) throw new StudentAssessmentsError('invalid-attempt')
  const attempt = mapAttempt(row)
  if (attempt.status !== 'in_progress') throw new StudentAssessmentsError('already-submitted')
  const answerResult = await client.from('assessment_answers').select('question_id,selected_option_id,response_text').eq('attempt_id', attempt.id)
  const responses = ensure<Record<string, unknown>[]>(answerResult.data ?? [], answerResult.error).map((answer) => ({
    questionId: String(answer.question_id), optionId: typeof answer.selected_option_id === 'string' ? answer.selected_option_id : null,
    text: typeof answer.response_text === 'string' ? answer.response_text : null,
  }))
  return { attempt, responses }
}

export async function startOrResumeAssessmentAttempt(assessment: StudentAssessment, client: SupabaseClient = getSupabaseAuthClient()): Promise<ActiveAssessmentAttempt> {
  const { data, error } = await client.rpc('start_assessment_attempt', { p_version_id: assessment.id })
  const attemptId = ensure<unknown>(data, error)
  if (typeof attemptId !== 'string') throw new StudentAssessmentsError('unavailable')
  return loadAttempt(attemptId, assessment, client)
}

export async function saveStudentAssessmentAnswer(attemptId: string, question: AssessmentQuestion, response: AssessmentResponse, client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  if (response.questionId !== question.id || (question.type === 'short_answer' ? !response.text?.trim() || response.optionId !== null : !response.optionId || response.text !== null || !question.options.some((option) => option.id === response.optionId))) {
    throw new StudentAssessmentsError('invalid-answer')
  }
  let result
  try {
    result = await client.rpc('save_assessment_answer', {
      p_attempt_id: attemptId, p_question_id: question.id, p_option_id: response.optionId, p_text: response.text,
    })
  } catch { throw new StudentAssessmentsError('unavailable') }
  if (result.error) {
    if (isDenied(result.error)) throw new StudentAssessmentsError('access-denied')
    if (isInvalid(result.error)) throw new StudentAssessmentsError('invalid-answer')
    throw new StudentAssessmentsError('unavailable')
  }
}

export async function submitStudentAssessmentAttempt(attemptId: string, client: SupabaseClient = getSupabaseAuthClient()): Promise<{ result: AssessmentResult; review: AssessmentReview[] }> {
  let result
  try { result = await client.rpc('submit_assessment_attempt', { p_attempt_id: attemptId }) }
  catch { throw new StudentAssessmentsError('unavailable') }
  if (result.error) {
    if (isDenied(result.error)) {
      const auth = await client.auth.getUser()
      if (auth.error || !auth.data.user?.id) throw new StudentAssessmentsError('access-denied')
      const attemptResult = await client.from('assessment_attempts')
        .select('id,assessment_version_id,status,score,max_score,started_at,submitted_at')
        .eq('id', attemptId).eq('student_id', auth.data.user.id).maybeSingle()
      if (attemptResult.error) fail(attemptResult.error)
      const savedAttempt = attemptResult.data as Record<string, unknown> | null
      if (savedAttempt?.status !== 'submitted' || typeof savedAttempt.submitted_at !== 'string') throw new StudentAssessmentsError('access-denied')
      const attempt = mapAttempt(savedAttempt)
      return {
        result: { score: attempt.score ?? 0, maxScore: attempt.maxScore ?? 0, submittedAt: attempt.submittedAt ?? '' },
        review: await loadStudentAssessmentReview(attemptId, attempt, client),
      }
    }
    if (isInvalid(result.error)) throw new StudentAssessmentsError('invalid-attempt')
    throw new StudentAssessmentsError('unavailable')
  }
  const row = Array.isArray(result.data) ? result.data[0] : result.data
  if (!row || typeof row.result_submitted_at !== 'string') throw new StudentAssessmentsError('unavailable')
  const review = await loadStudentAssessmentReview(attemptId, {
    id: attemptId, assessmentVersionId: '', status: 'submitted', score: Number(row.result_score), maxScore: Number(row.result_max_score),
    startedAt: '', submittedAt: row.result_submitted_at,
  }, client)
  return {
    result: { score: Number(row.result_score), maxScore: Number(row.result_max_score), submittedAt: row.result_submitted_at },
    review,
  }
}

export async function loadStudentAssessmentReview(attemptId: string, attempt: StudentAssessmentAttempt, client: SupabaseClient = getSupabaseAuthClient()): Promise<AssessmentReview[]> {
  if (attempt.id !== attemptId || attempt.status !== 'submitted') throw new StudentAssessmentsError('invalid-attempt')
  const reviewResult = await client.rpc('get_assessment_review', { p_attempt_id: attemptId })
  const reviewRows = ensure<Record<string, unknown>[]>(reviewResult.data ?? [], reviewResult.error)
  return reviewRows.map((item) => ({ questionId: String(item.question_id), prompt: String(item.prompt), type: item.question_type as AssessmentQuestion['type'], responseText: typeof item.response_text === 'string' ? item.response_text : null, selectedOption: typeof item.selected_option === 'string' ? item.selected_option : null, correct: Boolean(item.correct), correctOption: typeof item.correct_option === 'string' ? item.correct_option : null, explanation: typeof item.explanation === 'string' ? item.explanation : '' }))
}
