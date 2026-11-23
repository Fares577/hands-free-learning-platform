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
