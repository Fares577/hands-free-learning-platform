export type AccountDestination =
  | 'student'
  | 'teacher-pending'
  | 'teacher-rejected'
  | 'teacher'
  | 'administrator-mfa'
  | 'administrator'
  | 'disabled'
  | 'access-denied'

export type AccountRoute = '/student' | '/teacher' | '/admin' | '/teacher/pending' | '/account/disabled' | '/access-denied'
export type AccountNavigationPath = AccountRoute | '/' | '/reset-password'
export type AccountRouteResolution = AccountDestination | 'password-recovery'

export function normalizeAccountPath(pathname: string): string {
  const normalized = pathname.replace(/\/{2,}/g, '/').replace(/\/$/, '')
  return normalized || '/'
}

export function isPasswordRecoveryPath(pathname: string): boolean {
  return normalizeAccountPath(pathname) === '/reset-password'
}

export function accountRouteForDestination(destination: AccountDestination): AccountRoute {
  if (destination === 'student') return '/student'
  if (destination === 'teacher') return '/teacher'
  if (destination === 'administrator' || destination === 'administrator-mfa') return '/admin'
  if (destination === 'teacher-pending' || destination === 'teacher-rejected') return '/teacher/pending'
  if (destination === 'disabled') return '/account/disabled'
  return '/access-denied'
}

export function resolveAccountDestination(
  roles: readonly string[],
  _applicationStatus: string | null | undefined,
  administratorAal2: boolean,
  disabled = false,
): AccountDestination {
  if (disabled) return 'disabled'
  if (roles.includes('administrator')) return administratorAal2 ? 'administrator' : 'administrator-mfa'
  if (roles.includes('teacher')) return 'teacher'
  if (roles.includes('student')) return 'student'
  return 'access-denied'
}

/** Resolve explicit protected URLs against fresh active roles, application status and MFA state. */
export function resolveAccountRoute(
  pathname: string,
  roles: readonly string[],
  applicationStatus: string | null | undefined,
  administratorAal2: boolean,
  disabled = false,
): AccountRouteResolution {
  const path = normalizeAccountPath(pathname)
  if (isPasswordRecoveryPath(path)) return 'password-recovery'
  const destination = resolveAccountDestination(roles, applicationStatus, administratorAal2, disabled)
  if (destination === 'disabled') return 'disabled'
  if (path === '/') return destination
  if (path === '/access-denied') return 'access-denied'
  if (path === '/student') return destination === 'student' ? destination : 'access-denied'
  if (path === '/teacher') return destination === 'teacher' ? destination : 'access-denied'
  if (path === '/admin') return destination === 'administrator' || destination === 'administrator-mfa' ? destination : 'access-denied'
  if (path === '/teacher/pending') {
    const isStudentApplicant = roles.includes('student') && !roles.includes('teacher') && !roles.includes('administrator')
    if (!isStudentApplicant) return 'access-denied'
    if (applicationStatus === 'pending') return 'teacher-pending'
    if (applicationStatus === 'rejected') return 'teacher-rejected'
    return 'access-denied'
  }
  return 'access-denied'
}
