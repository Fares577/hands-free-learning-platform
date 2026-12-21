import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import http from 'node:http'
import { once } from 'node:events'
import { assertDisposableLocalServiceUrl, getDisposableEnvironmentOptions, getInheritedLocalEnvironment, resolveDisposableSupabaseTestWorkdir, SUPABASE_CLI_VERSION } from './disposableSupabaseTestEnv.mjs'

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const disposableOptions = getDisposableEnvironmentOptions(process.env)
const testWorkdir = await resolveDisposableSupabaseTestWorkdir(process.env.SUPABASE_TEST_WORKDIR, repositoryRoot, {
  environment: process.env,
  ...disposableOptions,
})
assert.equal(realpathSync(process.cwd()).toLowerCase(), testWorkdir.toLowerCase(), 'Storage fixtures must run from their verified isolated workdir')
const baseUrl = process.env.SUPABASE_URL
const anonKey = process.env.SUPABASE_ANON_KEY
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
assert.ok(baseUrl && anonKey && serviceKey, 'Set local SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY in the invoking process')
assertDisposableLocalServiceUrl(baseUrl, disposableOptions.ports.api, 'Storage API URL')

const prefix = randomUUID()
const teacherEmail = `storage-teacher-${prefix}@local.invalid`
const readerEmail = `storage-reader-${prefix}@local.invalid`
const outsiderEmail = `storage-outsider-${prefix}@local.invalid`
const password = `${randomBytes(32).toString('hex')}Aa1!`
const ids = { teacher: null, reader: null, outsider: null, class: randomUUID(), otherClass: randomUUID(), course: randomUUID(), draft: randomUUID(), published: randomUUID(), draftModule: randomUUID(), publishedModule: randomUUID(), draftLesson: randomUUID(), publishedLesson: randomUUID(), review: randomUUID(), enrollment: randomUUID(), otherEnrollment: randomUUID(), assignment: randomUUID(), attachment: randomUUID() }
const pathDraft = `${ids.course}/${ids.draft}/${ids.draftLesson}/upload-${prefix}.pdf`
const pathPublished = `${ids.course}/${ids.published}/${ids.publishedLesson}/reader-${prefix}.pdf`
const madeObjects = []
const madeUsers = []
let fixturesCreated = false

function headers(token = anonKey) {
  return { apikey: anonKey, authorization: `Bearer ${token}` }
}

async function request(path, { token = anonKey, method = 'GET', body, contentType } = {}) {
  const h = headers(token)
  if (contentType) h['content-type'] = contentType
  return fetch(new URL(path, baseUrl), { method, headers: h, body })
}

async function createUser(email) {
  const response = await fetch(new URL('/auth/v1/admin/users', baseUrl), {
    method: 'POST', headers: { ...headers(serviceKey), 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { display_name: `Storage test ${email}` } }),
  })
  assert.equal(response.status, 200, `Local Auth admin user creation returned HTTP ${response.status}`)
  const id = (await response.json()).id
  madeUsers.push(id)
  return id
}

async function signIn(email) {
  const response = await fetch(new URL('/auth/v1/token?grant_type=password', baseUrl), {
    method: 'POST', headers: { ...headers(), 'content-type': 'application/json' }, body: JSON.stringify({ email, password }),
  })
  assert.equal(response.status, 200, `Local password sign-in returned HTTP ${response.status}`)
  return (await response.json()).access_token
}

function sqlLiteral(value) {
  assert.match(value, /^[a-f0-9-]+$/i, 'SQL fixture values are generated UUIDs only')
  return `'${value}'`
}

function runSql(sql) {
  const dir = mkdtempSync(join(tmpdir(), 'storage-api-test-'))
  const file = join(dir, 'fixture.sql')
  writeFileSync(file, sql, 'utf8')
  try {
    const localCliEnv = { ...getInheritedLocalEnvironment(process.env), SUPABASE_TELEMETRY_DISABLED: '1' }
    const cliExecutable = process.env.SUPABASE_CLI_EXECUTABLE?.trim()
    if (cliExecutable) {
      return execFileSync(cliExecutable, ['db', 'query', '--file', file, '--output-format', 'json'], {
        encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], cwd: testWorkdir, env: localCliEnv,
      })
    }
    return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `& npx.cmd --yes supabase@${SUPABASE_CLI_VERSION} db query --file '${file}' --output-format json`], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], cwd: testWorkdir, env: localCliEnv })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function objectUrl(bucket, name) {
  return `/storage/v1/object/${encodeURIComponent(bucket)}/${name.split('/').map(encodeURIComponent).join('/')}`
}

