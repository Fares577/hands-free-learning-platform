import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseAuthClient } from '../auth/supabaseClient'

export type ManagedCourse = { id: string; slug: string; scope: 'public' | 'class'; versions: ManagedCourseVersion[] }
export type ManagedCourseVersion = { id: string; courseId: string; versionNumber: number; title: string; description: string; status: string; publishedAt: string | null }
export type ManagedModule = { id: string; title: string; description: string; position: number }
export type ManagedLesson = { id: string; moduleId: string; title: string; description: string; durationMinutes: number; lessonMode: string; contentType: string; position: number; contents: Array<{ id: string; body: string; contentType: string; position: number }>; attachments: Array<{ name: string; contentType: string; sizeBytes: number }> }
export type ManagedAssessmentQuestion = { id: string; type: string; prompt: string; points: number; position: number }
export type AssessmentEditorQuestion = ManagedAssessmentQuestion & {
  options: Array<{ id: string; text: string }>
  correctOptionId: string | null
  acceptedAnswers: string[]
  explanation: string
}
export type ManagedAssessment = {
  id: string
  assessmentId: string
  versionNumber: number
  title: string
  description: string
  durationMinutes: number
  status: string
  publishedAt: string | null
  questions: ManagedAssessmentQuestion[]
}
export type AssessmentEditor = Omit<ManagedAssessment, 'questions'> & { updatedAt: string; questions: AssessmentEditorQuestion[] }
export type TeacherWorkspace = { version: ManagedCourseVersion; modules: ManagedModule[]; lessons: ManagedLesson[]; assessments: ManagedAssessment[] }
export type NewAssessmentQuestion = { type: 'multiple_choice' | 'true_false' | 'short_answer'; prompt: string; points: number; options?: string[]; correctOptionIndex?: number; acceptedAnswers?: string[]; explanation?: string }

export class TeacherManagementError extends Error {
  readonly kind: 'access-denied' | 'unavailable' | 'invalid' | 'not-draft' | 'conflict' | 'partial-upload' | 'unsupported-content'
  constructor(kind: TeacherManagementError['kind']) { super(kind); this.kind = kind; this.name = 'TeacherManagementError' }
}
type ErrorLike = { code?: string; status?: number } | null
function check<T>(data: unknown, error: ErrorLike): T {
  if (error) {
    if (error.status === 401 || error.status === 403 || error.code === '42501') throw new TeacherManagementError('access-denied')
    if (error.code === '40001') throw new TeacherManagementError('conflict')
    if (error.code === '22023' || error.code === '23514' || error.code === '23505') throw new TeacherManagementError('invalid')
    throw new TeacherManagementError('unavailable')
  }
  return data as T
}
function currentId(user: { id?: string } | null | undefined): string {
  if (!user?.id) throw new TeacherManagementError('access-denied')
  return user.id
}

export async function loadManagedCourses(client: SupabaseClient = getSupabaseAuthClient()): Promise<ManagedCourse[]> {
  const auth = await client.auth.getUser()
  if (auth.error) check(null, auth.error)
  const userId = currentId(auth.data.user)
  const result = await client.from('courses').select('id,slug,scope').eq('owner_teacher_id', userId).is('archived_at', null).order('created_at', { ascending: false })
  const courses = check<Array<Record<string, unknown>>>(result.data ?? [], result.error)
  if (!courses.length) return []
  const versionResult = await client.from('course_versions').select('id,course_id,version_number,title,description,status,published_at,created_at')
    .in('course_id', courses.map((course) => course.id)).order('version_number', { ascending: false })
  const versions = check<Array<Record<string, unknown>>>(versionResult.data ?? [], versionResult.error)
  return courses.map((course) => ({
    id: String(course.id), slug: String(course.slug), scope: course.scope as ManagedCourse['scope'],
    versions: versions.filter((version) => version.course_id === course.id).map((version) => ({
      id: String(version.id), courseId: String(version.course_id), versionNumber: Number(version.version_number), title: String(version.title),
      description: String(version.description ?? ''), status: String(version.status), publishedAt: typeof version.published_at === 'string' ? version.published_at : null,
    })),
  }))
}

