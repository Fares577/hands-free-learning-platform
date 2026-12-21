import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { expect, test, type Page } from '@playwright/test'

const apiUrl = process.env.SUPABASE_URL ?? ''
const anonKey = process.env.SUPABASE_ANON_KEY ?? ''
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
const mailpitUrl = process.env.MAILPIT_URL ?? ''
const testWorkdir = process.env.SUPABASE_TEST_WORKDIR ?? ''
const projectId = process.env.SUPABASE_TEST_PROJECT_ID ?? ''
const emails = new Set<string>()
const users: Array<{ id: string; email: string }> = []
let courseSlug = ''
let fixtureDetails: {
  student: { id: string; email: string; password: string }
  teacher: { id: string; email: string; password: string }
} | undefined

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue }
type JsonObject = { [key: string]: JsonValue }
type JsonResponse = { response: Response; json: JsonValue; text: string }

function asObject(value: JsonValue | undefined): JsonObject | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null
}

function asObjects(value: JsonValue | undefined): JsonObject[] {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) throw new TypeError('Expected a JSON array response.')
  return value.map((item) => {
    const result = asObject(item)
    if (!result) throw new TypeError('Expected each JSON array item to be an object.')
    return result
  })
}

function asString(value: JsonValue | undefined): string | null {
  return typeof value === 'string' ? value : null
}

function requireString(value: JsonValue | undefined, description: string): string {
  const result = asString(value)
  expect(result, description).toBeTruthy()
  return result as string
}

function requireObject(value: JsonValue | undefined, description: string): JsonObject {
  const result = asObject(value)
  expect(result, description).not.toBeNull()
  return result as JsonObject
}

function assertIsolatedTarget() {
  expect(projectId).toBe('hfl-phase31-isolated-20261217')
  expect(testWorkdir.toLowerCase()).toBe(String.raw`c:\users\fares\appdata\local\temp\hands-free-learning-disposable-supabase-guz0eo`)
  expect(new URL(apiUrl).hostname).toBe('127.0.0.1')
  expect(new URL(apiUrl).port).toBe('56301')
  expect(new URL(mailpitUrl).hostname).toBe('127.0.0.1')
  expect(new URL(mailpitUrl).port).toBe('56304')
  expect(anonKey).not.toBe('')
  expect(serviceKey).not.toBe('')
}

