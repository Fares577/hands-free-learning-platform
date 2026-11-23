import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseAuthClient } from '../auth/supabaseClient'
import type { StudentCourse } from './studentCoursesProvider'

export type StudentLessonContent = { id: string; contentType: 'text' | 'pdf' | 'image' | 'video' | 'presentation' | 'audio'; body: string; position: number }
export type StudentLessonAttachment = { id: string; displayName: string; mimeType: string; contentType: string; sizeBytes: number; url: string }
export type StudentLesson = {
  id: string
  moduleId: string
  title: string
  description: string
  durationMinutes: number
  lessonMode: 'reading' | 'practice' | 'video_summary'
  contentType: 'text' | 'pdf' | 'image' | 'video' | 'presentation' | 'audio'
  position: number
  contents: StudentLessonContent[]
  attachments: StudentLessonAttachment[]
  completed: boolean
  completedAt: string | null
}
export type StudentLessonModule = { id: string; title: string; description: string; position: number; lessons: StudentLesson[] }
export type StudentCourseLearning = {
  course: StudentCourse
  modules: StudentLessonModule[]
  totalLessons: number
  completedLessons: number
  percent: number
  lastActivityAt: string | null
}
export type StudentLessonsResult = { status: 'success'; data: StudentCourseLearning } | { status: 'empty'; data: StudentCourseLearning }
export type StudentLessonsFailureKind = 'access-denied' | 'unavailable'

export class StudentLessonsError extends Error {
  readonly kind: StudentLessonsFailureKind

  constructor(kind: StudentLessonsFailureKind) {
    super(kind === 'access-denied' ? 'Student lesson access was denied.' : 'Student lessons could not be loaded.')
    this.name = 'StudentLessonsError'
    this.kind = kind
  }
}

type QueryError = { code?: string; status?: number } | null
type CourseVersionRow = { id: string; course_id: string; title: string; description: string; icon_key: string | null; status: string }
type ModuleRow = { id: string; title: string; description: string; position: number }
type LessonRow = { id: string; module_id: string; title: string; description: string; duration_minutes: number; lesson_mode: StudentLesson['lessonMode']; content_type: StudentLesson['contentType']; position: number }
type ContentRow = { id: string; lesson_id: string; block_position: number; content_type: StudentLessonContent['contentType']; body: string }
type AttachmentRow = { id: string; lesson_id: string; bucket_id: 'lesson-documents' | 'lesson-media'; object_path: string; display_name: string; mime_type: string; content_type: string; size_bytes: number }
type CompletionRow = { lesson_id: string; completed_at: string }
type ProgressRow = { completed_lessons: number; last_activity_at: string | null }

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function isAccessDenied(error: QueryError): boolean {
  return error?.status === 401 || error?.status === 403 || error?.code === '42501'
}

function fail(error: QueryError): never {
  throw new StudentLessonsError(isAccessDenied(error) ? 'access-denied' : 'unavailable')
}

function validateId(id: string): boolean {
  return uuidPattern.test(id)
}

async function currentStudentId(client: SupabaseClient): Promise<string> {
  let result: Awaited<ReturnType<typeof client.auth.getUser>>
  try { result = await client.auth.getUser() } catch { return fail({ status: 503 }) }
  if (result.error) return fail(result.error)
  const userId = result.data.user?.id
  if (!userId) return fail({ status: 401 })
  return userId
}

function makeCourse(row: CourseVersionRow, source: StudentCourse['source']): StudentCourse | null {
  if (row.status !== 'published' || !validateId(row.id) || !validateId(row.course_id) || !row.title) return null
  return { id: row.id, courseId: row.course_id, title: row.title, description: row.description ?? '', iconKey: row.icon_key, source }
}

function mapLessonProgress(totalLessons: number, completedLessonIds: Iterable<string>) {
  const completedLessons = new Set(completedLessonIds).size
  return { completedLessons, percent: totalLessons ? Math.round(completedLessons / totalLessons * 100) : 0 }
}

