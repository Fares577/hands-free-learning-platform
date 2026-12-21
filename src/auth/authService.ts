import type { AuthChangeEvent, Session, SupabaseClient, User } from '@supabase/supabase-js'
import { getSupabaseAuthClient } from './supabaseClient'

type AuthClient = SupabaseClient

type ErrorShape = { code?: string; status?: number }
export type SafeAuthErrorCode = 'invalid_input' | 'email_not_confirmed' | 'not_authenticated' | 'access_denied' | 'temporarily_unavailable' | 'operation_failed'

export class AuthenticationError extends Error {
  readonly code: SafeAuthErrorCode

  constructor(code: SafeAuthErrorCode, message: string) {
    super(message)
    this.code = code
    this.name = 'AuthenticationError'
  }
}

function failFor(error: ErrorShape): AuthenticationError {
  if (error.code === 'email_not_confirmed') return new AuthenticationError('email_not_confirmed', 'Authentication request could not be completed.')
  if (error.status === 401) return new AuthenticationError('not_authenticated', 'Authentication request could not be completed.')
  if (error.status === 403 || error.code === '42501') return new AuthenticationError('access_denied', 'Authentication request could not be completed.')
  if (error.status === 429 || (error.status !== undefined && error.status >= 500)) return new AuthenticationError('temporarily_unavailable', 'Authentication request could not be completed.')
  return new AuthenticationError('operation_failed', 'Authentication request could not be completed.')
}

function validateEmail(email: string): string {
  const value = email.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new AuthenticationError('invalid_input', 'Authentication request could not be completed.')
  return value
}

function validatePassword(password: string): void {
  if (password.length < 8) throw new AuthenticationError('invalid_input', 'Authentication request could not be completed.')
}

function validateApplication(subject: string, qualifications: string): [string, string] {
  const cleanSubject = subject.trim()
  const cleanQualifications = qualifications.trim()
  if (cleanSubject.length < 2 || cleanSubject.length > 120) throw new AuthenticationError('invalid_input', 'Authentication request could not be completed.')
  if (cleanQualifications.length < 10 || cleanQualifications.length > 8000) throw new AuthenticationError('invalid_input', 'Authentication request could not be completed.')
  return [cleanSubject, cleanQualifications]
}

async function unwrap<T>(operation: unknown): Promise<T> {
  const result = await (operation as PromiseLike<unknown>) as { data?: T; error?: ErrorShape | null }
  if (result.error) throw failFor(result.error)
  return result.data as T
}

export interface TeacherRegistrationResult {
  user: User | null
  emailVerificationRequired: boolean
  applicationId: string | null
}

export interface AccountSnapshot {
  user: User
  profile: { id: string; display_name: string; avatar_path: string | null; locale: string; disabled_at: string | null }
  roles: string[]
  teacherApplications: Array<{ id: string; status: string; subject_area: string; qualifications: string; created_at: string }>
}