async function upload(bucket, name, token, type, bytes) {
  const response = await request(objectUrl(bucket, name), { token, method: 'POST', body: bytes, contentType: type })
  if (response.ok) madeObjects.push([bucket, name])
  return response
}

function expectDenied(response, label) {
  assert.ok(!response.ok, `${label} unexpectedly returned HTTP ${response.status}`)
  console.log(`PASS ${label} (HTTP ${response.status})`)
}

async function assertOversizeRejected(bucket, name, token, contentType, limit) {
  const total = limit + 1
  const responsePromise = new Promise((resolve, reject) => {
    let responseStatus
    const req = http.request(new URL(objectUrl(bucket, name), baseUrl), {
      method: 'POST', headers: { ...headers(token), 'content-type': contentType, 'content-length': String(total), 'x-upsert': 'false' }, timeout: 120000,
    }, (res) => {
      responseStatus = res.statusCode
      const parts = []
      res.on('data', (part) => parts.push(part))
      res.on('end', () => { resolve({ status: responseStatus, body: Buffer.concat(parts).toString('utf8') }); req.destroy() })
    })
    req.on('timeout', () => req.destroy(new Error('Timed out sending the isolated over-limit fixture')))
    req.on('error', (error) => { if (responseStatus == null) reject(error) })
    const chunk = Buffer.alloc(1024 * 1024)
    const produce = async () => {
      try {
        req.flushHeaders()
        let sent = 0
        while (sent < total && !req.destroyed && responseStatus == null) {
          const next = Math.min(chunk.length, total - sent)
          if (!req.write(chunk.subarray(0, next))) {
            const result = await Promise.race([once(req, 'drain').then(() => null), responsePromise])
            if (result != null) return
          }
          sent += next
        }
        if (responseStatus == null && !req.destroyed) req.end()
      } catch (error) {
        if (responseStatus == null) reject(error)
      }
    }
    queueMicrotask(produce)
  })
  const result = await responsePromise
  if (result.status >= 200 && result.status < 300) madeObjects.push([bucket, name])
  const sizeRejection = result.status === 413 || (result.status === 400 && /size|limit|large|exceed|maximum/i.test(result.body))
  assert.ok(sizeRejection, `${bucket} should reject ${total} bytes due to its configured size limit (HTTP ${result.status})`)
  console.log(`PASS ${bucket} rejects a ${total}-byte upload over its configured limit (HTTP ${result.status})`)
}
async function cleanup() {
  for (const [bucket, name] of madeObjects.reverse()) {
    await fetch(new URL(objectUrl(bucket, name), baseUrl), { method: 'DELETE', headers: headers(serviceKey) }).catch(() => {})
  }
  if (fixturesCreated) {
    const [teacher, reader, outsider] = [ids.teacher, ids.reader, ids.outsider].map(sqlLiteral)
    const courseId = sqlLiteral(ids.course)
    const sql = `do $$ begin
update public.courses set current_published_version_id=null where id=${courseId};
update public.course_versions set status='draft',published_at=null where course_id=${courseId} and status='published';
delete from public.lesson_attachments where lesson_id in (${sqlLiteral(ids.draftLesson)},${sqlLiteral(ids.publishedLesson)});
delete from public.lessons where id in (${sqlLiteral(ids.draftLesson)},${sqlLiteral(ids.publishedLesson)});
delete from public.course_modules where id in (${sqlLiteral(ids.draftModule)},${sqlLiteral(ids.publishedModule)});
delete from public.content_reviews where id=${sqlLiteral(ids.review)};
delete from public.class_courses where id=${sqlLiteral(ids.assignment)};
update public.courses set current_published_version_id=null where id=${courseId};
delete from public.course_versions where id in (${sqlLiteral(ids.draft)},${sqlLiteral(ids.published)});
delete from public.courses where id=${courseId};
delete from public.class_enrollments where id in (${sqlLiteral(ids.enrollment)},${sqlLiteral(ids.otherEnrollment)});
delete from public.classes where id in (${sqlLiteral(ids.class)},${sqlLiteral(ids.otherClass)});
delete from public.teacher_applications where applicant_id=${teacher};
delete from public.user_roles where user_id in (${teacher},${reader},${outsider});
delete from public.profiles where id in (${teacher},${reader},${outsider});
delete from auth.users where id in (${teacher},${reader},${outsider});
end $$;`
    try { runSql(sql) } catch { console.error('CLEANUP WARNING: isolated SQL fixtures may need manual cleanup; fixture UUID:', prefix) }
  }
  if (madeUsers.length) {
    const users = madeUsers.map(sqlLiteral).join(',')
    try { runSql('do $$ begin delete from public.teacher_applications where applicant_id in (' + users + '); delete from public.user_roles where user_id in (' + users + '); delete from public.profiles where id in (' + users + '); delete from auth.users where id in (' + users + '); end $$;') }
    catch { console.error('CLEANUP WARNING: isolated Auth users may need manual cleanup; fixture UUID:', prefix) }
  }
}

