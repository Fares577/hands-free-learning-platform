import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseAuthClient } from '../auth/supabaseClient'

export class ClassManagementError extends Error {
  readonly kind: 'access-denied' | 'not-authenticated' | 'invalid' | 'unavailable'
  constructor(kind: ClassManagementError['kind']) { super(kind); this.kind = kind; this.name = 'ClassManagementError' }
}
export type ManagedClass = { id: string; name: string; description: string; createdAt: string }
export type ClassMember = { enrollmentId: string; studentId: string; displayName: string; status: 'pending' | 'active' | 'rejected' | 'removed' }
export type ClassInvitation = { id: string; studentId: string; status: string; expiresAt: string }
export type AssignableCourseVersion = { id: string; courseId: string; slug: string; title: string; versionNumber: number }
export type ClassCourseAssignment = AssignableCourseVersion & { assignmentId: string; assignedAt: string }
type DbError = { code?: string; status?: number } | null
function check<T>(data: unknown, error: DbError): T {
  if (error) {
    if (error.status === 401) throw new ClassManagementError('not-authenticated')
    if (error.status === 403 || error.code === '42501') throw new ClassManagementError('access-denied')
    if (error.code === '22023' || error.code === '23514' || error.code === '23505') throw new ClassManagementError('invalid')
    throw new ClassManagementError('unavailable')
  }
  return data as T
}
async function assertTeacher(client: SupabaseClient): Promise<string> {
  const auth = await client.auth.getUser()
  if (auth.error || !auth.data.user) throw new ClassManagementError('not-authenticated')
  const role = await client.from('user_roles').select('role').eq('user_id', auth.data.user.id).eq('role', 'teacher').is('revoked_at', null)
  if (!check<Array<{ role: string }>>(role.data ?? [], role.error).some((item) => item.role === 'teacher')) throw new ClassManagementError('access-denied')
  return auth.data.user.id
}

function relatedRecord(value: unknown): Record<string, unknown> | null {
  const row = Array.isArray(value) ? value[0] : value
  return row && typeof row === 'object' ? row as Record<string, unknown> : null
}

export async function loadManagedClasses(client: SupabaseClient = getSupabaseAuthClient()): Promise<ManagedClass[]> {
  await assertTeacher(client)
  const result = await client.from('classes').select('id,name,description,created_at').is('archived_at', null).order('created_at', { ascending: false })
  return check<Array<Record<string, unknown>>>(result.data ?? [], result.error).map((row) => ({ id: String(row.id), name: String(row.name), description: String(row.description ?? ''), createdAt: String(row.created_at) }))
}

/** Published versions visible to the current teacher and eligible for assignment by the server RPC. */
export async function loadAssignableCourseVersions(client: SupabaseClient = getSupabaseAuthClient()): Promise<AssignableCourseVersion[]> {
  const userId = await assertTeacher(client)
  const result = await client.from('course_versions')
    .select('id,course_id,version_number,title,courses!inner(slug,scope,owner_teacher_id,archived_at)')
    .eq('status', 'published')
    .is('courses.archived_at', null)
    .order('title', { ascending: true })
  return check<Array<Record<string, unknown>>>(result.data ?? [], result.error).flatMap((row) => {
    const course = relatedRecord(row.courses)
    if (!course || (course.scope !== 'public' && course.owner_teacher_id !== userId)) return []
    return [{
      id: String(row.id), courseId: String(row.course_id), slug: String(course.slug),
      title: String(row.title), versionNumber: Number(row.version_number),
    }]
  })
}

export async function loadClassCourseAssignments(classId: string, client: SupabaseClient = getSupabaseAuthClient()): Promise<ClassCourseAssignment[]> {
  if (!classId.trim()) throw new ClassManagementError('invalid')
  await assertTeacher(client)
  const result = await client.from('class_courses')
    .select('id,course_id,course_version_id,assigned_at,course_version:course_versions!class_courses_course_id_course_version_id_fkey!inner(id,title,version_number,courses!inner(slug))')
    .eq('class_id', classId)
    .is('unassigned_at', null)
    .order('assigned_at', { ascending: true })
  return check<Array<Record<string, unknown>>>(result.data ?? [], result.error).flatMap((row) => {
    const version = relatedRecord(row.course_version)
    const course = relatedRecord(version?.courses)
    if (!version || !course) return []
    return [{
      assignmentId: String(row.id), id: String(version.id), courseId: String(row.course_id),
      slug: String(course.slug), title: String(version.title), versionNumber: Number(version.version_number),
      assignedAt: String(row.assigned_at),
    }]
  })
}

