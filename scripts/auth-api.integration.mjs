import assert from 'node:assert/strict'
import { randomBytes, createHmac } from 'node:crypto'
import { assertDisposableLocalServiceUrl, getDisposableEnvironmentOptions } from './disposableSupabaseTestEnv.mjs'

const disposableOptions = getDisposableEnvironmentOptions(process.env)
const baseUrl = process.env.SUPABASE_URL
const anonKey = process.env.SUPABASE_ANON_KEY
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
const mailpitUrl = process.env.MAILPIT_URL ?? `http://127.0.0.1:${disposableOptions.ports.inbucket}`
assert.ok(baseUrl && anonKey && serviceKey, 'Set local Supabase URL, anon key, and service role key in the invoking process')
assertDisposableLocalServiceUrl(baseUrl, disposableOptions.ports.api, 'Auth API URL')
assertDisposableLocalServiceUrl(mailpitUrl, disposableOptions.ports.inbucket, 'Auth Mailpit URL')

const users = []
const mailAddresses = new Set()
let assertions = 0
const check = (condition, message) => { assertions += 1; assert.ok(condition, message) }
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const keyHeaders = (key, token = key) => ({ apikey: key, Authorization: `Bearer ${token}` })

async function request(path, { method = 'GET', body, token, service = false, headers = {}, base = baseUrl } = {}) {
  const key = service ? serviceKey : anonKey
  const bearer = token ?? key
  const response = await fetch(new URL(path, base), {
    method,
    headers: { ...keyHeaders(key, bearer), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    redirect: 'manual',
  })
  const text = await response.text()
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { /* redirect and empty bodies are expected in Auth */ }
  return { response, text, json }
}

async function signup(label, roleClaim = undefined) {
  const email = `auth-${label}-${Date.now()}-${randomBytes(4).toString('hex')}@example.test`
  mailAddresses.add(email)
  const body = { email, password: 'Local-Auth-test-Password-1!', data: { display_name: `Auth ${label}` } }
  if (roleClaim) body.data.role = roleClaim
  const result = await request('/auth/v1/signup', { method: 'POST', body })
  const errorCode = result.json?.code ?? result.json?.error_code ?? result.json?.error
  const user = result.json?.user ?? result.json
  const responseShape = `fields ${Object.keys(result.json ?? {}).sort().join(',') || '(none)'}`
  check(result.response.status === 200 || result.response.status === 201, `signup ${label} was accepted (HTTP ${result.response.status}${errorCode ? `, code ${String(errorCode).slice(0, 80)}` : ''})`)
  check(Boolean(user?.id), `signup ${label} returned its Auth identity (HTTP ${result.response.status}; ${responseShape}${errorCode ? `; code ${String(errorCode).slice(0, 80)}` : ''})`)
  users.push({ id: user.id, email })
  return { id: user.id, email, initialPassword: body.password }
}

async function waitForMessage(email) {
  const expected = email.toLowerCase()
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const response = await fetch(new URL('/api/v1/messages', mailpitUrl))
    if (response.ok) {
      const data = await response.json()
      const message = (data.messages ?? []).find((item) => (item.To ?? []).some((to) => (to.Address ?? '').toLowerCase() === expected))
      if (message) {
        const detailResponse = await fetch(new URL(`/api/v1/message/${encodeURIComponent(message.ID)}`, mailpitUrl))
        assert.equal(detailResponse.ok, true, 'Mailpit message is available')
        return { id: message.ID, detail: await detailResponse.json() }
      }
    }
    await wait(250)
  }
  throw new Error('Expected local Auth email was not delivered to Mailpit')
}