export async function createDraftCourse(slug: string, title: string, description: string, client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  const normalizedSlug = slug.trim().toLowerCase()
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalizedSlug) || !title.trim()) throw new TeacherManagementError('invalid')
  const auth = await client.auth.getUser(); if (auth.error) check(null, auth.error)
  const userId = currentId(auth.data.user)
  const courseResult = await client.from('courses').insert({ slug: normalizedSlug, scope: 'public', owner_teacher_id: userId }).select('id').single()
  const course = check<{ id: string }>(courseResult.data, courseResult.error)
  const versionResult = await client.from('course_versions').insert({ course_id: course.id, version_number: 1, title: title.trim(), description: description.trim(), created_by: userId, status: 'draft' })
  check(versionResult.data, versionResult.error)
}

export async function loadTeacherWorkspace(version: ManagedCourseVersion, client: SupabaseClient = getSupabaseAuthClient()): Promise<TeacherWorkspace> {
  const [moduleResult, lessonResult, assessmentResult] = await Promise.all([
    client.from('course_modules').select('id,title,description,position').eq('course_version_id', version.id).order('position', { ascending: true }),
    client.from('lessons').select('id,module_id,title,description,duration_minutes,lesson_mode,content_type,position').eq('course_version_id', version.id).is('archived_at', null).order('position', { ascending: true }),
    client.from('assessments').select('id,course_version_id').eq('course_version_id', version.id).is('archived_at', null).order('created_at', { ascending: true }),
  ])
  const modules = check<Array<Record<string, unknown>>>(moduleResult.data ?? [], moduleResult.error).map((row) => ({ id: String(row.id), title: String(row.title), description: String(row.description ?? ''), position: Number(row.position) }))
  const lessons = check<Array<Record<string, unknown>>>(lessonResult.data ?? [], lessonResult.error)
  const assessmentRows = check<Array<Record<string, unknown>>>(assessmentResult.data ?? [], assessmentResult.error)
  let contents: Array<Record<string, unknown>> = []
  let attachments: Array<Record<string, unknown>> = []
  if (lessons.length) {
    const [contentResult, attachmentResult] = await Promise.all([
      client.from('lesson_contents').select('id,lesson_id,content_type,body,block_position').in('lesson_id', lessons.map((lesson) => lesson.id)).order('block_position', { ascending: true }),
      client.from('lesson_attachments').select('lesson_id,display_name,content_type,size_bytes').in('lesson_id', lessons.map((lesson) => lesson.id)),
    ])
    contents = check<Array<Record<string, unknown>>>(contentResult.data ?? [], contentResult.error)
    attachments = check<Array<Record<string, unknown>>>(attachmentResult.data ?? [], attachmentResult.error)
  }
  let assessments: ManagedAssessment[] = []
  if (assessmentRows.length) {
    const versionResult = await client.from('assessment_versions')
      .select('id,assessment_id,version_number,title,description,duration_minutes,status,published_at')
      .in('assessment_id', assessmentRows.map((row) => row.id))
      .order('version_number', { ascending: false })
    const versionRows = check<Array<Record<string, unknown>>>(versionResult.data ?? [], versionResult.error)
    let questionRows: Array<Record<string, unknown>> = []
    if (versionRows.length) {
      const questionResult = await client.from('assessment_questions')
        .select('id,assessment_version_id,question_type,prompt,points,position')
        .in('assessment_version_id', versionRows.map((row) => row.id))
        .order('position', { ascending: true })
      questionRows = check<Array<Record<string, unknown>>>(questionResult.data ?? [], questionResult.error)
    }
    assessments = versionRows.map((row) => ({
      id: String(row.id),
      assessmentId: String(row.assessment_id),
      versionNumber: Number(row.version_number),
      title: String(row.title),
      description: String(row.description ?? ''),
      durationMinutes: Number(row.duration_minutes),
      status: String(row.status),
      publishedAt: typeof row.published_at === 'string' ? row.published_at : null,
      questions: questionRows
        .filter((question) => question.assessment_version_id === row.id)
        .map((question) => ({
          id: String(question.id),
          type: String(question.question_type),
          prompt: String(question.prompt),
          points: Number(question.points),
          position: Number(question.position),
        })),
    }))
  }
  return { version, modules, lessons: lessons.map((row) => ({
    id: String(row.id), moduleId: String(row.module_id), title: String(row.title), description: String(row.description ?? ''),
    durationMinutes: Number(row.duration_minutes), lessonMode: String(row.lesson_mode), contentType: String(row.content_type), position: Number(row.position),
    contents: contents.filter((content) => content.lesson_id === row.id).map((content) => ({ id: String(content.id), body: String(content.body), contentType: String(content.content_type), position: Number(content.block_position) })),
    attachments: attachments.filter((attachment) => attachment.lesson_id === row.id).map((attachment) => ({ name: String(attachment.display_name), contentType: String(attachment.content_type), sizeBytes: Number(attachment.size_bytes) })),
  })), assessments }
}

