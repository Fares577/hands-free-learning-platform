import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseAuthClient } from '../auth/supabaseClient'

export type StudentCourse = {
  id: string
  courseId: string
  title: string
  description: string
  iconKey: string | null
  source: 'public' | 'class'
}

export type StudentCoursesResult =
  | { status: 'success'; courses: StudentCourse[] }
  | { status: 'empty'; courses: [] }
export type StudentCourseProgress = {
  courseVersionId: string
  totalLessons: number
  completedLessons: number
  percent: number
  nextLessonId: string | null
  nextLessonTitle: string | null
}

export type StudentCoursesFailureKind = 'access-denied' | 'unavailable'
export type StudentClassInvitation = { id: string; classId: string; className: string; expiresAt: string }

export class StudentCoursesError extends Error {
  readonly kind: StudentCoursesFailureKind

  constructor(kind: StudentCoursesFailureKind) {
    super(kind === 'access-denied' ? 'Student catalog access was denied.' : 'Student catalog could not be loaded.')
    this.name = 'StudentCoursesError'
    this.kind = kind
  }
}

type QueryError = { code?: string; status?: number } | null
type CourseVersionRow = {
  id?: unknown
  course_id?: unknown
  title?: unknown
  description?: unknown
  icon_key?: unknown
  status?: unknown
}
type AssignedCourseRow = { course_version?: CourseVersionRow | CourseVersionRow[] | null }

function isAccessDenied(error: QueryError): boolean {
  return error?.status === 401 || error?.status === 403 || error?.code === '42501'
}

function fail(error: QueryError): never {
  throw new StudentCoursesError(isAccessDenied(error) ? 'access-denied' : 'unavailable')
}

function mapVersion(row: CourseVersionRow, source: StudentCourse['source']): StudentCourse | null {
  if (row.status !== 'published' || typeof row.id !== 'string' || typeof row.course_id !== 'string' || typeof row.title !== 'string') return null
  return {
    id: row.id,
    courseId: row.course_id,
    title: row.title,
    description: typeof row.description === 'string' ? row.description : '',
    iconKey: typeof row.icon_key === 'string' ? row.icon_key : null,
    source,
  }
}

/** Reads only catalog rows visible to the signed-in user through the existing Supabase session and RLS. */
export async function loadStudentCourses(client: SupabaseClient = getSupabaseAuthClient()): Promise<StudentCoursesResult> {
  let authResult: Awaited<ReturnType<typeof client.auth.getUser>>
  try {
    authResult = await client.auth.getUser()
  } catch {
    return fail({ status: 503 })
  }
  if (authResult.error) return fail(authResult.error)
  const userId = authResult.data.user?.id
  if (!userId) return fail({ status: 401 })

  let enrollmentResult
  try {
    enrollmentResult = await client
      .from('class_enrollments')
      .select('class_id')
      .eq('student_id', userId)
      .eq('status', 'active')
  } catch {
    return fail({ status: 503 })
  }
  if (enrollmentResult.error) return fail(enrollmentResult.error)

  const classIds = [...new Set((enrollmentResult.data ?? [])
    .map((row: { class_id?: unknown }) => row.class_id)
    .filter((id: unknown): id is string => typeof id === 'string'))]

  let publicResult
  try {
    publicResult = await client
      .from('course_versions')
      .select('id,course_id,title,description,icon_key,status,courses!inner(scope,archived_at,current_published_version_id)')
      .eq('status', 'published')
      .eq('courses.scope', 'public')
      .is('courses.archived_at', null)
  } catch {
    return fail({ status: 503 })
  }
  if (publicResult.error) return fail(publicResult.error)

  let assignedRows: AssignedCourseRow[] = []
  if (classIds.length) {
    let assignmentResult
    try {
      assignmentResult = await client
        .from('class_courses')
        .select('course_version:course_versions!class_courses_course_id_course_version_id_fkey!inner(id,course_id,title,description,icon_key,status,published_at)')
        .in('class_id', classIds)
        .is('unassigned_at', null)
        .eq('course_version.status', 'published')
    } catch {
      return fail({ status: 503 })
    }
    if (assignmentResult.error) return fail(assignmentResult.error)
    assignedRows = (assignmentResult.data ?? []) as AssignedCourseRow[]
  }

  const byVersion = new Map<string, StudentCourse>()
  for (const row of (publicResult.data ?? []) as CourseVersionRow[]) {
    const course = mapVersion(row, 'public')
    if (course) byVersion.set(course.id, course)
  }
  for (const assignment of assignedRows) {
    const versions = Array.isArray(assignment.course_version) ? assignment.course_version : [assignment.course_version]
    for (const version of versions) {
      if (!version) continue
      const course = mapVersion(version, 'class')
      if (course && !byVersion.has(course.id)) byVersion.set(course.id, course)
    }
  }

  const courses = [...byVersion.values()].sort((left, right) => left.title.localeCompare(right.title, 'ar'))
  return courses.length ? { status: 'success', courses } : { status: 'empty', courses: [] }
}