export function createAuthService(client: AuthClient = getSupabaseAuthClient()) {
  async function currentUser(): Promise<User> {
    const { data, error } = await client.auth.getUser()
    if (error || !data.user) throw new AuthenticationError('not_authenticated', 'Authentication request could not be completed.')
    return data.user
  }

  async function submitTeacherApplication(subject: string, qualifications: string): Promise<string> {
    const [cleanSubject, cleanQualifications] = validateApplication(subject, qualifications)
    const user = await currentUser()
    if (!user.email_confirmed_at) throw new AuthenticationError('email_not_confirmed', 'Authentication request could not be completed.')
    const data = await unwrap<string>(client.rpc('request_teacher_application', {
      p_subject: cleanSubject,
      p_qualifications: cleanQualifications,
    }))
    return data as string
  }

  return {
    async registerStudent(email: string, password: string, displayName: string) {
      const cleanEmail = validateEmail(email)
      validatePassword(password)
      const name = displayName.trim()
      if (!name || name.length > 120) throw new AuthenticationError('invalid_input', 'Authentication request could not be completed.')
      const data = await unwrap<{ user: User | null; session: Session | null }>(client.auth.signUp({
        email: cleanEmail,
        password,
        options: { data: { display_name: name } },
      }))
      return { user: data.user, session: data.session, emailVerificationRequired: !data.session }
    },

    async registerTeacher(email: string, password: string, displayName: string, subject: string, qualifications: string): Promise<TeacherRegistrationResult> {
      const [cleanSubject, cleanQualifications] = validateApplication(subject, qualifications)
      const registration = await this.registerStudent(email, password, displayName)
      if (!registration.session || !registration.user?.email_confirmed_at) {
        return { user: registration.user, emailVerificationRequired: true, applicationId: null }
      }
      const applicationId = await submitTeacherApplication(cleanSubject, cleanQualifications)
      return { user: registration.user, emailVerificationRequired: false, applicationId }
    },

    signIn(email: string, password: string) {
      return unwrap(client.auth.signInWithPassword({ email: validateEmail(email), password }))
    },

    async signOut() {
      await unwrap(client.auth.signOut({ scope: 'global' }))
    },

    async resendEmailConfirmation(email: string, redirectTo: string) {
      await unwrap(client.auth.resend({
        type: 'signup',
        email: validateEmail(email),
        options: { emailRedirectTo: redirectTo },
      }))
    },
    async requestPasswordReset(email: string, redirectTo: string) {
      await unwrap(client.auth.resetPasswordForEmail(validateEmail(email), { redirectTo }))
    },

    async updatePassword(password: string) {
      validatePassword(password)
      await currentUser()
      await unwrap(client.auth.updateUser({ password }))
    },

    getSession(): Promise<Session | null> {
      return client.auth.getSession().then(({ data, error }) => {
        if (error) throw failFor(error)
        return data.session
      })
    },

    onAuthStateChange(callback: (event: AuthChangeEvent, session: Session | null) => void) {
      const { data } = client.auth.onAuthStateChange(callback)
      return () => data.subscription.unsubscribe()
    },

    submitTeacherApplication,

    async resubmitTeacherApplication(subject: string, qualifications: string): Promise<string> {
      const [cleanSubject, cleanQualifications] = validateApplication(subject, qualifications)
      const user = await currentUser()
      if (!user.email_confirmed_at) throw new AuthenticationError('email_not_confirmed', 'Authentication request could not be completed.')
      const data = await unwrap<string>(client.rpc('resubmit_teacher_application', {
        p_subject: cleanSubject,
        p_qualifications: cleanQualifications,
      }))
      return data as string
    },

    async getAccountSnapshot(): Promise<AccountSnapshot> {
      const user = await currentUser()
      const [profile, roles, applications] = await Promise.all([
        unwrap<Record<string, unknown>>(client.from('profiles').select('id,display_name,avatar_path,locale,disabled_at').eq('id', user.id).single()),
        unwrap<Array<{ role: string }>>(client.from('user_roles').select('role').eq('user_id', user.id).is('revoked_at', null)),
        unwrap<AccountSnapshot['teacherApplications']>(client.from('teacher_applications').select('id,status,subject_area,qualifications,created_at').eq('applicant_id', user.id).order('created_at', { ascending: false })),
      ])
      return {
        user,
        profile: profile as AccountSnapshot['profile'],
        roles: (roles as Array<{ role: string }>).map((entry) => entry.role),
        teacherApplications: applications as AccountSnapshot['teacherApplications'],
      }
    },

    async updateDisplayName(displayName: string) {
      const name = displayName.trim()
      if (!name || name.length > 120) throw new AuthenticationError('invalid_input', 'Authentication request could not be completed.')
      const user = await currentUser()
      return unwrap<AccountSnapshot['profile']>(client.from('profiles').update({ display_name: name }).eq('id', user.id).select('id,display_name,avatar_path,locale,disabled_at').single())
    },

    async getMfaAssurance() {
      return unwrap(client.auth.mfa.getAuthenticatorAssuranceLevel())
    },

    async listMfaFactors() {
      return unwrap(client.auth.mfa.listFactors())
    },

    async enrollTotp(friendlyName: string) {
      const label = friendlyName.trim()
      if (!label || label.length > 80) throw new AuthenticationError('invalid_input', 'Authentication request could not be completed.')
      return unwrap(client.auth.mfa.enroll({ factorType: 'totp', friendlyName: label }))
    },

    async verifyTotp(factorId: string, code: string) {
      if (!factorId || !/^\d{6,8}$/.test(code)) throw new AuthenticationError('invalid_input', 'Authentication request could not be completed.')
      const challenge = await unwrap<{ id: string }>(client.auth.mfa.challenge({ factorId }))
      if (!challenge?.id) throw new AuthenticationError('operation_failed', 'Authentication request could not be completed.')
      return unwrap(client.auth.mfa.verify({ factorId, challengeId: challenge.id, code }))
    },

    async generateRecoveryCodes(friendlyName: string) {
      const label = friendlyName.trim()
      if (!label || label.length > 80) throw new AuthenticationError('invalid_input', 'Authentication request could not be completed.')
      const assurance = await unwrap<{ currentLevel: string | null }>(client.auth.mfa.getAuthenticatorAssuranceLevel())
      if (assurance.currentLevel !== 'aal2') throw new AuthenticationError('access_denied', 'Authentication request could not be completed.')
      return unwrap<{ id: string; codes: string[] }>(client.auth.mfa.recoveryCodes.generate({ friendlyName: label }))
    },

    async verifyRecoveryCode(code: string) {
      const normalizedCode = code.trim()
      if (!normalizedCode || normalizedCode.length > 80) throw new AuthenticationError('invalid_input', 'Authentication request could not be completed.')
      return unwrap<unknown>(client.auth.mfa.recoveryCodes.verify({ code: normalizedCode }))
    },

    async getRecoveryCodeStatus() {
      return unwrap<unknown>(client.auth.mfa.recoveryCodes.getStatus())
    },

    async removeMfaFactor(factorId: string) {
      if (!factorId) throw new AuthenticationError('invalid_input', 'Authentication request could not be completed.')
      await unwrap(client.auth.mfa.unenroll({ factorId }))
    },
  }
}