export async function createDraftModule(version: ManagedCourseVersion, title: string, description = '', client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  if (version.status !== 'draft' || !title.trim()) throw new TeacherManagementError(version.status !== 'draft' ? 'not-draft' : 'invalid')
  const auth = await client.auth.getUser(); if (auth.error) check(null, auth.error)
  currentId(auth.data.user)
  const versionCheck = await client.from('course_versions').select('id,status,course_id').eq('id', version.id).maybeSingle()
  const row = check<Record<string, unknown> | null>(versionCheck.data, versionCheck.error)
  if (!row || row.status !== 'draft' || row.course_id !== version.courseId) throw new TeacherManagementError('not-draft')
  const current = await client.from('course_modules').select('position').eq('course_version_id', version.id).order('position', { ascending: false }).limit(1)
  const last = check<Array<{ position: number }>>(current.data ?? [], current.error)[0]?.position ?? 0
  const result = await client.from('course_modules').insert({ course_id: version.courseId, course_version_id: version.id, title: title.trim(), description: description.trim(), position: last + 1 })
  check(result.data, result.error)
}

export async function createDraftLesson(version: ManagedCourseVersion, moduleId: string, title: string, description: string, client: SupabaseClient = getSupabaseAuthClient()): Promise<string> {
  if (version.status !== 'draft' || !title.trim()) throw new TeacherManagementError(version.status !== 'draft' ? 'not-draft' : 'invalid')
  const auth = await client.auth.getUser(); if (auth.error) check(null, auth.error)
  const ownership = await client.from('course_modules').select('id').eq('id', moduleId).eq('course_version_id', version.id).maybeSingle()
  if (!check(ownership.data, ownership.error)) throw new TeacherManagementError('invalid')
  const count = await client.from('lessons').select('position').eq('module_id', moduleId).order('position', { ascending: false }).limit(1)
  const last = check<Array<{ position: number }>>(count.data ?? [], count.error)[0]?.position ?? 0
  const result = await client.from('lessons').insert({ course_id: version.courseId, course_version_id: version.id, module_id: moduleId, title: title.trim(), description: description.trim(), duration_minutes: 5, lesson_mode: 'reading', content_type: 'text', position: last + 1 }).select('id').single()
  const row = check<{ id: string }>(result.data, result.error)
  return row.id
}

export async function saveDraftLessonContent(version: ManagedCourseVersion, lessonId: string, title: string, description: string, body: string, client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  if (version.status !== 'draft') throw new TeacherManagementError('not-draft')
  const lessonCheck = await client.from('lessons').select('id').eq('id', lessonId).eq('course_version_id', version.id).maybeSingle()
  if (!check(lessonCheck.data, lessonCheck.error)) throw new TeacherManagementError('invalid')
  const result = await client.from('lessons').update({ title: title.trim(), description: description.trim() }).eq('id', lessonId).eq('course_version_id', version.id)
  check(result.data, result.error)
  const contentCheck = await client.from('lesson_contents').select('id,content_type,block_position').eq('lesson_id', lessonId).order('block_position', { ascending: true })
  const contentRows = check<Array<Record<string, unknown>>>(contentCheck.data ?? [], contentCheck.error)
  if (contentRows.length > 1 || contentRows.some((row) => row.content_type !== 'text' || row.block_position !== 1)) throw new TeacherManagementError('unsupported-content')
  const content = contentRows[0]
  const write = content
    ? await client.from('lesson_contents').update({ body }).eq('id', content.id)
    : await client.from('lesson_contents').insert({ lesson_id: lessonId, block_position: 1, body, content_type: 'text' })
  check(write.data, write.error)
}