export async function assignCourseToClass(classId: string, courseId: string, versionId: string, client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  if (!classId.trim() || !courseId.trim() || !versionId.trim()) throw new ClassManagementError('invalid')
  await assertTeacher(client)
  const result = await client.rpc('assign_course_to_class', { p_class_id: classId, p_course_id: courseId, p_version_id: versionId })
  check(result.data, result.error)
}

export async function unassignCourseFromClass(assignmentId: string, client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  if (!assignmentId.trim()) throw new ClassManagementError('invalid')
  await assertTeacher(client)
  const result = await client.rpc('unassign_course_from_class', { p_assignment_id: assignmentId })
  check(result.data, result.error)
}

export async function createManagedClass(name: string, description: string, client: SupabaseClient = getSupabaseAuthClient()): Promise<{ id: string; joinCode: string }> {
  if (name.trim().length < 1 || name.trim().length > 160 || description.length > 4000) throw new ClassManagementError('invalid')
  await assertTeacher(client)
  // The RPC stores only a hash; this one-time code is shown to the teacher after creation.
  const joinCode = crypto.randomUUID().replaceAll('-', '')
  const result = await client.rpc('create_class', { p_name: name.trim(), p_description: description.trim(), p_join_code: joinCode })
  const classId = check<string>(result.data, result.error)
  return { id: classId, joinCode }
}

export async function editManagedClass(classId: string, name: string, description: string, client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  if (!classId.trim() || name.trim().length < 1 || name.trim().length > 160 || description.length > 4000) throw new ClassManagementError('invalid')
  await assertTeacher(client)
  const result = await client.from('classes').update({ name: name.trim(), description: description.trim() }).eq('id', classId)
  check(result.data, result.error)
}

export async function loadClassMembers(classId: string, client: SupabaseClient = getSupabaseAuthClient()): Promise<ClassMember[]> {
  await assertTeacher(client)
  const result = await client.from('class_enrollments').select('id,student_id,status').eq('class_id', classId).in('status', ['pending', 'active']).order('requested_at', { ascending: true })
  const rows = check<Array<Record<string, unknown>>>(result.data ?? [], result.error)
  if (!rows.length) return []
  const profileResult = await client.from('profiles').select('id,display_name').in('id', rows.map((row) => row.student_id))
  const profiles = check<Array<{ id: string; display_name: string }>>(profileResult.data ?? [], profileResult.error)
  return rows.map((row) => ({ enrollmentId: String(row.id), studentId: String(row.student_id), displayName: profiles.find((profile) => profile.id === row.student_id)?.display_name ?? 'طالب', status: String(row.status) as ClassMember['status'] }))
}

export async function decideClassMembership(enrollmentId: string, approve: boolean, client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  if (!enrollmentId.trim()) throw new ClassManagementError('invalid')
  await assertTeacher(client)
  const result = await client.rpc('review_class_join_request', { p_enrollment_id: enrollmentId, p_approve: approve })
  check(result.data, result.error)
}

export async function removeClassMembership(enrollmentId: string, client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  if (!enrollmentId.trim()) throw new ClassManagementError('invalid')
  await assertTeacher(client)
  const result = await client.rpc('remove_class_student', { p_enrollment_id: enrollmentId })
  check(result.data, result.error)
}

export async function inviteStudent(classId: string, studentId: string, client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  if (!classId.trim() || !studentId.trim()) throw new ClassManagementError('invalid')
  await assertTeacher(client)
  const result = await client.rpc('invite_student_to_class', { p_class_id: classId, p_student_id: studentId.trim() })
  check(result.data, result.error)
}

export async function setClassJoinCode(classId: string, joinCode: string, client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  if (!classId.trim() || !/^[A-Za-z0-9-]{8,48}$/.test(joinCode)) throw new ClassManagementError('invalid')
  await assertTeacher(client)
  const result = await client.rpc('set_class_join_code', { p_class_id: classId, p_join_code: joinCode })
  check(result.data, result.error)
}

export async function loadClassInvitations(classId: string, client: SupabaseClient = getSupabaseAuthClient()): Promise<ClassInvitation[]> {
  await assertTeacher(client)
  const result = await client.from('class_invitations').select('id,invited_student_id,status,expires_at').eq('class_id', classId).eq('status', 'pending').order('created_at', { ascending: false })
  return check<Array<Record<string, unknown>>>(result.data ?? [], result.error).map((row) => ({ id: String(row.id), studentId: String(row.invited_student_id), status: String(row.status), expiresAt: String(row.expires_at) }))
}