export const authService = {
  registerStudent: (...args: Parameters<ReturnType<typeof createAuthService>['registerStudent']>) => createAuthService().registerStudent(...args),
  registerTeacher: (...args: Parameters<ReturnType<typeof createAuthService>['registerTeacher']>) => createAuthService().registerTeacher(...args),
  signIn: (...args: Parameters<ReturnType<typeof createAuthService>['signIn']>) => createAuthService().signIn(...args),
  signOut: () => createAuthService().signOut(),
  resendEmailConfirmation: (...args: Parameters<ReturnType<typeof createAuthService>['resendEmailConfirmation']>) => createAuthService().resendEmailConfirmation(...args),
  requestPasswordReset: (...args: Parameters<ReturnType<typeof createAuthService>['requestPasswordReset']>) => createAuthService().requestPasswordReset(...args),
  updatePassword: (...args: Parameters<ReturnType<typeof createAuthService>['updatePassword']>) => createAuthService().updatePassword(...args),
  getSession: () => createAuthService().getSession(),
  onAuthStateChange: (...args: Parameters<ReturnType<typeof createAuthService>['onAuthStateChange']>) => createAuthService().onAuthStateChange(...args),
  submitTeacherApplication: (...args: Parameters<ReturnType<typeof createAuthService>['submitTeacherApplication']>) => createAuthService().submitTeacherApplication(...args),
  resubmitTeacherApplication: (...args: Parameters<ReturnType<typeof createAuthService>['resubmitTeacherApplication']>) => createAuthService().resubmitTeacherApplication(...args),
  getAccountSnapshot: () => createAuthService().getAccountSnapshot(),
  updateDisplayName: (...args: Parameters<ReturnType<typeof createAuthService>['updateDisplayName']>) => createAuthService().updateDisplayName(...args),
  getMfaAssurance: () => createAuthService().getMfaAssurance(),
  listMfaFactors: () => createAuthService().listMfaFactors(),
  enrollTotp: (...args: Parameters<ReturnType<typeof createAuthService>['enrollTotp']>) => createAuthService().enrollTotp(...args),
  verifyTotp: (...args: Parameters<ReturnType<typeof createAuthService>['verifyTotp']>) => createAuthService().verifyTotp(...args),
  generateRecoveryCodes: (...args: Parameters<ReturnType<typeof createAuthService>['generateRecoveryCodes']>) => createAuthService().generateRecoveryCodes(...args),
  verifyRecoveryCode: (...args: Parameters<ReturnType<typeof createAuthService>['verifyRecoveryCode']>) => createAuthService().verifyRecoveryCode(...args),
  getRecoveryCodeStatus: () => createAuthService().getRecoveryCodeStatus(),
  removeMfaFactor: (...args: Parameters<ReturnType<typeof createAuthService>['removeMfaFactor']>) => createAuthService().removeMfaFactor(...args),
}