export async function uploadDraftLessonAttachment(version: ManagedCourseVersion, lessonId: string, file: File, client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  if (version.status !== 'draft') throw new TeacherManagementError('not-draft')
  const auth = await client.auth.getUser(); if (auth.error) check(null, auth.error)
  const userId = currentId(auth.data.user)
  const lesson = await client.from('lessons').select('id,course_id').eq('id', lessonId).eq('course_version_id', version.id).maybeSingle()
  const lessonRow = check<Record<string, unknown> | null>(lesson.data, lesson.error)
  if (!lessonRow || lessonRow.course_id !== version.courseId) throw new TeacherManagementError('invalid')
  const extension = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase().replace(/[^a-z0-9]/g, '') : ''
  const bucket = file.type.startsWith('video/') || file.type.startsWith('audio/') ? 'lesson-media' : 'lesson-documents'
  const contentType = file.type.startsWith('video/') ? 'video' : file.type.startsWith('audio/') ? 'audio' : file.type.startsWith('image/') ? 'image' : file.type.includes('presentation') || file.type === 'application/vnd.ms-powerpoint' ? 'presentation' : file.type === 'application/pdf' ? 'pdf' : null
  const maximum = bucket === 'lesson-media' ? 524288000 : 104857600
  if (!contentType || !extension || !file.size || file.size > maximum) throw new TeacherManagementError('invalid')
  const objectPath = `${version.courseId}/${version.id}/${lessonId}/${crypto.randomUUID()}.${extension}`
  const uploaded = await client.storage.from(bucket).upload(objectPath, file, { contentType: file.type, upsert: false })
  if (uploaded.error) check(null, uploaded.error)
  const metadata = await client.from('lesson_attachments').insert({ lesson_id: lessonId, bucket_id: bucket, object_path: objectPath, content_type: contentType, mime_type: file.type, size_bytes: file.size, display_name: file.name.slice(0, 240), created_by: userId })
  if (metadata.error) {
    const metadataError = metadata.error as NonNullable<ErrorLike>
    const confirmedFailure = typeof metadataError.status === 'number' || (typeof metadataError.code === 'string' && /^(?:[0-9A-Z]{5}|PGRST\d{3})$/.test(metadataError.code))
    if (!confirmedFailure) throw new TeacherManagementError('partial-upload')
    try {
      const cleanup = await client.storage.from(bucket).remove([objectPath])
      if (cleanup.error) throw new TeacherManagementError('partial-upload')
    } catch {
      throw new TeacherManagementError('partial-upload')
    }
    check(null, metadataError)
  }
  check(metadata.data, null)
}

export async function createDraftAssessment(version: ManagedCourseVersion, title: string, description: string, durationMinutes: number, client: SupabaseClient = getSupabaseAuthClient()): Promise<string> {
  const parentCanAcceptAssessmentDraft = version.status === 'draft' || version.status === 'published'
  if (!parentCanAcceptAssessmentDraft || !title.trim() || !Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 1440) throw new TeacherManagementError(!parentCanAcceptAssessmentDraft ? 'not-draft' : 'invalid')
  const auth = await client.auth.getUser(); if (auth.error) check(null, auth.error)
  currentId(auth.data.user)
  const result = await client.rpc('create_draft_assessment', {
    p_course_version_id: version.id,
    p_title: title.trim(),
    p_description: description.trim(),
    p_duration_minutes: durationMinutes,
  })
  const id = check<unknown>(result.data, result.error)
  if (typeof id !== 'string' || !id) throw new TeacherManagementError('unavailable')
  return id
}

function validateQuestion(question: NewAssessmentQuestion): void {
  if (!question.prompt.trim() || question.prompt.trim().length > 8000 || !Number.isFinite(question.points) || question.points <= 0 || question.points > 1000 || (question.explanation?.length ?? 0) > 8000) throw new TeacherManagementError('invalid')
  if (question.type === 'short_answer' ? !question.acceptedAnswers?.some((answer) => answer.trim()) : !question.options || question.options.length < 2 || (question.type === 'true_false' && question.options.length !== 2) || !Number.isInteger(question.correctOptionIndex) || question.correctOptionIndex! < 0 || question.correctOptionIndex! >= question.options.length) throw new TeacherManagementError('invalid')
  if (question.type !== 'short_answer' && question.options?.some((option) => !option.trim() || option.length > 4000)) throw new TeacherManagementError('invalid')
}