async function request(path: string, options: {
  method?: string
  body?: unknown
  token?: string
  service?: boolean
  headers?: Record<string, string>
  base?: string
} = {}): Promise<JsonResponse> {
  const key = options.service ? serviceKey : anonKey
  const token = options.token ?? key
  const response = await fetch(new URL(path, options.base ?? apiUrl), {
    method: options.method ?? 'GET',
    headers: {
      apikey: key,
      Authorization: `Bearer ${token}`,
      ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...options.headers,
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    redirect: 'manual',
  })
  const text = await response.text()
  let json: JsonValue = null
  try { json = text ? JSON.parse(text) as JsonValue : null } catch { /* Auth verification can return a redirect body. */ }
  return { response, json, text }
}

async function waitForMessage(email: string) {
  const expected = email.toLowerCase()
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const response = await fetch(new URL('/api/v1/messages', mailpitUrl))
    if (response.ok) {
      const payload = await response.json() as { messages?: Array<{ ID: string; To?: Array<{ Address?: string }> }> }
      const message = (payload.messages ?? []).find((item) => (item.To ?? []).some((to) => to.Address?.toLowerCase() === expected))
      if (message) {
        const detail = await fetch(new URL(`/api/v1/message/${encodeURIComponent(message.ID)}`, mailpitUrl))
        expect(detail.ok).toBe(true)
        return { id: message.ID, detail: await detail.json() as { HTML?: string; Text?: string } }
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error('A synthetic local Auth email was not delivered to Mailpit.')
}

function findSignupLink(detail: { HTML?: string; Text?: string }): string {
  const source = `${detail.HTML ?? ''}\n${detail.Text ?? ''}`.replaceAll('&amp;', '&').replaceAll('&#x3D;', '=')
  const link = [...source.matchAll(/href=(["'])([^"']+)\1/gi)].map((match) => match[2])
    .find((candidate) => candidate.includes('/auth/v1/verify') && candidate.includes('type=signup'))
    ?? source.match(/https?:[^\s"'<>]*auth\/v1\/verify[^\s"'<>]*type=signup[^\s"'<>]*/i)?.[0]
  expect(link, 'Mailpit signup message contains its confirmation link').toBeTruthy()
  return link!.replaceAll('&amp;', '&')
}

async function confirmSignup(email: string) {
  const message = await waitForMessage(email)
  const link = findSignupLink(message.detail)
  const verified = await request(link, { base: new URL(link).origin })
  const destination = verified.response.headers.get('location') ?? verified.text
  try {
    const params = new URL(destination).hash.slice(1)
    if (new URLSearchParams(params).has('access_token')) return
  } catch { /* Fall through to token_hash verification. */ }
  const rawToken = new URL(link).searchParams.get('token')
  expect(rawToken, 'Mailpit confirmation link contains its local token').toBeTruthy()
  const result = await request('/auth/v1/verify', {
    method: 'POST', body: { token_hash: rawToken, type: 'signup' }, base: new URL(link).origin,
  })
  expect(result.response.ok, 'Local Auth accepted the signup confirmation token').toBe(true)
}

async function createConfirmedUser(label: string) {
  const suffix = randomUUID()
  const email = `phase31-${label}-${suffix}@example.test`
  const password = `Local-${randomBytes(24).toString('hex')}Aa1!`
  emails.add(email.toLowerCase())
  const result = await request('/auth/v1/signup', {
    method: 'POST', body: { email, password, data: { display_name: `Phase 3.1 ${label}` } },
  })
  expect(result.response.ok, `Synthetic ${label} signup succeeded`).toBe(true)
  const resultObject = asObject(result.json)
  const user = asObject(resultObject?.user) ?? resultObject
  const id = requireString(user?.id, `Synthetic ${label} signup returned an Auth identity`)
  users.push({ id, email })
  await confirmSignup(email)
  return { id, email, password }
}

function decodeBase32(value: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const bits = [...value.replace(/=+$/, '').toUpperCase()].map((character) => {
    const index = alphabet.indexOf(character)
    expect(index, 'Local TOTP secret uses valid base32').toBeGreaterThanOrEqual(0)
    return index.toString(2).padStart(5, '0')
  }).join('')
  const bytes: number[] = []
  for (let offset = 0; offset + 8 <= bits.length; offset += 8) bytes.push(Number.parseInt(bits.slice(offset, offset + 8), 2))
  return Buffer.from(bytes)
}

function totp(secret: string, now = Date.now()): string {
  const message = Buffer.alloc(8)
  message.writeBigUInt64BE(BigInt(Math.floor(now / 30_000)))
  const digest = createHmac('sha1', decodeBase32(secret)).update(message).digest()
  const offset = digest[digest.length - 1] & 15
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}

async function provisionSyntheticAdministrator() {
  const suffix = randomUUID()
  const email = `phase31-admin-${suffix}@example.test`
  const password = `Local-${randomBytes(24).toString('hex')}Aa1!`
  emails.add(email.toLowerCase())
  const created = await request('/auth/v1/admin/users', {
    method: 'POST', service: true,
    body: { email, password, email_confirm: true, user_metadata: { display_name: 'Phase 3.1 temporary reviewer' } },
  })
  expect(created.response.ok, 'Local Auth created a synthetic, email-confirmed admin test identity').toBe(true)
  const createdUser = requireObject(created.json, 'Local Auth returned its synthetic administrator identity')
  const createdUserId = requireString(createdUser.id, 'Local Auth returned the synthetic administrator ID')
  users.push({ id: createdUserId, email })

  const revokeStudent = await request(`/rest/v1/user_roles?user_id=eq.${createdUserId}&role=eq.student&revoked_at=is.null`, {
    method: 'PATCH', service: true, body: { revoked_at: new Date().toISOString() }, headers: { Prefer: 'return=minimal' },
  })
  expect(revokeStudent.response.ok, 'Harness revoked the temporary admin identity student fixture role').toBe(true)
  const grantAdmin = await request('/rest/v1/user_roles', {
    method: 'POST', service: true, body: { user_id: createdUserId, role: 'administrator' }, headers: { Prefer: 'return=minimal' },
  })
  expect(grantAdmin.response.ok, 'Harness provisioned only its synthetic administrator fixture').toBe(true)

  const login = await request('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } })
  const loginData = requireObject(login.json, 'Synthetic administrator token response is an object')
  const loginToken = requireString(loginData.access_token, 'Synthetic administrator signed in at AAL1')
  expect(login.response.ok, 'Synthetic administrator signed in at AAL1').toBe(true)
  const enrollment = await request('/auth/v1/factors', {
    method: 'POST', token: loginToken, body: { factor_type: 'totp', friendly_name: 'temporary local browser integration factor' },
  })
  const enrollmentData = requireObject(enrollment.json, 'Local Auth returned its synthetic TOTP factor')
  const factorId = requireString(enrollmentData.id, 'Local Auth enrolled the synthetic administrator TOTP factor')
  const totpData = requireObject(enrollmentData.totp, 'Local Auth returned TOTP setup details')
  const totpSecret = requireString(totpData.secret, 'Local Auth returned its TOTP setup secret')
  expect(enrollment.response.ok, 'Local Auth enrolled the synthetic administrator TOTP factor').toBe(true)
  const challenge = await request(`/auth/v1/factors/${factorId}/challenge`, {
    method: 'POST', token: loginToken, body: { factor_id: factorId },
  })
  const challengeData = requireObject(challenge.json, 'Local Auth returned its MFA challenge')
  const challengeId = requireString(challengeData.id, 'Local Auth issued the synthetic administrator MFA challenge')
  expect(challenge.response.ok, 'Local Auth issued the synthetic administrator MFA challenge').toBe(true)
  while (Date.now() % 30_000 > 26_000) await new Promise((resolve) => setTimeout(resolve, 250))
  const verified = await request(`/auth/v1/factors/${factorId}/verify`, {
    method: 'POST', token: loginToken,
    body: { factor_id: factorId, challenge_id: challengeId, code: totp(totpSecret) },
  })
  const verifiedData = requireObject(verified.json, 'Local Auth returned the verified MFA session')
  const verifiedToken = requireString(verifiedData.access_token, 'Synthetic administrator completed MFA')
  expect(verified.response.ok, 'Synthetic administrator completed MFA').toBe(true)
  const payload = JSON.parse(Buffer.from(verifiedToken.split('.')[1], 'base64url').toString('utf8')) as { aal?: string }
  expect(payload.aal, 'Synthetic administrator approval session reached AAL2').toBe('aal2')
  return verifiedToken
}

async function prepareTeacher() {
  assertIsolatedTarget()
  const student = await createConfirmedUser('student')
  const teacher = await createConfirmedUser('teacher')
  const signedIn = await request('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: teacher.email, password: teacher.password } })
  const signedInData = requireObject(signedIn.json, 'Confirmed synthetic teacher token response is an object')
  const signedInToken = requireString(signedInData.access_token, 'Confirmed synthetic teacher applicant signed in')
  expect(signedIn.response.ok, 'Confirmed synthetic teacher applicant signed in').toBe(true)
  const application = await request('/rest/v1/rpc/request_teacher_application', {
    method: 'POST', token: signedInToken,
    body: { p_subject: 'Local integration testing', p_qualifications: 'Synthetic qualifications for isolated teacher approval and Chromium validation.' },
  })
  expect(application.response.ok && application.json, 'Verified synthetic student submitted a teacher application through the application RPC').toBeTruthy()
  const applicationId = asString(application.json) ?? asString(asObject(application.json)?.data)
  expect(applicationId, 'Teacher application RPC returned an ID').toBeTruthy()

  const administratorToken = await provisionSyntheticAdministrator()
  const approval = await request('/rest/v1/rpc/review_teacher_application', {
    method: 'POST', token: administratorToken,
    body: { p_id: applicationId, p_approve: true, p_note: 'Approved by temporary AAL2 isolated integration fixture.' },
  })
  expect(approval.response.ok, 'AAL2 administrator approved the synthetic teacher application').toBe(true)
  const applicationState = await request(`/rest/v1/teacher_applications?id=eq.${applicationId}&select=status,decided_at`, { service: true })
  expect(applicationState.response.ok, 'Harness can inspect the synthetic teacher application state').toBe(true)
  expect(asObjects(applicationState.json)[0], 'Synthetic teacher application is recorded as approved').toMatchObject({ status: 'approved' })
  const profileState = await request(`/rest/v1/profiles?id=eq.${teacher.id}&select=email_verified_at,disabled_at`, { service: true })
  expect(profileState.response.ok, 'Harness can inspect the synthetic teacher profile state').toBe(true)
  expect(asObjects(profileState.json)[0], 'Synthetic teacher profile has verified email and is enabled').toMatchObject({ email_verified_at: expect.any(String), disabled_at: null })
  const roles = await request(`/rest/v1/user_roles?user_id=eq.${teacher.id}&select=role,revoked_at`, { service: true })
  const activeRoles = asObjects(roles.json).filter((role) => role.revoked_at === null).map((role) => asString(role.role)).filter((role): role is string => role !== null)
  expect(activeRoles, 'Approved teacher received the teacher role without administrator access').toContain('teacher')
  expect(activeRoles, 'Approved teacher did not receive administrator access').not.toContain('administrator')
  const cli = process.env.SUPABASE_CLI_EXECUTABLE
  expect(cli, 'Read-only RLS diagnosis uses the configured Supabase CLI').toBeTruthy()
  const claims = JSON.stringify({ sub: teacher.id, role: 'authenticated', aal: 'aal1' })
  const sql = `with claims as materialized (select set_config('request.jwt.claim.sub','${teacher.id}',true),set_config('request.jwt.claim.role','authenticated',true),set_config('request.jwt.claims','${claims}',true)) select auth.uid()::text as jwt_sub,private.is_verified_user() as verified,private.current_user_has_role('teacher'::public.app_role) as teacher_role,private.is_approved_teacher() as approved_teacher from claims`
  const diagnosisText = execFileSync(cli!, ['db', 'query', '--read-only', '--output-format', 'json', '--workdir', testWorkdir, sql], {
    encoding: 'utf8', env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1' }, stdio: ['ignore', 'pipe', 'pipe'],
  })
  const jsonStart = diagnosisText.indexOf('{')
  const jsonEnd = diagnosisText.lastIndexOf('}')
  const diagnosis = JSON.parse(diagnosisText.slice(jsonStart, jsonEnd + 1)) as { rows?: Array<Record<string, unknown>> }
  expect(diagnosis.rows?.[0], 'Database-side teacher RLS predicates are all true for the signed-in synthetic teacher').toMatchObject({ jwt_sub: teacher.id, verified: true, teacher_role: true, approved_teacher: true })
  const probeSlug = `phase31-rls-probe-${randomUUID().replaceAll('-', '')}`
  const returningProbeSlug = `${probeSlug}-returning`
  const probeSql = `do $phase31_probe$ declare v_no_return text:='PASS'; v_returning text:='PASS'; v_message text; v_id uuid:='${randomUUID()}'; v_return_id uuid; v_visible integer; begin perform set_config('request.jwt.claim.sub','${teacher.id}',true); perform set_config('request.jwt.claim.role','authenticated',true); perform set_config('request.jwt.claims','${claims}',true); perform set_config('role','authenticated',true); begin insert into public.courses(id,slug,scope,owner_teacher_id) values (v_id,'${probeSlug}','public','${teacher.id}'); exception when others then get stacked diagnostics v_message=message_text; v_no_return:=sqlstate||':'||v_message; end; if v_no_return='PASS' then select count(*) into v_visible from public.courses where id=v_id; end if; begin insert into public.courses(slug,scope,owner_teacher_id) values ('${returningProbeSlug}','public','${teacher.id}') returning id into v_return_id; exception when others then get stacked diagnostics v_message=message_text; v_returning:=sqlstate||':'||v_message; end; raise exception 'PHASE31_PROBE no_return=% select_visible=% returning=%',v_no_return,v_visible,v_returning; end $phase31_probe$;`
  const directInsert = spawnSync(cli!, ['db', 'query', '--workdir', testWorkdir, probeSql], {
    encoding: 'utf8', env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1' }, stdio: ['ignore', 'pipe', 'pipe'],
  })
  console.log(`teacher_rls_direct_insert_probe=${JSON.stringify({ exitCode: directInsert.status, result: `${directInsert.stdout ?? ''}${directInsert.stderr ?? ''}`.match(/PHASE31_PROBE[^\r\n]*/)?.[0], spawnError: directInsert.error?.message })}`)
  return { student, teacher }
}

async function cleanup() {
  const problems: string[] = []
  try {
    if (courseSlug) {
      const courseRows = await request(`/rest/v1/courses?slug=eq.${encodeURIComponent(courseSlug)}&select=id`, { service: true })
      const courseId = asString(asObject(Array.isArray(courseRows.json) ? courseRows.json[0] : undefined)?.id)
      if (courseId) {
        const versions = await request(`/rest/v1/course_versions?course_id=eq.${courseId}&select=id`, { service: true })
        const versionIds = asObjects(versions.json).map((row) => asString(row.id)).filter((id): id is string => id !== null)
        if (versionIds.length) {
          const versionFilter = `in.(${versionIds.join(',')})`
          const assessments = await request(`/rest/v1/assessments?course_version_id=${versionFilter}&select=id`, { service: true })
          for (const assessment of asObjects(assessments.json)) {
            const assessmentId = asString(assessment.id)
            if (!assessmentId) continue
            const removedVersions = await request(`/rest/v1/assessment_versions?assessment_id=eq.${assessmentId}`, { method: 'DELETE', service: true })
            if (!removedVersions.response.ok) problems.push('assessment versions')
            const removedAssessment = await request(`/rest/v1/assessments?id=eq.${assessmentId}`, { method: 'DELETE', service: true })
            if (!removedAssessment.response.ok) problems.push('assessment')
          }
          const removedCourseVersions = await request(`/rest/v1/course_versions?id=${versionFilter}`, { method: 'DELETE', service: true })
          if (!removedCourseVersions.response.ok) problems.push('course versions')
        }
        const removedCourse = await request(`/rest/v1/courses?id=eq.${courseId}`, { method: 'DELETE', service: true })
        if (!removedCourse.response.ok) problems.push('course')
      }
    }
  } catch { problems.push('course fixture') }

  for (const user of users) {
    for (const tablePath of [
      `/rest/v1/teacher_applications?applicant_id=eq.${user.id}`,
      `/rest/v1/user_roles?user_id=eq.${user.id}`,
      `/rest/v1/profiles?id=eq.${user.id}`,
    ]) {
      try {
        const result = await request(tablePath, { method: 'DELETE', service: true, headers: { Prefer: 'return=minimal' } })
        if (!result.response.ok) problems.push('owned identity records')
      } catch { problems.push('owned identity records') }
    }
    try {
      const removed = await request(`/auth/v1/admin/users/${user.id}`, { method: 'DELETE', service: true })
      if (!removed.response.ok) problems.push('synthetic Auth identity')
    } catch { problems.push('synthetic Auth identity') }
  }
  try {
    const response = await fetch(new URL('/api/v1/messages', mailpitUrl))
    if (response.ok) {
      const payload = await response.json() as { messages?: Array<{ ID: string; To?: Array<{ Address?: string }> }> }
      for (const message of payload.messages ?? []) {
        if ((message.To ?? []).some((to) => emails.has(to.Address?.toLowerCase() ?? ''))) {
          await fetch(new URL(`/api/v1/messages/${encodeURIComponent(message.ID)}`, mailpitUrl), { method: 'DELETE' })
        }
      }
    }
  } catch { problems.push('owned Mailpit messages') }
  expect(problems, 'Synthetic fixtures were cleaned up from the isolated project').toEqual([])
}

test.describe('isolated real-role authentication in Chromium', () => {
  test.describe.configure({ mode: 'serial' })

  test.beforeAll(async () => {
    test.setTimeout(120_000)
    fixtureDetails = await prepareTeacher()
  })

  test.afterAll(async () => {
    test.setTimeout(30_000)
    await cleanup()
  })

  test('student and approved teacher sessions route by role and persist in Teacher Workspace', async ({ page }) => {
    test.setTimeout(180_000)
    expect(fixtureDetails, 'Synthetic browser fixtures were prepared').toBeTruthy()
    const { student, teacher } = fixtureDetails!
    const errors: string[] = []
    const failedLocalRequests: string[] = []
    const badLocalResponses: Array<{ path: string; status: number; body?: string; requestBody?: string; tokenSub?: string; tokenRole?: string; tokenAud?: string }> = []
    await page.route(/https?:\/\/fonts\.(?:googleapis|gstatic)\.com\//, (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
    page.on('requestfailed', (request) => { if (/127\.0\.0\.1|localhost/.test(request.url())) failedLocalRequests.push(request.url()) })
    page.on('response', (response) => {
      if (/127\.0\.0\.1|localhost/.test(response.url()) && response.status() >= 400) {
        void response.text().then((body) => {
          const request = response.request()
          const authorization = request.headers()['authorization'] ?? ''
          let claims: { sub?: string; role?: string; aud?: string } = {}
          try { claims = JSON.parse(Buffer.from(authorization.slice('Bearer '.length).split('.')[1], 'base64url').toString('utf8')) as typeof claims } catch { /* Do not include raw tokens in diagnostics. */ }
          badLocalResponses.push({ path: new URL(response.url()).pathname, status: response.status(), body: body.slice(0, 500), requestBody: request.postData()?.slice(0, 300), tokenSub: claims.sub, tokenRole: claims.role, tokenAud: claims.aud })
        }).catch(() => badLocalResponses.push({ path: new URL(response.url()).pathname, status: response.status() }))
      }
    })

    await page.goto('/')
    await page.locator('#login-email').fill(student.email)
    await page.locator('#login-password').fill(student.password)
    await page.locator('#login-title').locator('..').locator('..').locator('form button[type="submit"]').click()
    await expect(page).toHaveURL(/\/student$/)
    await expect(page.locator('.student-auth-workspace')).toBeVisible()
    await page.goto('/teacher')
    await expect(page.getByRole('heading', { name: /لا يتوفر دور نشط لهذا الحساب/ })).toBeVisible()
    await expect(page.locator('.student-auth-workspace')).toHaveCount(0)
    await expect(page.locator('.teacher-workspace')).toHaveCount(0)
    await page.getByRole('button', { name: /تسجيل الخروج/ }).click()
    await expect(page.locator('#login-title')).toBeVisible()

    await page.locator('#login-email').fill(teacher.email)
    await page.locator('#login-password').fill(teacher.password)
    await page.locator('#login-title').locator('..').locator('..').locator('form button[type="submit"]').click()
    await expect(page).toHaveURL(/\/teacher$/)
    await expect(page.locator('#teacher-dashboard-title')).toBeVisible()
    await expect(page.locator('.student-auth-workspace')).toHaveCount(0)
    await expect(page.locator('.admin-review-dashboard')).toHaveCount(0)

    for (const width of [320, 375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await expect(page.locator('#teacher-dashboard-title')).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `teacher view has no horizontal overflow at ${width}px`).toBe(true)
    }

    await page.reload()
    await expect(page).toHaveURL(/\/teacher$/)
    await expect(page.locator('#teacher-dashboard-title')).toBeVisible()

    const title = `Phase 3.1 assessment ${randomUUID()}`
    const updatedTitle = `${title} updated`
    courseSlug = `phase31-${randomUUID()}`
    await page.locator('.teacher-create-course summary').click()
    const courseForm = page.locator('.teacher-create-course form')
    await courseForm.locator('[name="slug"]').fill(courseSlug)
    await courseForm.locator('[name="title"]').fill(`Phase 3.1 course ${courseSlug}`)
    await courseForm.locator('textarea[name="description"]').fill('Synthetic course created through Teacher Workspace.')
    await courseForm.locator('button[type="submit"]').click()
    const card = page.locator('article.teacher-course-card').filter({ hasText: courseSlug })
    await card.waitFor({ state: 'visible', timeout: 8_000 }).catch(async () => {
      const statusText = await page.locator('[role="status"], [role="alert"]').allTextContents()
      const existing = await request(`/rest/v1/courses?slug=eq.${encodeURIComponent(courseSlug)}&select=id`, { service: true })
      console.log(`course_create_debug=${JSON.stringify({ statusText, apiFailures: badLocalResponses, apiRequestFailures: failedLocalRequests.length, storedCourseCount: Array.isArray(existing.json) ? existing.json.length : null })}`)
    })
    await expect(card).toHaveCount(1)
    await card.locator('button.destination-action').click()
    await expect(page.locator('#teacher-assessments')).toBeVisible()

    const createAssessment = page.locator('form.teacher-assessment-create')
    await createAssessment.locator('input[name="title"]').fill(title)
    await createAssessment.locator('textarea[name="description"]').fill('Created and saved through the real teacher UI.')
    await createAssessment.locator('input[name="duration"]').fill('25')
    await createAssessment.locator('button[type="submit"]').click()
    const editor = page.locator('.teacher-assessment-editor')
    await expect(editor.locator('h3')).toHaveText(title)
    const settings = editor.locator('form.account-form')
    await settings.locator('input[type="text"]').first().fill(updatedTitle)
    await settings.locator('textarea').first().fill('Updated through a real teacher session.')
    await settings.locator('input[type="number"]').first().fill('30')
    await settings.locator('button[type="submit"]').click()
    await expect(editor.locator('h3')).toHaveText(updatedTitle)

    const stored = await request(`/rest/v1/assessment_versions?title=eq.${encodeURIComponent(updatedTitle)}&select=id,status,duration_minutes,description` , { token: await teacherAccessToken(page) })
    expect(stored.response.ok, 'Teacher session can read its saved assessment version').toBe(true)
    const storedRows = asObjects(stored.json)
    expect(storedRows).toHaveLength(1)
    expect(storedRows[0]).toMatchObject({ status: 'draft', duration_minutes: 30, description: 'Updated through a real teacher session.' })

    await page.locator('.account-session-bar .account-button-quiet').click()
    await expect(page.locator('#login-title')).toBeVisible()
    await page.goto('/teacher')
    await expect(page.locator('#login-title')).toBeVisible()
    await expect(page.locator('.teacher-workspace')).toHaveCount(0)
    await page.evaluate(() => localStorage.clear())
    await page.reload()
    await expect(page.locator('#login-title')).toBeVisible()
    expect(errors, 'Chromium reported no console or unhandled errors').toEqual([])
    expect(failedLocalRequests, 'Chromium had no failed local application or Supabase requests').toEqual([])
    expect(badLocalResponses, 'Chromium received no local API errors').toEqual([])
  })
})

async function teacherAccessToken(page: Page) {
  const email = await page.locator('.account-session-user small').innerText()
  const match = email.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)
  expect(match, 'Teacher session bar exposed the synthetic teacher email for test identity matching').toBeTruthy()
  const signedIn = await request('/auth/v1/token?grant_type=password', {
    method: 'POST', body: { email: match![0], password: fixtureDetails?.teacher.password },
  })
  return requireString(asObject(signedIn.json)?.access_token, 'Local teacher token response returned an access token')
}
