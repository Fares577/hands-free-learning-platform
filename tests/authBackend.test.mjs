import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const client = readFileSync(new URL('../src/auth/supabaseClient.ts', import.meta.url), 'utf8')
const service = readFileSync(new URL('../src/auth/authService.ts', import.meta.url), 'utf8')
const migration = readFileSync(new URL('../supabase/migrations/20261110000000_teacher_application_resubmission.sql', import.meta.url), 'utf8')
const integration = readFileSync(new URL('../scripts/auth-api.integration.mjs', import.meta.url), 'utf8')

test('Auth client uses only the publishable anon configuration and Supabase-managed session behavior', () => {
  assert.match(client, /VITE_SUPABASE_URL/)
  assert.match(client, /VITE_SUPABASE_ANON_KEY/)
  assert.doesNotMatch(client, /SERVICE_ROLE|service_role/i)
  assert.match(client, /autoRefreshToken:\s*true/)
  assert.match(client, /persistSession:\s*true/)
  assert.match(client, /detectSessionInUrl:\s*true/)
})

test('public registration sends no role and teacher approval is a separate verified-user RPC', () => {
  const signup = service.match(/async registerStudent\([\s\S]*?\n    },\n\n    async registerTeacher/)?.[0]
  assert.ok(signup)
  assert.match(signup, /options:\s*\{\s*data:\s*\{\s*display_name:\s*name\s*\}\s*\}/)
  assert.doesNotMatch(signup, /role\s*:/i)
  assert.match(service, /user\.email_confirmed_at/)
  assert.match(service, /profiles'\)\.select\('id,display_name,avatar_path,locale,disabled_at'\)/)
  assert.match(service, /user_roles'\)\.select\('role'\)\.eq\('user_id', user\.id\)\.is\('revoked_at', null\)/)
  assert.match(service, /rpc\('request_teacher_application'/)
  assert.match(service, /rpc\('resubmit_teacher_application'/)
})

test('teacher reapplication updates only the authenticated applicant rejected row and grants no role', () => {
  assert.match(migration, /private\.is_verified_user\(\)[\s\S]*?private\.current_user_has_role\('student'::public\.app_role\)/)
  assert.match(migration, /where applicant_id = \(select auth\.uid\(\)\)\s+and status = 'rejected'/)
  assert.match(migration, /status = 'pending'[\s\S]*?decision_note = null[\s\S]*?decided_by = null[\s\S]*?decided_at = null/)
  assert.match(migration, /revoke all on function public\.resubmit_teacher_application\(text,text\) from public, anon, authenticated/)
  assert.match(migration, /grant execute on function public\.resubmit_teacher_application\(text,text\) to authenticated/)
  assert.doesNotMatch(migration, /insert into public\.user_roles|update public\.user_roles/i)
})

test('Auth service delegates passwords, sessions, recovery and TOTP to Supabase Auth', () => {
  for (const method of ['signUp(', 'signInWithPassword(', 'signOut(', 'resetPasswordForEmail(', 'updateUser(', 'getSession(', 'onAuthStateChange(', 'mfa.enroll(', 'mfa.challenge(', 'mfa.verify(', 'mfa.unenroll(', 'mfa.recoveryCodes.generate(', 'mfa.recoveryCodes.verify(', 'mfa.recoveryCodes.getStatus(']) {
    assert.ok(service.includes(method), `service delegates ${method} to Supabase`)
  }
  assert.doesNotMatch(service, /localStorage|sessionStorage|console\.(?:log|error)/)
  assert.doesNotMatch(service, /from\(['"]user_roles['"]\)\.(?:insert|update|upsert|delete)/)
})

test('local Auth integration uses actual Auth and Mailpit HTTP APIs and scopes cleanup to created users', () => {
  assert.match(integration, /\/auth\/v1\/signup/)
  assert.match(integration, /\/auth\/v1\/verify/)
  assert.match(integration, /\/auth\/v1\/recover/)
  assert.match(integration, /\/auth\/v1\/factors/)
  assert.match(integration, /\/api\/v1\/messages/)
  assert.match(integration, /getDisposableEnvironmentOptions\(process\.env\)/)
  assert.match(integration, /assertDisposableLocalServiceUrl\(baseUrl, disposableOptions\.ports\.api/)
  assert.match(integration, /assertDisposableLocalServiceUrl\(mailpitUrl, disposableOptions\.ports\.inbucket/)
  assert.match(integration, /for \(const user of users\)/)
})