/** Loads lightweight lesson completion summaries for the visible published course versions. */
export async function loadStudentCourseProgress(courses: readonly StudentCourse[], client: SupabaseClient = getSupabaseAuthClient()): Promise<Record<string, StudentCourseProgress>> {
  if (!courses.length) return {}
  let authResult: Awaited<ReturnType<typeof client.auth.getUser>>
  try { authResult = await client.auth.getUser() } catch { return fail({ status: 503 }) }
  if (authResult.error) return fail(authResult.error)
  const studentId = authResult.data.user?.id
  if (!studentId) return fail({ status: 401 })
  const versionIds = [...new Set(courses.map((course) => course.id))]

  let moduleResult
  let lessonResult
  let completionResult
  try {
    [moduleResult, lessonResult, completionResult] = await Promise.all([
      client.from('course_modules').select('id,course_version_id,position').in('course_version_id', versionIds).order('position', { ascending: true }),
      client.from('lessons').select('id,course_version_id,module_id,title,position').in('course_version_id', versionIds).is('archived_at', null).order('position', { ascending: true }),
      client.from('lesson_completions').select('lesson_id,course_version_id').eq('student_id', studentId).in('course_version_id', versionIds),
    ])
  } catch { return fail({ status: 503 }) }
  if (moduleResult.error) return fail(moduleResult.error)
  if (lessonResult.error) return fail(lessonResult.error)
  if (completionResult.error) return fail(completionResult.error)

  const modules = (moduleResult.data ?? []) as Array<{ id: string; course_version_id: string; position: number }>
  const lessons = (lessonResult.data ?? []) as Array<{ id: string; course_version_id: string; module_id: string; title: string; position: number }>
  const completed = new Set(((completionResult.data ?? []) as Array<{ lesson_id: string; course_version_id: string }>).map((row) => `${row.course_version_id}:${row.lesson_id}`))
  const modulePositions = new Map(modules.map((module) => [module.id, module.position]))
  const summaries: Record<string, StudentCourseProgress> = {}

  for (const course of courses) {
    const courseLessons = lessons
      .filter((lesson) => lesson.course_version_id === course.id)
      .sort((left, right) => (modulePositions.get(left.module_id) ?? 0) - (modulePositions.get(right.module_id) ?? 0) || left.position - right.position)
    const completedLessons = courseLessons.filter((lesson) => completed.has(`${course.id}:${lesson.id}`)).length
    const nextLesson = courseLessons.find((lesson) => !completed.has(`${course.id}:${lesson.id}`))
    summaries[course.id] = {
      courseVersionId: course.id,
      totalLessons: courseLessons.length,
      completedLessons,
      percent: courseLessons.length ? Math.round(completedLessons / courseLessons.length * 100) : 0,
      nextLessonId: nextLesson?.id ?? null,
      nextLessonTitle: nextLesson?.title ?? null,
    }
  }
  return summaries
}

export async function joinClassByCode(joinCode: string, client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  if (!/^[A-Za-z0-9-]{8,48}$/.test(joinCode.trim())) throw new StudentCoursesError('unavailable')
  const auth = await client.auth.getUser()
  const userId = auth.data.user?.id
  if (auth.error || !userId) fail({ status: 401 })
  const role = await client.from('user_roles').select('role').eq('user_id', userId).eq('role', 'student').is('revoked_at', null)
  if (role.error) fail(role.error)
  if (!(role.data ?? []).length) fail({ status: 403 })
  const result = await client.rpc('request_class_join', { p_join_code: joinCode.trim() })
  if (result.error) fail(result.error)
}

export async function loadStudentInvitations(client: SupabaseClient = getSupabaseAuthClient()): Promise<StudentClassInvitation[]> {
  const auth = await client.auth.getUser()
  const userId = auth.data.user?.id
  if (auth.error || !userId) fail({ status: 401 })
  const result = await client.from('class_invitations').select('id,class_id,expires_at,classes!inner(name,archived_at)').eq('invited_student_id', userId).eq('status', 'pending').order('created_at', { ascending: false })
  if (result.error) fail(result.error)
  return ((result.data ?? []) as Array<Record<string, unknown>>).flatMap((row) => {
    if (Date.parse(String(row.expires_at)) <= Date.now()) return []
    const classData = row.classes as Record<string, unknown> | null
    if (!classData || classData.archived_at) return []
    return [{ id: String(row.id), classId: String(row.class_id), className: String(classData.name), expiresAt: String(row.expires_at) }]
  })
}

export async function respondToClassInvitation(invitationId: string, accept: boolean, client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  if (!invitationId.trim()) throw new StudentCoursesError('unavailable')
  const auth = await client.auth.getUser()
  if (auth.error || !auth.data.user) fail({ status: 401 })
  const result = await client.rpc('respond_to_class_invitation', { p_invitation_id: invitationId, p_accept: accept })
  if (result.error) fail(result.error)
}
