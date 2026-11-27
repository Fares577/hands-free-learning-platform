import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseAuthClient } from '../auth/supabaseClient'

export type ManagedCourse = { id: string; slug: string; scope: 'public' | 'class'; versions: ManagedCourseVersion[] }
export type ManagedCourseVersion = { id: string; courseId: string; versionNumber: number; title: string; description: string; status: string; publishedAt: string | null }
export type ManagedModule = { id: string; title: string; description: string; position: number }
export type ManagedLesson = { id: string; moduleId: string; title: string; description: string; durationMinutes: number; lessonMode: string; contentType: string; position: number; contents: Array<{ id: string; body: string; contentType: string; position: number }>; attachments: Array<{ name: string; contentType: string; sizeBytes: number }> }
export type TeacherWorkspace = { version: ManagedCourseVersion; modules: ManagedModule[]; lessons: ManagedLesson[] }
export type NewAssessmentQuestion = { type: 'multiple_choice' | 'true_false' | 'short_answer'; prompt: string; points: number; options?: string[]; correctOptionIndex?: number; acceptedAnswers?: string[]; explanation?: string }

export class TeacherManagementError extends Error {
  readonly kind: 'access-denied' | 'unavailable' | 'invalid' | 'not-draft' | 'partial-upload' | 'unsupported-content'
  constructor(kind: TeacherManagementError['kind']) { super(kind); this.kind = kind; this.name = 'TeacherManagementError' }
}
type ErrorLike = { code?: string; status?: number } | null
function check<T>(data: unknown, error: ErrorLike): T {
  if (error) {
    if (error.status === 401 || error.status === 403 || error.code === '42501') throw new TeacherManagementError('access-denied')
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
  const [moduleResult, lessonResult] = await Promise.all([
    client.from('course_modules').select('id,title,description,position').eq('course_version_id', version.id).order('position', { ascending: true }),
    client.from('lessons').select('id,module_id,title,description,duration_minutes,lesson_mode,content_type,position').eq('course_version_id', version.id).is('archived_at', null).order('position', { ascending: true }),
  ])
  const modules = check<Array<Record<string, unknown>>>(moduleResult.data ?? [], moduleResult.error).map((row) => ({ id: String(row.id), title: String(row.title), description: String(row.description ?? ''), position: Number(row.position) }))
  const lessons = check<Array<Record<string, unknown>>>(lessonResult.data ?? [], lessonResult.error)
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
  return { version, modules, lessons: lessons.map((row) => ({
    id: String(row.id), moduleId: String(row.module_id), title: String(row.title), description: String(row.description ?? ''),
    durationMinutes: Number(row.duration_minutes), lessonMode: String(row.lesson_mode), contentType: String(row.content_type), position: Number(row.position),
    contents: contents.filter((content) => content.lesson_id === row.id).map((content) => ({ id: String(content.id), body: String(content.body), contentType: String(content.content_type), position: Number(content.block_position) })),
    attachments: attachments.filter((attachment) => attachment.lesson_id === row.id).map((attachment) => ({ name: String(attachment.display_name), contentType: String(attachment.content_type), sizeBytes: Number(attachment.size_bytes) })),
  })) }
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
  const userId = currentId(auth.data.user)
  const assessmentResult = await client.from('assessments').insert({ course_id: version.courseId, course_version_id: version.id, created_by: userId }).select('id').single()
  const assessment = check<{ id: string }>(assessmentResult.data, assessmentResult.error)
  const newVersion = await client.from('assessment_versions').insert({ assessment_id: assessment.id, version_number: 1, title: title.trim(), description: description.trim(), duration_minutes: durationMinutes, status: 'draft' }).select('id').single()
  return check<{ id: string }>(newVersion.data, newVersion.error).id
}

export async function addDraftAssessmentQuestion(assessmentVersionId: string, question: NewAssessmentQuestion, client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  if (!question.prompt.trim() || !Number.isFinite(question.points) || question.points <= 0) throw new TeacherManagementError('invalid')
  if (question.type === 'short_answer' ? !question.acceptedAnswers?.some((answer) => answer.trim()) : !question.options || question.options.length < 2 || (question.type === 'true_false' && question.options.length !== 2) || question.correctOptionIndex === undefined || question.correctOptionIndex < 0 || question.correctOptionIndex >= question.options.length) throw new TeacherManagementError('invalid')
  const auth = await client.auth.getUser(); if (auth.error) check(null, auth.error)
  const version = await client.from('assessment_versions').select('id,status,assessment_id').eq('id', assessmentVersionId).maybeSingle()
  const versionRow = check<Record<string, unknown> | null>(version.data, version.error)
  if (!versionRow || versionRow.status !== 'draft') throw new TeacherManagementError('not-draft')
  const questionsResult = await client.from('assessment_questions').select('position').eq('assessment_version_id', assessmentVersionId).order('position', { ascending: false }).limit(1)
  const position = (check<Array<{ position: number }>>(questionsResult.data ?? [], questionsResult.error)[0]?.position ?? 0) + 1
  const questionResult = await client.from('assessment_questions').insert({ assessment_version_id: assessmentVersionId, question_type: question.type, prompt: question.prompt.trim(), points: question.points, position }).select('id').single()
  const row = check<{ id: string }>(questionResult.data, questionResult.error)
  let correctOptionId: string | null = null
  if (question.type !== 'short_answer') {
    const options = await client.from('assessment_options').insert(question.options!.map((option, index) => ({ question_id: row.id, option_text: option.trim(), position: index + 1 }))).select('id,position')
    const created = check<Array<{ id: string; position: number }>>(options.data, options.error)
    correctOptionId = created.find((option) => option.position === question.correctOptionIndex! + 1)?.id ?? null
  }
  const key = await client.rpc('set_assessment_answer_key', { p_question_id: row.id, p_correct_option_id: correctOptionId, p_acceptable_text_answers: question.type === 'short_answer' ? question.acceptedAnswers!.map((answer) => answer.trim()).filter(Boolean) : [], p_explanation: question.explanation?.trim() ?? '' })
  check(key.data, key.error)
}

export async function submitTeacherCourseForReview(version: ManagedCourseVersion, client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  if (version.status !== 'draft') throw new TeacherManagementError('not-draft')
  const result = await client.rpc('submit_course_version_for_review', { p_version_id: version.id })
  check(result.data, result.error)
}
