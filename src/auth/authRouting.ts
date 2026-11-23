export type AccountDestination =
  | 'student'
  | 'teacher-pending'
  | 'teacher-rejected'
  | 'teacher'
  | 'administrator-mfa'
  | 'administrator'
  | 'access-denied'

export function resolveAccountDestination(roles: readonly string[], applicationStatus: string | null | undefined, administratorAal2: boolean): AccountDestination {
  if (roles.includes('administrator')) return administratorAal2 ? 'administrator' : 'administrator-mfa'
  if (roles.includes('teacher')) return 'teacher'
  if (applicationStatus === 'pending') return 'teacher-pending'
  if (applicationStatus === 'rejected') return 'teacher-rejected'
  if (roles.includes('student')) return 'student'
  return 'access-denied'
}