function findActionLink(detail, type) {
  const source = `${detail.HTML ?? ''}\n${detail.Text ?? ''}`.replaceAll('&amp;', '&').replaceAll('&#x3D;', '=')
  const links = [...source.matchAll(/href=(["'])([^"']+)\1/gi)].map((match) => match[2])
  const link = links.find((candidate) => candidate.includes('/auth/v1/verify') && candidate.includes(`type=${type}`))
    ?? source.match(new RegExp(`https?:[^\\s"'<>]*auth/v1/verify[^\\s"'<>]*type=${type}[^\\s"'<>]*`, 'i'))?.[0]
  assert.ok(link, `Mailpit email contains a ${type} confirmation link`)
  return link.replaceAll('&amp;', '&')
}

async function followAuthLink(link, type) {
  const { response, text } = await request(link, { base: new URL(link).origin })
  const destination = response.headers.get('location')
  let tokenString = destination ?? text
  tokenString = tokenString.replaceAll('&amp;', '&')
  const candidates = [tokenString]
  try { candidates.unshift(new URL(tokenString).hash.slice(1)) } catch { /* parse token text below */ }
  for (const candidate of candidates) {
    const params = new URLSearchParams(candidate.replace(/^#/, '').replace(/^\?/, ''))
    const accessToken = params.get('access_token')
    const refreshToken = params.get('refresh_token')
    if (accessToken && refreshToken) return { access_token: accessToken, refresh_token: refreshToken }
  }
  const parsed = new URL(link)
  const rawToken = parsed.searchParams.get('token')
  if (rawToken) {
    const verify = await request('/auth/v1/verify', { method: 'POST', body: { token_hash: rawToken, type }, base: parsed.origin })
    if (verify.response.ok && verify.json?.access_token) return verify.json
  }
  throw new Error(`Local ${type} link did not produce a session`)
}

async function confirm(email, type = 'signup') {
  const message = await waitForMessage(email)
  const link = findActionLink(message.detail, type)
  const session = await followAuthLink(link, type)
  check(Boolean(session.access_token && session.refresh_token), `${type} email link issued a session`)
  await fetch(new URL(`/api/v1/messages/${encodeURIComponent(message.id)}`, mailpitUrl), { method: 'DELETE' })
  return session
}

async function getOwnTable(table, query, token) {
  return request(`/rest/v1/${table}?${query}`, { token })
}

async function signupLogin(user) {
  const result = await request('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: user.email, password: user.initialPassword } })
  check(result.response.ok && Boolean(result.json?.access_token), `confirmed account ${user.email} can sign in`)
  return result.json
}

function base32Bytes(value) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const character of value.toUpperCase().replace(/=+$/, '')) {
    const index = alphabet.indexOf(character)
    if (index < 0) throw new Error('Invalid TOTP seed returned by local Auth')
    bits += index.toString(2).padStart(5, '0')
  }
  const bytes = []
  for (let offset = 0; offset + 8 <= bits.length; offset += 8) bytes.push(Number.parseInt(bits.slice(offset, offset + 8), 2))
  return Buffer.from(bytes)
}

function totp(secret, now = Date.now()) {
  const counter = Math.floor(now / 1000 / 30)
  const message = Buffer.alloc(8)
  message.writeBigUInt64BE(BigInt(counter))
  const digest = createHmac('sha1', base32Bytes(secret)).update(message).digest()
  const offset = digest[digest.length - 1] & 0x0f
  const value = (digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000
  return String(value).padStart(6, '0')
}

function jwtClaim(token, name) {
  const payload = token.split('.')[1]
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))[name]
}

async function cleanup() {
  for (const user of users) {
    await request(`/rest/v1/teacher_applications?applicant_id=eq.${user.id}`, { method: 'DELETE', service: true, headers: { Prefer: 'return=minimal' } })
    await request(`/rest/v1/user_roles?user_id=eq.${user.id}`, { method: 'DELETE', service: true, headers: { Prefer: 'return=minimal' } })
    await request(`/rest/v1/profiles?id=eq.${user.id}`, { method: 'DELETE', service: true, headers: { Prefer: 'return=minimal' } })
    await request(`/auth/v1/admin/users/${user.id}`, { method: 'DELETE', service: true })
  }
  const listing = await fetch(new URL('/api/v1/messages', mailpitUrl))
  if (listing.ok) {
    const data = await listing.json()
    for (const message of data.messages ?? []) {
      const owned = (message.To ?? []).some((to) => mailAddresses.has((to.Address ?? '').toLowerCase()))
      if (owned) await fetch(new URL(`/api/v1/messages/${encodeURIComponent(message.ID)}`, mailpitUrl), { method: 'DELETE' })
    }
  }
}

try {
  // A role claim sent by the caller is ignored by the database auth trigger.
  const student = await signup('student', 'administrator')
  const studentProfile = await request(`/rest/v1/profiles?id=eq.${student.id}&select=id,display_name`, { service: true })
  const studentRoles = await request(`/rest/v1/user_roles?user_id=eq.${student.id}&select=role`, { service: true })
  check(studentProfile.json?.length === 1, 'Auth trigger created the matching profile')
  check(studentProfile.json?.[0]?.display_name === 'Auth student', 'Auth trigger used the supplied display name')
  check(studentRoles.json?.length === 1 && studentRoles.json[0].role === 'student', 'signup ignored the requested administrator role and assigned student')

  const unconfirmedSignIn = await request('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: student.email, password: student.initialPassword } })
  check(!unconfirmedSignIn.response.ok, 'unconfirmed email cannot sign in')
  await confirm(student.email)
  let studentSession = await signupLogin(student)
  const ownProfile = await getOwnTable('profiles', `id=eq.${student.id}&select=id,display_name`, studentSession.access_token)
  check(ownProfile.json?.length === 1, 'authenticated student can read their own profile')
  const noAdminMetadataRole = await getOwnTable('user_roles', `user_id=eq.${student.id}&select=role`, studentSession.access_token)
  check(noAdminMetadataRole.json?.length === 1 && noAdminMetadataRole.json[0].role === 'student', 'authenticated student role remains student')

  // Exercise real TOTP enrollment, expired-code rejection, challenge, verification, and AAL2.
  const enrollment = await request('/auth/v1/factors', { method: 'POST', token: studentSession.access_token, body: { factor_type: 'totp', friendly_name: 'temporary integration factor' } })
  check(enrollment.response.ok && Boolean(enrollment.json?.id && enrollment.json?.totp?.secret), 'local Auth enrolled a temporary TOTP factor (HTTP ' + enrollment.response.status + ')')
  const factorId = enrollment.json.id
  const acceptedTimeCodes = new Set([-120000, -90000, -60000, -30000, 0, 30000, 60000, 90000, 120000].map((offset) => totp(enrollment.json.totp.secret, Date.now() + offset)))
  let invalidCode = '000000'
  while (acceptedTimeCodes.has(invalidCode)) invalidCode = String((Number(invalidCode) + 1) % 1_000_000).padStart(6, '0')
  const invalidChallenge = await request('/auth/v1/factors/' + factorId + '/challenge', { method: 'POST', token: studentSession.access_token, body: { factor_id: factorId } })
  check(invalidChallenge.response.ok && Boolean(invalidChallenge.json?.id), 'local Auth issued a challenge for invalid-code validation')
  const invalidVerification = await request('/auth/v1/factors/' + factorId + '/verify', { method: 'POST', token: studentSession.access_token, body: { factor_id: factorId, challenge_id: invalidChallenge.json.id, code: invalidCode } })
  check(!invalidVerification.response.ok, 'local Auth rejected a well-formed but incorrect TOTP code')
  const expiredChallenge = await request('/auth/v1/factors/' + factorId + '/challenge', { method: 'POST', token: studentSession.access_token, body: { factor_id: factorId } })
  check(expiredChallenge.response.ok && Boolean(expiredChallenge.json?.id), 'local Auth issued a challenge for expiry validation')
  const expiredCode = totp(enrollment.json.totp.secret, Date.now() - 10 * 60 * 1000)
  const expiredVerification = await request('/auth/v1/factors/' + factorId + '/verify', { method: 'POST', token: studentSession.access_token, body: { factor_id: factorId, challenge_id: expiredChallenge.json.id, code: expiredCode } })
  check(!expiredVerification.response.ok, 'local Auth rejected an expired TOTP code')
  const challenge = await request('/auth/v1/factors/' + factorId + '/challenge', { method: 'POST', token: studentSession.access_token, body: { factor_id: factorId } })
  check(challenge.response.ok && Boolean(challenge.json?.id), 'local Auth issued a fresh TOTP challenge after rejecting an expired code')
  while (Date.now() % 30000 > 26000) await wait(300)
  const verification = await request('/auth/v1/factors/' + factorId + '/verify', { method: 'POST', token: studentSession.access_token, body: { factor_id: factorId, challenge_id: challenge.json.id, code: totp(enrollment.json.totp.secret) } })
  check(verification.response.ok && Boolean(verification.json?.access_token), 'local Auth accepted a valid TOTP challenge')
  studentSession = verification.json
  check(jwtClaim(studentSession.access_token, 'aal') === 'aal2', 'verified TOTP session carries AAL2')
  const aal1Login = await request('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: student.email, password: student.initialPassword } })
  check(aal1Login.response.ok && jwtClaim(aal1Login.json.access_token, 'aal') === 'aal1', 'password sign-in starts at AAL1 for a user with MFA')
  const selfAdmin = await request('/rest/v1/rpc/change_user_role', { method: 'POST', token: studentSession.access_token, body: { p_user_id: student.id, p_role: 'administrator', p_grant: true, p_note: 'integration self-promotion attempt' } })
  check(!selfAdmin.response.ok, 'AAL2 student cannot grant themselves administrator role')
  const revokeStudentFixtureRole = await request('/rest/v1/user_roles?user_id=eq.' + student.id + '&role=eq.student', { method: 'PATCH', service: true, body: { revoked_at: new Date().toISOString() }, headers: { Prefer: 'return=minimal' } })
  check(revokeStudentFixtureRole.response.ok, 'service harness revoked only its own student fixture role')
  const grantAdminFixtureRole = await request('/rest/v1/user_roles', { method: 'POST', service: true, body: { user_id: student.id, role: 'administrator' }, headers: { Prefer: 'return=minimal' } })
  check(grantAdminFixtureRole.response.ok, 'service harness created an administrator role only for its own MFA fixture')
  const adminAal1 = await request('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: student.email, password: student.initialPassword } })
  check(adminAal1.response.ok && jwtClaim(adminAal1.json.access_token, 'aal') === 'aal1', 'administrator password sign-in remains at AAL1 before TOTP verification')
  const verifiedFieldWrite = await request(`/rest/v1/profiles?id=eq.${student.id}`, { method: 'PATCH', token: studentSession.access_token, body: { email_verified_at: new Date().toISOString() } })
  check(!verifiedFieldWrite.response.ok, 'authenticated user cannot alter the trusted email verification timestamp')
  const disabledProfile = await request(`/rest/v1/profiles?id=eq.${student.id}`, { method: 'PATCH', service: true, body: { disabled_at: new Date().toISOString() }, headers: { Prefer: 'return=minimal' } })
  check(disabledProfile.response.ok, 'test harness disabled only its own profile')
  const disabledAction = await request('/rest/v1/rpc/request_teacher_application', { method: 'POST', token: studentSession.access_token, body: { p_subject: 'Science', p_qualifications: 'Verified teaching qualifications for testing' } })
  check(!disabledAction.response.ok, 'database rejects a protected operation for a disabled profile')
  await request(`/rest/v1/profiles?id=eq.${student.id}`, { method: 'PATCH', service: true, body: { disabled_at: null }, headers: { Prefer: 'return=minimal' } })
  const teacher = await signup('teacher')
  const teacherBeforeConfirm = await request('/rest/v1/rpc/request_teacher_application', { method: 'POST', body: { p_subject: 'Science', p_qualifications: 'Verified teaching qualifications for testing' } })
  check(!teacherBeforeConfirm.response.ok, 'anonymous caller cannot create a teacher application before verification')
  const teacherSignupSession = await confirm(teacher.email)
  const teacherSessionResult = await signupLogin(teacher)
  const teacherSession = teacherSessionResult.access_token ? teacherSessionResult : teacherSignupSession
  const application = await request('/rest/v1/rpc/request_teacher_application', { method: 'POST', token: teacherSession.access_token, body: { p_subject: 'Science', p_qualifications: 'Verified teaching qualifications for testing' } })
  check(application.response.ok && Boolean(application.json), 'verified student can submit a teacher application')
  const applicationId = application.json
  const teacherApps = await getOwnTable('teacher_applications', `id=eq.${applicationId}&select=id,status,subject_area,qualifications`, teacherSession.access_token)
  check(teacherApps.json?.length === 1 && teacherApps.json[0].status === 'pending', 'new teacher application is pending and visible to its owner')
  const deniedAdminAal1 = await request('/rest/v1/rpc/review_teacher_application', { method: 'POST', token: adminAal1.json.access_token, body: { p_id: applicationId, p_approve: false, p_note: 'integration AAL1 denial check' } })
  check(deniedAdminAal1.response.status === 403 && deniedAdminAal1.json?.code === '42501', 'administrator role at AAL1 is denied the administrative review RPC')
  const adminChallenge = await request('/auth/v1/factors/' + factorId + '/challenge', { method: 'POST', token: adminAal1.json.access_token, body: { factor_id: factorId } })
  check(adminChallenge.response.ok && Boolean(adminChallenge.json?.id), 'local Auth issued an administrator TOTP challenge')
  while (Date.now() % 30000 > 26000) await wait(300)
  const adminVerification = await request('/auth/v1/factors/' + factorId + '/verify', { method: 'POST', token: adminAal1.json.access_token, body: { factor_id: factorId, challenge_id: adminChallenge.json.id, code: totp(enrollment.json.totp.secret) } })
  check(adminVerification.response.ok && jwtClaim(adminVerification.json.access_token, 'aal') === 'aal2', 'administrator TOTP verification upgrades the session to AAL2')
  const adminReview = await request('/rest/v1/rpc/review_teacher_application', { method: 'POST', token: adminVerification.json.access_token, body: { p_id: applicationId, p_approve: false, p_note: 'integration AAL2 authorization check' } })
  check(adminReview.response.ok, 'AAL2 administrator can use the administrative review RPC')
  const removeFactor = await request('/auth/v1/factors/' + factorId, { method: 'DELETE', token: adminVerification.json.access_token })
  check(removeFactor.response.ok, 'temporary TOTP factor was removed')
  const blockedClass = await request('/rest/v1/rpc/create_class', { method: 'POST', token: teacherSession.access_token, body: { p_name: 'Must remain blocked', p_description: '', p_join_code: `pending-${randomBytes(8).toString('hex')}` } })
  check(!blockedClass.response.ok, 'pending teacher cannot create a class')
  const selfApprove = await request('/rest/v1/rpc/review_teacher_application', { method: 'POST', token: teacherSession.access_token, body: { p_id: applicationId, p_approve: true, p_note: 'self approval attempt' } })
  check(!selfApprove.response.ok, 'applicant cannot approve their own application')
  const directRoleChange = await request(`/rest/v1/user_roles?user_id=eq.${teacher.id}&role=eq.student`, { method: 'PATCH', token: teacherSession.access_token, body: { revoked_at: new Date().toISOString() } })
  check(!directRoleChange.response.ok, 'authenticated user cannot update their role directly')
  const foreignProfile = await getOwnTable('profiles', `id=eq.${student.id}&select=id`, teacherSession.access_token)
  check(foreignProfile.json?.length === 0, 'teacher applicant cannot read another user profile')
  const foreignApplications = await getOwnTable('teacher_applications', `applicant_id=eq.${student.id}&select=id`, teacherSession.access_token)
  check(foreignApplications.json?.length === 0, 'teacher applicant cannot read another user application')

  // Mark only this test-owned request as rejected through the local service role, then exercise the applicant RPC.
  const rejectFixture = await request(`/rest/v1/teacher_applications?id=eq.${applicationId}&applicant_id=eq.${teacher.id}`, {
    method: 'PATCH', service: true, body: { status: 'rejected', decided_at: new Date().toISOString(), decision_note: 'integration fixture rejection' }, headers: { Prefer: 'return=minimal' },
  })
  check(rejectFixture.response.ok, 'service test fixture rejected only its own application')
  const resubmit = await request('/rest/v1/rpc/resubmit_teacher_application', { method: 'POST', token: teacherSession.access_token, body: { p_subject: 'Advanced Science', p_qualifications: 'Updated verified teaching qualifications for integration tests' } })
  check(resubmit.response.ok && resubmit.json === applicationId, 'applicant can resubmit the same rejected application')
  const afterResubmit = await getOwnTable('teacher_applications', `id=eq.${applicationId}&select=id,status,subject_area,qualifications,decided_by,decided_at,decision_note`, teacherSession.access_token)
  check(afterResubmit.json?.length === 1 && afterResubmit.json[0].status === 'pending' && afterResubmit.json[0].subject_area === 'Advanced Science' && afterResubmit.json[0].decided_by === null && afterResubmit.json[0].decided_at === null, 'resubmission clears the decision and returns the same request to pending')
  const duplicatePending = await request('/rest/v1/rpc/request_teacher_application', { method: 'POST', token: teacherSession.access_token, body: { p_subject: 'Science', p_qualifications: 'Another request while one is pending' } })
  check(!duplicatePending.response.ok, 'duplicate pending application is rejected')
  const stillBlockedClass = await request('/rest/v1/rpc/create_class', { method: 'POST', token: teacherSession.access_token, body: { p_name: 'Still blocked', p_description: '', p_join_code: `pending-${randomBytes(8).toString('hex')}` } })
  check(!stillBlockedClass.response.ok, 'resubmitted pending teacher still cannot create a class')

  // Password update, recovery email, password replacement, and global logout are real Auth HTTP flows.
  const updatedPassword = 'Local-Auth-updated-Password-2!'
  const passwordUpdate = await request('/auth/v1/user', { method: 'PUT', token: studentSession.access_token, body: { password: updatedPassword } })
  check(passwordUpdate.response.ok, 'authenticated password update succeeded')
  const oldPasswordLogin = await request('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: student.email, password: student.initialPassword } })
  check(!oldPasswordLogin.response.ok, 'old password no longer authenticates after password update')
  const recover = await request(`/auth/v1/recover?redirect_to=${encodeURIComponent('http://127.0.0.1:5173/reset-password')}`, { method: 'POST', body: { email: student.email } })
  check(recover.response.ok, 'password recovery request accepted')
  const recovery = await confirm(student.email, 'recovery')
  const recoveredPassword = 'Local-Auth-recovered-Password-3!'
  const recoveryUpdate = await request('/auth/v1/user', { method: 'PUT', token: recovery.access_token, body: { password: recoveredPassword } })
  check(recoveryUpdate.response.ok, 'recovery session can set a new password')
  student.initialPassword = recoveredPassword
  const latestSession = await request('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: student.email, password: recoveredPassword } })
  check(latestSession.response.ok, 'recovered password can sign in')
  const signedOut = await request('/auth/v1/logout?scope=global', { method: 'POST', token: latestSession.json.access_token })
  check(signedOut.response.status === 204 || signedOut.response.ok, 'global sign-out succeeded')
  const revokedRefresh = await request('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: latestSession.json.refresh_token } })
  check(!revokedRefresh.response.ok, 'global sign-out revoked the refresh token')

} finally {
  await cleanup()
}

console.log(`Supabase Auth HTTP integration: ${assertions} assertions passed; local test identities and their own records were cleaned up.`)