export async function loadDraftAssessmentEditor(assessmentVersionId: string, client: SupabaseClient = getSupabaseAuthClient()): Promise<AssessmentEditor> {
  if (!assessmentVersionId.trim()) throw new TeacherManagementError('invalid')
  const auth = await client.auth.getUser(); if (auth.error) check(null, auth.error)
  currentId(auth.data.user)
  const result = await client.rpc('get_draft_assessment_editor', { p_version_id: assessmentVersionId })
  const data = check<Record<string, unknown> | null>(result.data, result.error)
  if (!data || typeof data.id !== 'string' || typeof data.assessment_id !== 'string' || typeof data.updated_at !== 'string' || !Array.isArray(data.questions)) {
    throw new TeacherManagementError('unavailable')
  }
  const questions = data.questions.map((raw): AssessmentEditorQuestion => {
    if (!raw || typeof raw !== 'object') throw new TeacherManagementError('unavailable')
    const row = raw as Record<string, unknown>
    if (typeof row.id !== 'string' || typeof row.type !== 'string' || typeof row.prompt !== 'string' || !Array.isArray(row.options) || !Array.isArray(row.accepted_answers)) throw new TeacherManagementError('unavailable')
    const options = row.options.map((option) => {
      if (!option || typeof option !== 'object' || typeof (option as Record<string, unknown>).id !== 'string' || typeof (option as Record<string, unknown>).text !== 'string') throw new TeacherManagementError('unavailable')
      return { id: String((option as Record<string, unknown>).id), text: String((option as Record<string, unknown>).text) }
    })
    return {
      id: row.id,
      type: row.type,
      prompt: row.prompt,
      points: Number(row.points),
      position: Number(row.position),
      options,
      correctOptionId: typeof row.correct_option_id === 'string' ? row.correct_option_id : null,
      acceptedAnswers: row.accepted_answers.filter((answer): answer is string => typeof answer === 'string'),
      explanation: typeof row.explanation === 'string' ? row.explanation : '',
    }
  })
  return {
    id: data.id,
    assessmentId: data.assessment_id,
    versionNumber: Number(data.version_number),
    title: String(data.title ?? ''),
    description: String(data.description ?? ''),
    durationMinutes: Number(data.duration_minutes),
    status: String(data.status ?? ''),
    publishedAt: typeof data.published_at === 'string' ? data.published_at : null,
    updatedAt: data.updated_at,
    questions,
  }
}

export function validateAssessmentEditor(editor: AssessmentEditor): string[] {
  const issues: string[] = []
  if (!editor.title.trim() || editor.title.trim().length > 240) issues.push('أدخل عنوانًا من 1 إلى 240 حرفًا.')
  if (editor.description.length > 4000) issues.push('اختصر التعليمات إلى 4000 حرف أو أقل.')
  if (!Number.isInteger(editor.durationMinutes) || editor.durationMinutes < 1 || editor.durationMinutes > 1440) issues.push('حدد مدة صحيحة من دقيقة إلى 1440 دقيقة.')
  if (!editor.questions.length) issues.push('أضف سؤالًا واحدًا على الأقل.')
  editor.questions.forEach((question, index) => {
    const prefix = `السؤال ${index + 1}: `
    if (!question.prompt.trim() || question.prompt.trim().length > 8000) issues.push(`${prefix}أدخل نصًا من 1 إلى 8000 حرف.`)
    if (!Number.isFinite(question.points) || question.points <= 0 || question.points > 1000) issues.push(`${prefix}حدد درجة أكبر من صفر ولا تتجاوز 1000.`)
    if (question.type === 'multiple_choice' && (question.options.length < 2 || !question.correctOptionId || !question.options.some((option) => option.id === question.correctOptionId))) issues.push(`${prefix}أضف خيارين على الأقل وحدد الإجابة الصحيحة.`)
    else if (question.type === 'true_false' && (question.options.length !== 2 || !question.correctOptionId || !question.options.some((option) => option.id === question.correctOptionId))) issues.push(`${prefix}أضف خيارين وحدد الإجابة الصحيحة.`)
    else if (question.type === 'short_answer' && !question.acceptedAnswers.some((answer) => answer.trim())) issues.push(`${prefix}أضف إجابة مقبولة واحدة على الأقل.`)
  })
  if (editor.questions.reduce((sum, question) => sum + question.points, 0) <= 0) issues.push('يجب أن يكون مجموع الدرجات أكبر من صفر.')
  return issues
}

export async function saveDraftAssessmentSettings(
  editor: AssessmentEditor,
  settings: Pick<AssessmentEditor, 'title' | 'description' | 'durationMinutes'>,
  client: SupabaseClient = getSupabaseAuthClient(),
): Promise<string> {
  if (!editor.id || editor.status !== 'draft' || !settings.title.trim() || settings.title.trim().length > 240 || settings.description.length > 4000 || !Number.isInteger(settings.durationMinutes) || settings.durationMinutes < 1 || settings.durationMinutes > 1440) throw new TeacherManagementError(editor.status !== 'draft' ? 'not-draft' : 'invalid')
  const auth = await client.auth.getUser(); if (auth.error) check(null, auth.error)
  currentId(auth.data.user)
  const result = await client.from('assessment_versions').update({ title: settings.title.trim(), description: settings.description.trim(), duration_minutes: settings.durationMinutes })
    .eq('id', editor.id).eq('status', 'draft').eq('updated_at', editor.updatedAt).select('updated_at').maybeSingle()
  const row = check<Record<string, unknown> | null>(result.data, result.error)
  if (!row || typeof row.updated_at !== 'string') throw new TeacherManagementError('conflict')
  return row.updated_at
}

