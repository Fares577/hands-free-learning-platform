import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseAuthClient } from '../auth/supabaseClient'

export type ReviewQueueItem = { reviewId: string; versionId: string; courseId: string; slug: string; scope: string; title: string; description: string; versionNumber: number; versionStatus: string; reviewStatus: string; note: string | null; createdAt: string }
export type ReviewDetails = {
  modules: Array<{ id: string; title: string; description: string; position: number }>
  lessons: Array<{ id: string; moduleId: string; title: string; description: string; position: number; contents: Array<{ type: string; body: string; position: number }>; attachments: Array<{ name: string; type: string; size: number }> }>
  assessments: Array<{ title: string; status: string; questions: Array<{ prompt: string; type: string; options: string[] }> }>
  assignments: Array<{ classId: string; className: string; assignedAt: string }>
}
export type TeacherApplication = { id: string; applicantId: string; displayName: string; subjectArea: string; qualifications: string; status: string; createdAt: string }
export type AdminUserRole = 'student' | 'teacher' | 'administrator'
export type AdminUser = { id: string; displayName: string; createdAt: string; activeRole: AdminUserRole | null; grantedAt: string | null }
export type AdminUserPage = { users: AdminUser[]; total: number; currentUserId: string }

export class AdminReviewError extends Error {
  readonly kind: 'access-denied' | 'aal2-required' | 'unavailable' | 'invalid'
  constructor(kind: AdminReviewError['kind']) { super(kind); this.kind = kind; this.name = 'AdminReviewError' }
}
type ErrorLike = { code?: string; status?: number } | null
function checked<T>(data: unknown, error: ErrorLike): T {
  if (error) {
    if (error.status === 401 || error.status === 403 || error.code === '42501') throw new AdminReviewError('access-denied')
    if (error.code === '22023' || error.code === '23514') throw new AdminReviewError('invalid')
    throw new AdminReviewError('unavailable')
  }
  return data as T
}

/** Checks the current Supabase user and live Auth assurance level; server RPCs also enforce auth.jwt().aal = aal2. */
export async function assertAdministratorAal2(client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  const auth = await client.auth.getUser()
  if (auth.error || !auth.data.user) throw new AdminReviewError('access-denied')
  const assurance = await client.auth.mfa.getAuthenticatorAssuranceLevel()
  if (assurance.error) throw new AdminReviewError('access-denied')
  if (assurance.data.currentLevel !== 'aal2') throw new AdminReviewError('aal2-required')
  const roles = await client.from('user_roles').select('role').eq('user_id', auth.data.user.id).eq('role', 'administrator').is('revoked_at', null)
  if (!checked<Array<{ role: string }>>(roles.data ?? [], roles.error).some((row) => row.role === 'administrator')) throw new AdminReviewError('access-denied')
}

export async function loadAdminReviewQueue(client: SupabaseClient = getSupabaseAuthClient()): Promise<ReviewQueueItem[]> {
  await assertAdministratorAal2(client)
  const result = await client.from('content_reviews')
    .select('id,course_version_id,status,decision_note,created_at,course_versions!inner(id,course_id,version_number,title,description,status,courses!inner(id,slug,scope))')
    .in('status', ['pending', 'approved']).order('created_at', { ascending: true })
  const rows = checked<Array<Record<string, unknown>>>(result.data ?? [], result.error)
  return rows.flatMap((row) => {
    const versionValue = row.course_versions
    const version = Array.isArray(versionValue) ? versionValue[0] : versionValue as Record<string, unknown> | null
    if (!version) return []
    const courseValue = version.courses
    const course = Array.isArray(courseValue) ? courseValue[0] : courseValue as Record<string, unknown> | null
    if (!course) return []
    return [{
      reviewId: String(row.id), versionId: String(row.course_version_id), courseId: String(version.course_id), slug: String(course.slug), scope: String(course.scope),
      title: String(version.title), description: String(version.description ?? ''), versionNumber: Number(version.version_number), versionStatus: String(version.status),
      reviewStatus: String(row.status), note: typeof row.decision_note === 'string' ? row.decision_note : null, createdAt: String(row.created_at),
    }]
  }).filter((item) => item.scope === 'public' && (item.reviewStatus === 'pending' || item.versionStatus === 'approved'))
}