/** Fetches lesson data only through the signed-in user's normal PostgREST/Storage RLS session. */
export async function loadStudentCourseLessons(course: StudentCourse, client: SupabaseClient = getSupabaseAuthClient()): Promise<StudentLessonsResult> {
  if (!validateId(course.id) || !validateId(course.courseId)) fail({ code: '42501' })
  const userId = await currentStudentId(client)

  let versionResult
  try {
    versionResult = await client.from('course_versions')
      .select('id,course_id,title,description,icon_key,status')
      .eq('id', course.id).eq('status', 'published').maybeSingle()
  } catch { return fail({ status: 503 }) }
  if (versionResult.error) return fail(versionResult.error)
  const version = versionResult.data as CourseVersionRow | null
  const accessibleCourse = version && makeCourse(version, course.source)
  if (!accessibleCourse || accessibleCourse.courseId !== course.courseId) fail({ status: 403 })

  let moduleResult
  let lessonResult
  try {
    [moduleResult, lessonResult] = await Promise.all([
      client.from('course_modules').select('id,title,description,position').eq('course_version_id', course.id).order('position'),
      client.from('lessons').select('id,module_id,title,description,duration_minutes,lesson_mode,content_type,position')
        .eq('course_version_id', course.id).is('archived_at', null).order('position'),
    ])
  } catch { return fail({ status: 503 }) }
  if (moduleResult.error) return fail(moduleResult.error)
  if (lessonResult.error) return fail(lessonResult.error)

  const modules = (moduleResult.data ?? []) as ModuleRow[]
  const lessons = (lessonResult.data ?? []) as LessonRow[]
  const lessonIds = lessons.map((lesson) => lesson.id)
  let contents: ContentRow[] = []
  let attachments: AttachmentRow[] = []
  let completions: CompletionRow[] = []
  let progressSummary: ProgressRow | null = null

  if (lessonIds.length) {
    let contentResult
    let attachmentResult
    let completionResult
    let progressResult
    try {
      [contentResult, attachmentResult, completionResult, progressResult] = await Promise.all([
        client.from('lesson_contents').select('id,lesson_id,block_position,content_type,body').in('lesson_id', lessonIds).order('block_position'),
        client.from('lesson_attachments').select('id,lesson_id,bucket_id,object_path,display_name,mime_type,content_type,size_bytes').in('lesson_id', lessonIds).order('created_at'),
        client.from('lesson_completions').select('lesson_id,completed_at').eq('student_id', userId).eq('course_version_id', course.id).in('lesson_id', lessonIds),
        client.from('student_progress').select('completed_lessons,last_activity_at').eq('student_id', userId).eq('course_version_id', course.id).maybeSingle(),
      ])
    } catch { return fail({ status: 503 }) }
    if (contentResult.error) return fail(contentResult.error)
    if (attachmentResult.error) return fail(attachmentResult.error)
    if (completionResult.error) return fail(completionResult.error)
    if (progressResult.error) return fail(progressResult.error)
    contents = (contentResult.data ?? []) as ContentRow[]
    attachments = (attachmentResult.data ?? []) as AttachmentRow[]
    completions = (completionResult.data ?? []) as CompletionRow[]
    progressSummary = progressResult.data as ProgressRow | null
  }

  const completionByLesson = new Map(completions.map((completion) => [completion.lesson_id, completion.completed_at]))
  const contentByLesson = new Map<string, StudentLessonContent[]>()
  for (const content of contents) {
    const list = contentByLesson.get(content.lesson_id) ?? []
    list.push({ id: content.id, contentType: content.content_type, body: content.body, position: content.block_position })
    contentByLesson.set(content.lesson_id, list)
  }

  const attachmentByLesson = new Map<string, StudentLessonAttachment[]>()
  for (const attachment of attachments) {
    let signed
    try { signed = await client.storage.from(attachment.bucket_id).createSignedUrl(attachment.object_path, 300) } catch { return fail({ status: 503 }) }
    if (signed.error) return fail(signed.error)
    const list = attachmentByLesson.get(attachment.lesson_id) ?? []
    list.push({ id: attachment.id, displayName: attachment.display_name, mimeType: attachment.mime_type, contentType: attachment.content_type, sizeBytes: Number(attachment.size_bytes), url: signed.data.signedUrl })
    attachmentByLesson.set(attachment.lesson_id, list)
  }

  const lessonsByModule = new Map<string, StudentLesson[]>()
  for (const lesson of lessons) {
    const list = lessonsByModule.get(lesson.module_id) ?? []
    list.push({
      id: lesson.id, moduleId: lesson.module_id, title: lesson.title, description: lesson.description,
      durationMinutes: lesson.duration_minutes, lessonMode: lesson.lesson_mode, contentType: lesson.content_type,
      position: lesson.position, contents: (contentByLesson.get(lesson.id) ?? []).sort((a, b) => a.position - b.position),
      attachments: attachmentByLesson.get(lesson.id) ?? [], completed: completionByLesson.has(lesson.id),
      completedAt: completionByLesson.get(lesson.id) ?? null,
    })
    lessonsByModule.set(lesson.module_id, list)
  }

  const mappedModules = modules.map((module) => ({
    id: module.id, title: module.title, description: module.description, position: module.position,
    lessons: (lessonsByModule.get(module.id) ?? []).sort((a, b) => a.position - b.position),
  }))
  const totalLessons = mappedModules.reduce((sum, module) => sum + module.lessons.length, 0)
  const completedIds = mappedModules.flatMap((module) => module.lessons.filter((lesson) => lesson.completed).map((lesson) => lesson.id))
  const progress = mapLessonProgress(totalLessons, completedIds)
  const data: StudentCourseLearning = {
    course: accessibleCourse, modules: mappedModules, totalLessons, ...progress,
    lastActivityAt: progressSummary?.last_activity_at ?? null,
  }
  return totalLessons ? { status: 'success', data } : { status: 'empty', data }
}

/** Calls the existing idempotent RPC; its security-definer checks the current student and course access. */
export async function completeStudentLesson(courseVersionId: string, lessonId: string, client: SupabaseClient = getSupabaseAuthClient()) {
  if (!validateId(courseVersionId) || !validateId(lessonId)) fail({ code: '42501' })
  const userId = await currentStudentId(client)

  let lessonResult
  try {
    lessonResult = await client.from('lessons').select('id')
      .eq('id', lessonId).eq('course_version_id', courseVersionId).is('archived_at', null).maybeSingle()
  } catch { return fail({ status: 503 }) }
  if (lessonResult.error) return fail(lessonResult.error)
  if (!lessonResult.data) fail({ status: 403 })

  let existingResult
  try {
    existingResult = await client.from('lesson_completions').select('lesson_id')
      .eq('student_id', userId).eq('course_version_id', courseVersionId).eq('lesson_id', lessonId).maybeSingle()
  } catch { return fail({ status: 503 }) }
  if (existingResult.error) return fail(existingResult.error)
  if (existingResult.data) return { status: 'already-complete' as const }

  let rpcResult
  try { rpcResult = await client.rpc('complete_lesson', { p_lesson_id: lessonId }) } catch { return fail({ status: 503 }) }
  if (rpcResult.error) return fail(rpcResult.error)
  if (typeof rpcResult.data !== 'boolean') return fail({ code: 'PGRST102' })
  return rpcResult.data ? { status: 'completed' as const } : { status: 'already-complete' as const }
}