export async function saveDraftAssessmentQuestion(
  assessmentVersionId: string,
  expectedUpdatedAt: string,
  question: NewAssessmentQuestion,
  questionId: string | null = null,
  client: SupabaseClient = getSupabaseAuthClient(),
): Promise<void> {
  if (!assessmentVersionId.trim() || !expectedUpdatedAt) throw new TeacherManagementError('invalid')
  validateQuestion(question)
  const auth = await client.auth.getUser(); if (auth.error) check(null, auth.error)
  currentId(auth.data.user)
  const result = await client.rpc('save_draft_assessment_question', {
    p_version_id: assessmentVersionId,
    p_question_id: questionId,
    p_question_type: question.type,
    p_prompt: question.prompt.trim(),
    p_points: question.points,
    p_options: question.type === 'short_answer' ? [] : question.options!.map((option) => option.trim()),
    p_correct_option_index: question.type === 'short_answer' ? null : question.correctOptionIndex! + 1,
    p_accepted_text_answers: question.type === 'short_answer' ? question.acceptedAnswers!.map((answer) => answer.trim()).filter(Boolean) : [],
    p_explanation: question.explanation?.trim() ?? '',
    p_expected_updated_at: expectedUpdatedAt,
  })
  check(result.data, result.error)
}

export async function addDraftAssessmentQuestion(assessmentVersionId: string, question: NewAssessmentQuestion, client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  const editor = await loadDraftAssessmentEditor(assessmentVersionId, client)
  return saveDraftAssessmentQuestion(assessmentVersionId, editor.updatedAt, question, null, client)
}

export async function deleteDraftAssessmentQuestion(assessmentVersionId: string, questionId: string, expectedUpdatedAt: string, client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  if (!assessmentVersionId.trim() || !questionId.trim() || !expectedUpdatedAt) throw new TeacherManagementError('invalid')
  const auth = await client.auth.getUser(); if (auth.error) check(null, auth.error)
  currentId(auth.data.user)
  const result = await client.rpc('delete_draft_assessment_question', { p_version_id: assessmentVersionId, p_question_id: questionId, p_expected_updated_at: expectedUpdatedAt })
  check(result.data, result.error)
}

export async function moveDraftAssessmentQuestion(assessmentVersionId: string, questionId: string, direction: 'up' | 'down', expectedUpdatedAt: string, client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  if (!assessmentVersionId.trim() || !questionId.trim() || !expectedUpdatedAt || !['up', 'down'].includes(direction)) throw new TeacherManagementError('invalid')
  const auth = await client.auth.getUser(); if (auth.error) check(null, auth.error)
  currentId(auth.data.user)
  const result = await client.rpc('move_draft_assessment_question', {
    p_version_id: assessmentVersionId,
    p_question_id: questionId,
    p_direction: direction,
    p_expected_updated_at: expectedUpdatedAt,
  })
  check(result.data, result.error)
}

export async function publishDraftAssessment(assessmentVersionId: string, client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  if (!assessmentVersionId.trim()) throw new TeacherManagementError('invalid')
  const auth = await client.auth.getUser(); if (auth.error) check(null, auth.error)
  currentId(auth.data.user)
  const statusResult = await client.from('assessment_versions').select('id,status').eq('id', assessmentVersionId).maybeSingle()
  const statusRow = check<Record<string, unknown> | null>(statusResult.data, statusResult.error)
  if (!statusRow || statusRow.status !== 'draft') throw new TeacherManagementError('not-draft')
  const editor = await loadDraftAssessmentEditor(assessmentVersionId, client)
  if (editor.status !== 'draft') throw new TeacherManagementError('not-draft')
  if (validateAssessmentEditor(editor).length) throw new TeacherManagementError('invalid')
  const result = await client.rpc('publish_assessment_version', { p_version_id: assessmentVersionId })
  check(result.data, result.error)
}

export async function submitTeacherCourseForReview(version: ManagedCourseVersion, client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  if (version.status !== 'draft') throw new TeacherManagementError('not-draft')
  const result = await client.rpc('submit_course_version_for_review', { p_version_id: version.id })
  check(result.data, result.error)
}