/** Loads pending applications only after checking live AAL2 and the active administrator role. */
export async function loadTeacherApplications(client: SupabaseClient = getSupabaseAuthClient()): Promise<TeacherApplication[]> {
  await assertAdministratorAal2(client)
  const result = await client.from('teacher_applications')
    .select('id,applicant_id,subject_area,qualifications,status,created_at,profiles!teacher_applications_applicant_id_fkey(display_name)')
    .eq('status', 'pending').order('created_at', { ascending: true })
  const rows = checked<Array<Record<string, unknown>>>(result.data ?? [], result.error)
  return rows.map((row) => {
    const profileValue = row.profiles
    const profile = Array.isArray(profileValue) ? profileValue[0] : profileValue as Record<string, unknown> | null
    return { id: String(row.id), applicantId: String(row.applicant_id), displayName: String(profile?.display_name ?? 'مستخدم'), subjectArea: String(row.subject_area), qualifications: String(row.qualifications), status: String(row.status), createdAt: String(row.created_at) }
  })
}

/** Existing database RPC enforces administrator AAL2, pending state and role changes atomically. */
export async function decideTeacherApplication(applicationId: string, approve: boolean, note = '', client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  if (!applicationId.trim() || (!approve && !note.trim())) throw new AdminReviewError('invalid')
  await assertAdministratorAal2(client)
  const result = await client.rpc('review_teacher_application', { p_id: applicationId, p_approve: approve, p_note: note.trim() || null })
  checked(result.data, result.error)
}

export async function loadReviewDetails(item: ReviewQueueItem, client: SupabaseClient = getSupabaseAuthClient()): Promise<ReviewDetails> {
  await assertAdministratorAal2(client)
  const [moduleResult, lessonResult] = await Promise.all([
    client.from('course_modules').select('id,title,description,position').eq('course_version_id', item.versionId).order('position', { ascending: true }),
    client.from('lessons').select('id,module_id,title,description,position').eq('course_version_id', item.versionId).is('archived_at', null).order('position', { ascending: true }),
  ])
  const modules = checked<Array<Record<string, unknown>>>(moduleResult.data ?? [], moduleResult.error)
  const lessons = checked<Array<Record<string, unknown>>>(lessonResult.data ?? [], lessonResult.error)
  let contents: Array<Record<string, unknown>> = []
  let attachments: Array<Record<string, unknown>> = []
  if (lessons.length) {
    const [contentResult, attachmentResult] = await Promise.all([
      client.from('lesson_contents').select('lesson_id,content_type,body,block_position').in('lesson_id', lessons.map((row) => row.id)).order('block_position', { ascending: true }),
      client.from('lesson_attachments').select('lesson_id,display_name,content_type,size_bytes').in('lesson_id', lessons.map((row) => row.id)),
    ])
    contents = checked<Array<Record<string, unknown>>>(contentResult.data ?? [], contentResult.error)
    attachments = checked<Array<Record<string, unknown>>>(attachmentResult.data ?? [], attachmentResult.error)
  }
  const assessmentResult = await client.from('assessments').select('id').eq('course_version_id', item.versionId).is('archived_at', null)
  const assessmentRows = checked<Array<{ id: string }>>(assessmentResult.data ?? [], assessmentResult.error)
  let assessments: ReviewDetails['assessments'] = []
  if (assessmentRows.length) {
    const versionResult = await client.from('assessment_versions').select('id,assessment_id,title,status').in('assessment_id', assessmentRows.map((row) => row.id)).order('created_at', { ascending: false })
    const versions = checked<Array<Record<string, unknown>>>(versionResult.data ?? [], versionResult.error)
    let questions: Array<Record<string, unknown>> = []
    if (versions.length) {
      const questionResult = await client.from('assessment_questions').select('id,assessment_version_id,prompt,question_type,position').in('assessment_version_id', versions.map((row) => row.id)).order('position', { ascending: true })
      questions = checked<Array<Record<string, unknown>>>(questionResult.data ?? [], questionResult.error)
      if (questions.length) {
        const optionResult = await client.from('assessment_options').select('question_id,option_text,position').in('question_id', questions.map((row) => row.id)).order('position', { ascending: true })
        const options = checked<Array<Record<string, unknown>>>(optionResult.data ?? [], optionResult.error)
        assessments = versions.map((version) => ({
          title: String(version.title), status: String(version.status),
          questions: questions.filter((question) => question.assessment_version_id === version.id).map((question) => ({
            prompt: String(question.prompt), type: String(question.question_type),
            options: options.filter((option) => option.question_id === question.id).map((option) => String(option.option_text)),
          })),
        }))
      } else assessments = versions.map((version) => ({ title: String(version.title), status: String(version.status), questions: [] }))
    }
  }
  const assignmentResult = await client.from('class_courses').select('class_id,assigned_at').eq('course_version_id', item.versionId).is('unassigned_at', null)
  const assignmentRows = checked<Array<{ class_id: string; assigned_at: string }>>(assignmentResult.data ?? [], assignmentResult.error)
  let classes: Array<{ id: string; name: string }> = []
  if (assignmentRows.length) {
    const classResult = await client.from('classes').select('id,name').in('id', assignmentRows.map((row) => row.class_id))
    classes = checked<Array<{ id: string; name: string }>>(classResult.data ?? [], classResult.error)
  }
  return {
    modules: modules.map((row) => ({ id: String(row.id), title: String(row.title), description: String(row.description ?? ''), position: Number(row.position) })),
    lessons: lessons.map((row) => ({ id: String(row.id), moduleId: String(row.module_id), title: String(row.title), description: String(row.description ?? ''), position: Number(row.position), contents: contents.filter((content) => content.lesson_id === row.id).map((content) => ({ type: String(content.content_type), body: String(content.body), position: Number(content.block_position) })), attachments: attachments.filter((attachment) => attachment.lesson_id === row.id).map((attachment) => ({ name: String(attachment.display_name), type: String(attachment.content_type), size: Number(attachment.size_bytes) })) })),
    assessments,
    assignments: assignmentRows.map((assignment) => ({ classId: assignment.class_id, className: classes.find((row) => row.id === assignment.class_id)?.name ?? 'فصل غير متاح', assignedAt: assignment.assigned_at })),
  }
}