try {
  const bucketQuery = runSql("select id,public,file_size_limit,allowed_mime_types from storage.buckets where id in ('lesson-documents','lesson-media') order by id;")
  let bucketPayload
  try {
    bucketPayload = JSON.parse(bucketQuery.trim())
  } catch {
    assert.fail('Could not parse local bucket configuration query JSON output')
  }
  const buckets = Array.isArray(bucketPayload) ? bucketPayload : bucketPayload?.rows
  assert.ok(Array.isArray(buckets), 'Local bucket configuration query did not return a row array')
  assert.deepEqual(buckets.map(({ id, public: isPublic, file_size_limit }) => [id, isPublic, Number(file_size_limit)]), [
    ['lesson-documents', false, 104857600], ['lesson-media', false, 524288000],
  ])
  assert.deepEqual(buckets[0].allowed_mime_types, ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.ms-powerpoint'])
  assert.deepEqual(buckets[1].allowed_mime_types, ['video/mp4', 'video/webm', 'audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/wav'])
  console.log('PASS local bucket privacy, size limits, and MIME allow-lists')

  ids.teacher = await createUser(teacherEmail)
  ids.reader = await createUser(readerEmail)
  ids.outsider = await createUser(outsiderEmail)
  const teacherToken = await signIn(teacherEmail)
  const readerToken = await signIn(readerEmail)
  const outsiderToken = await signIn(outsiderEmail)
  const [teacher, reader, outsider, classId, otherClassId, courseId, draft, published, draftModule, publishedModule, draftLesson, publishedLesson, review, enrollment, otherEnrollment, assignment, attachment] =
    [ids.teacher, ids.reader, ids.outsider, ids.class, ids.otherClass, ids.course, ids.draft, ids.published, ids.draftModule, ids.publishedModule, ids.draftLesson, ids.publishedLesson, ids.review, ids.enrollment, ids.otherEnrollment, ids.assignment, ids.attachment].map(sqlLiteral)
  runSql(`do $$ begin
update public.user_roles set revoked_at=now() where user_id=${teacher} and revoked_at is null;
insert into public.user_roles(user_id,role) values(${teacher},'teacher');
insert into public.teacher_applications(applicant_id,subject_area,qualifications,status,decided_by,decided_at) values(${teacher},'integration','Isolated local Storage integration fixture','approved',${teacher},now());
insert into public.classes(id,teacher_id,name) values(${classId},${teacher},'Isolated Storage API integration'),(${otherClassId},${teacher},'Isolated Storage API outsider');
insert into public.class_enrollments(id,class_id,student_id,status,reviewed_at,reviewed_by) values(${enrollment},${classId},${reader},'active',now(),${teacher}),(${otherEnrollment},${otherClassId},${outsider},'active',now(),${teacher});
insert into public.courses(id,slug,scope,owner_teacher_id) values(${courseId},'storage-it-${prefix.replaceAll('-', '')}','class',${teacher});
insert into public.course_versions(id,course_id,version_number,title,status,created_by) values(${draft},${courseId},1,'Draft upload fixture','draft',${teacher});
insert into public.course_versions(id,course_id,version_number,title,status,created_by,published_at) values(${published},${courseId},2,'Published read fixture','draft',${teacher},null);
insert into public.course_modules(id,course_id,course_version_id,title,position) values(${draftModule},${courseId},${draft},'Draft module',1),(${publishedModule},${courseId},${published},'Published module',1);
insert into public.lessons(id,course_id,course_version_id,module_id,title,position) values(${draftLesson},${courseId},${draft},${draftModule},'Draft lesson',1),(${publishedLesson},${courseId},${published},${publishedModule},'Published lesson',1);
insert into public.lesson_attachments(id,lesson_id,bucket_id,object_path,content_type,mime_type,size_bytes,display_name,created_by) values(${attachment},${publishedLesson},'lesson-documents','${pathPublished}','pdf','application/pdf',1,'integration.pdf',${teacher});
update public.course_versions set status='published',published_at=now() where id=${published};
update public.courses set current_published_version_id=${published} where id=${courseId};
insert into public.content_reviews(id,course_version_id,status,reviewer_id,decided_at) values(${review},${published},'approved',${teacher},now());
insert into public.class_courses(id,class_id,course_id,course_version_id,assigned_by) values(${assignment},${classId},${courseId},${published},${teacher});
end $$;`)

  fixturesCreated = true
  const file = Buffer.from('%PDF-1.4\nStorage API integration fixture\n%%EOF\n')
  const teacherUpload = await upload('lesson-documents', pathDraft, teacherToken, 'application/pdf', file)
  assert.equal(teacherUpload.status, 200, `Authorized draft owner upload returned HTTP ${teacherUpload.status}`)
  console.log('PASS approved draft owner can upload through Storage HTTP API')
  const teacherRead = await request(objectUrl('lesson-documents', pathDraft), { token: teacherToken })
  assert.equal(teacherRead.status, 200, `Draft owner could not read uploaded object (HTTP ${teacherRead.status})`)
  console.log('PASS authorized uploader can read its private object')

  expectDenied(await request(objectUrl('lesson-documents', pathDraft)), 'anonymous cannot read private object')
  expectDenied(await upload('lesson-documents', `${ids.course}/${ids.draft}/${ids.draftLesson}/outsider-${prefix}.pdf`, outsiderToken, 'application/pdf', file), 'user without course ownership cannot upload draft object')
  const badPath = `${ids.course}/${ids.draft}/${randomUUID()}/bad-path-${prefix}.pdf`
  expectDenied(await upload('lesson-documents', badPath, teacherToken, 'application/pdf', file), 'draft owner cannot upload outside its lesson path')
  expectDenied(await upload('lesson-documents', `${ids.course}/${ids.draft}/${ids.draftLesson}/invalid-${prefix}.txt`, teacherToken, 'text/plain', Buffer.from('not allowed')), 'bucket rejects disallowed MIME type')

  const adminObject = await upload('lesson-documents', pathPublished, serviceKey, 'application/pdf', file)
  assert.equal(adminObject.status, 200, `Could not prepare isolated published object (HTTP ${adminObject.status})`)
  assert.equal((await request(objectUrl('lesson-documents', pathPublished), { token: readerToken })).status, 200, 'Enrolled learner should read published attachment')
  console.log('PASS enrolled user can read attached published lesson file')
  expectDenied(await request(objectUrl('lesson-documents', pathPublished), { token: outsiderToken }), 'user outside assigned class cannot read lesson file')

  await assertOversizeRejected('lesson-documents', `${ids.course}/${ids.draft}/${ids.draftLesson}/oversize-doc-${prefix}.pdf`, teacherToken, 'application/pdf', 104857600)
  await assertOversizeRejected('lesson-media', `${ids.course}/${ids.draft}/${ids.draftLesson}/oversize-media-${prefix}.mp4`, teacherToken, 'video/mp4', 524288000)
  console.log('Storage HTTP integration checks passed')
} finally {
  await cleanup()
}