export async function decideCourseReview(versionId: string, approve: boolean, note: string, client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  await assertAdministratorAal2(client)
  const normalized = note.trim()
  if (!versionId || normalized.length > 2000 || (!approve && normalized.length === 0)) throw new AdminReviewError('invalid')
  const result = await client.rpc('review_course_version', { p_version_id: versionId, p_approve: approve, p_note: normalized || null })
  checked(result.data, result.error)
}

export async function publishApprovedCourse(item: ReviewQueueItem, client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  await assertAdministratorAal2(client)
  if (item.scope !== 'public' || item.versionStatus !== 'approved' || item.reviewStatus !== 'approved') throw new AdminReviewError('invalid')
  const result = await client.rpc('publish_course_version', { p_version_id: item.versionId })
  checked(result.data, result.error)
}

/** Lists the profile fields and active role visible to an AAL2 administrator under existing RLS grants. */
export async function loadAdminUsers(offset = 0, pageSize = 25, client: SupabaseClient = getSupabaseAuthClient()): Promise<AdminUserPage> {
  if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) throw new AdminReviewError('invalid')
  await assertAdministratorAal2(client)
  const auth = await client.auth.getUser()
  if (auth.error || !auth.data.user) throw new AdminReviewError('access-denied')
  const result = await client.from('profiles').select('id,display_name,created_at', { count: 'exact' })
    .order('created_at', { ascending: false }).range(offset, offset + pageSize - 1)
  const profiles = checked<Array<{ id: string; display_name: string; created_at: string }>>(result.data ?? [], result.error)
  if (!profiles.length) return { users: [], total: result.count ?? 0, currentUserId: auth.data.user.id }
  const roleResult = await client.from('user_roles').select('user_id,role,granted_at').in('user_id', profiles.map((profile) => profile.id)).is('revoked_at', null)
  const roles = checked<Array<{ user_id: string; role: AdminUserRole; granted_at: string }>>(roleResult.data ?? [], roleResult.error)
  return {
    users: profiles.map((profile) => {
      const role = roles.find((entry) => entry.user_id === profile.id)
      return { id: profile.id, displayName: profile.display_name, createdAt: profile.created_at, activeRole: role?.role ?? null, grantedAt: role?.granted_at ?? null }
    }),
    total: result.count ?? profiles.length,
    currentUserId: auth.data.user.id,
  }
}

/** Role changes go through the existing audited RPC and retain its approval and last-admin guards. */
export async function changeAdminUserRole(userId: string, role: AdminUserRole, grant: boolean, note: string, client: SupabaseClient = getSupabaseAuthClient()): Promise<void> {
  const normalizedNote = note.trim()
  if (!userId.trim() || !['student', 'teacher', 'administrator'].includes(role) || !normalizedNote || normalizedNote.length > 1000) throw new AdminReviewError('invalid')
  await assertAdministratorAal2(client)
  const result = await client.rpc('change_user_role', { p_user_id: userId, p_role: role, p_grant: grant, p_note: normalizedNote })
  checked(result.data, result.error)
}
