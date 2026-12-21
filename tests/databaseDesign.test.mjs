import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const migration = readFileSync(new URL('../supabase/migrations/20261109000000_initial_learning_schema.sql', import.meta.url), 'utf8')
const roleGuardMigration = readFileSync(new URL('../supabase/migrations/20261113000000_role_portal_guards.sql', import.meta.url), 'utf8')
const assessmentFreezeMigration = readFileSync(new URL('../supabase/migrations/20261112000000_freeze_assessments_on_submitted_courses.sql', import.meta.url), 'utf8')
const seed = readFileSync(new URL('../supabase/seed.sql', import.meta.url), 'utf8')
const provider = readFileSync(new URL('../src/data/educationProvider.ts', import.meta.url), 'utf8')
const setup = readFileSync(new URL('../supabase/config.toml', import.meta.url), 'utf8')
const schemaContract = readFileSync(new URL('../supabase/tests/schema_contract.test.sql', import.meta.url), 'utf8')
const seedContract = readFileSync(new URL('../supabase/tests/seed_contract.test.sql', import.meta.url), 'utf8')
const rlsBehavior = readFileSync(new URL('../supabase/tests/rls_behavior.test.sql', import.meta.url), 'utf8')

test('schema models the current course, lesson, assessment and progress domain', () => {
  for (const table of ['courses', 'course_versions', 'course_modules', 'lessons', 'lesson_contents', 'assessments', 'assessment_versions', 'assessment_questions', 'assessment_options', 'assessment_attempts', 'assessment_answers', 'lesson_completions', 'student_progress', 'student_activity_logs']) {
    assert.match(migration, new RegExp(`create table public\\.${table}\\s*\\(`), `${table} table exists`)
  }
})

test('all exposed application tables enable RLS and are denied anonymous grants', () => {
  const appTables = ['profiles', 'user_roles', 'teacher_applications', 'classes', 'class_join_codes', 'class_enrollments', 'class_invitations', 'courses', 'course_versions', 'content_reviews', 'class_courses', 'course_modules', 'lessons', 'lesson_contents', 'lesson_attachments', 'assessments', 'assessment_versions', 'assessment_questions', 'assessment_options', 'assessment_attempts', 'assessment_answers', 'student_progress', 'lesson_completions', 'student_activity_logs', 'audit_logs']
  for (const table of appTables) assert.match(migration, new RegExp(`alter table public\\.${table} enable row level security`), `${table} has RLS`)
  assert.match(migration, /from anon,authenticated;/)
})

test('disabled profiles are visible only through their own status marker and cannot retain admin authority', () => {
  assert.match(roleGuardMigration, /grant select\(disabled_at\) on public\.profiles to authenticated/i)
  assert.match(roleGuardMigration, /create or replace function private\.is_admin\(\)[\s\S]*?private\.is_verified_user\(\)[\s\S]*?current_user_has_role\('administrator'::public\.app_role\)[\s\S]*?aal2/i)
  assert.match(rlsBehavior, /update public\.profiles set disabled_at=now\(\)[\s\S]*?not private\.is_admin\(\)[\s\S]*?Disabled administrator RPC is rejected/i)
})

test('answer keys stay private and feedback is gated on a submitted owned attempt', () => {
  assert.match(migration, /create table private\.assessment_answer_keys/)
  assert.match(migration, /revoke all on table private\.assessment_answer_keys from public, anon, authenticated/)
  assert.doesNotMatch(migration, /grant\s+select[^;]*assessment_answer_keys/is)
  assert.match(migration, /public\.get_assessment_review\(p_attempt_id uuid\)/)
  assert.match(migration, /at\.student_id=\(select auth\.uid\(\)\) and at\.status='submitted'/)
})

test('assessment edits require a draft parent and use the shared submission lock by design', () => {
  const accessCheck = assessmentFreezeMigration.match(/create or replace function private\.can_manage_assessment_version\(p_id uuid\)([\s\S]*?)\n\$\$;/i)?.[1]
  assert.ok(accessCheck, 'assessment draft permission helper exists')
  assert.match(accessCheck, /av\.status\s*=\s*'draft'/i)
  assert.match(accessCheck, /cv\.status\s+in\s*\('draft',\s*'published'\)/i)
  assert.match(accessCheck, /private\.can_manage_course\(a\.course_id\)/i)

  const parentGuard = assessmentFreezeMigration.match(/create or replace function private\.guard_assessment_parent_write\(\)([\s\S]*?)\n\$\$;/i)?.[1]
  assert.ok(parentGuard, 'assessment and version parent guard exists')
  assert.match(parentGuard, /lock_assessment_course_versions\(v_old_course_version_id,\s*v_new_course_version_id\)/i)
  assert.match(parentGuard, /new\.status <> 'draft'/i)
  assert.match(parentGuard, /old\.status = 'draft' and new\.status in \('draft', 'published'\)/i)
  assert.match(parentGuard, /old\.status = 'published' and new\.status = 'retired'/i)
  assert.match(parentGuard, /cv\.status = 'published'/i, 'existing assessments cannot be reassigned or archived once parent is published')
  assert.match(assessmentFreezeMigration, /immutable while its course version is under review/i)
})

test('assessment write lock covers status transitions, parent moves, and all write operations', () => {
  const lockHelper = assessmentFreezeMigration.match(/create or replace function private\.lock_assessment_course_versions\(p_source uuid, p_target uuid\)([\s\S]*?)\n\$\$;/i)?.[1]
  assert.ok(lockHelper, 'shared parent locking helper exists')
  assert.match(lockHelper, /lock_assessment_write_scope\(\)/i)
  assert.match(lockHelper, /where cv\.id = any\(array_remove\(array\[p_source, p_target\]/i)
  assert.match(lockHelper, /order by cv\.id\s+for update of cv/i, 'source and destination parents are locked in stable order')
  assert.match(lockHelper, /v_locked = v_expected/i, 'missing source or destination parent is rejected')
  for (const table of ['assessments', 'assessment_versions', 'assessment_questions', 'assessment_options', 'assessment_answer_keys', 'course_versions']) {
    assert.match(assessmentFreezeMigration, new RegExp(`before insert or update or delete on (?:public\\.|private\\.)?${table}`, 'i'), `${table} writes are serialized`)
  }
  for (const rpc of ['submit_course_version_for_review', 'review_course_version', 'publish_course_version', 'publish_assessment_version']) {
    const body = assessmentFreezeMigration.match(new RegExp(`create or replace function public\\.${rpc}\\([\\s\\S]*?\\n\\$\\$;`, 'i'))?.[0]
    assert.ok(body, `${rpc} replacement exists`)
    assert.match(body, /perform private\.lock_assessment_write_scope\(\)/i, `${rpc} serializes before changing workflow state`)
  }
})

test('published-course assessment creation is an end-to-end new-record path', () => {
  assert.match(rlsBehavior, /insert into public\.assessments\(id,course_id,course_version_id,created_by\) values\('80000000-0000-4000-8000-000000000009'[\s\S]*?50000000-0000-4000-8000-000000000001/i)
  assert.match(rlsBehavior, /insert into public\.assessment_versions\(id,assessment_id,version_number,title,status\) values\('90000000-0000-4000-8000-000000000010','80000000-0000-4000-8000-000000000009'/i)
  assert.match(rlsBehavior, /insert into public\.assessment_questions[\s\S]*?'90000000-0000-4000-8000-000000000010'/i)
  assert.match(rlsBehavior, /insert into public\.assessment_options[\s\S]*?'a0000000-0000-4000-8000-000000000009'/i)
  assert.match(rlsBehavior, /set_assessment_answer_key\('a0000000-0000-4000-8000-000000000009'/i)
  for (const status of ['submitted', 'approved', 'rejected', 'retired']) {
    const article = status === 'approved' ? 'an' : 'a'
    assert.match(rlsBehavior, new RegExp(`cannot edit assessment metadata under ${article} ${status} course`, 'i'))
    assert.match(rlsBehavior, new RegExp(`cannot edit questions under ${article} ${status} course`, 'i'))
    assert.match(rlsBehavior, new RegExp(`cannot edit options under ${article} ${status} course`, 'i'))
    assert.match(rlsBehavior, new RegExp(`cannot edit answer keys under ${article} ${status} course`, 'i'))
  }
})

test('definer functions pin an empty search path and assessment publication validates keys', () => {
  for (const [signature, body] of migration.matchAll(/create function ([\w.]+\([^;]*?\)\s*returns[\s\S]*?\$\$;)/g)) {
    assert.match(body, /security definer/i, `${signature} uses SECURITY DEFINER`)
    assert.match(body, /set search_path\s*=\s*''/i, `${signature} pins search_path`)
  }
  assert.match(migration, /Every question needs a valid answer key/)
})

test('publish course version assigns its composite row separately and keeps the version lock', () => {
  const body = migration.match(/create function public\.publish_course_version\(p_version_id uuid\)([\s\S]*?)\n\$\$;/i)?.[1]
  assert.ok(body, 'publish_course_version exists')
  assert.match(body, /select c\.\* into v_course[\s\S]*?for update of v/i)
  assert.match(body, /select v\.status into v_status[\s\S]*?where v\.id=p_version_id/i)
  assert.doesNotMatch(body, /into\s+v_course\s*,/i, 'rowtype variable is never part of a multi-target INTO list')
})
test('class enrollment, teacher ownership, and approval gates are enforced by keys and RPC checks', () => {
  assert.match(migration, /unique \(class_id, student_id\)/)
  assert.match(migration, /private\.is_approved_teacher\(\)/)
  assert.match(migration, /public\.review_class_join_request\(p_enrollment_id uuid,p_approve boolean\)/)
  assert.match(migration, /where c\.id = p_id and c\.teacher_id = \(select auth\.uid\(\).*private\.is_approved_teacher/s)
  assert.match(migration, /insert into public\.user_roles\(user_id, role\) values\(new\.id, 'student'\)/)
})

test('submit assessment attempt keeps its guard, scoring, and returned timestamp', () => {
  const definition = migration.match(/create function public\.submit_assessment_attempt\(p_attempt_id uuid\)([\s\S]*?)\n\$\$;/i)?.[1]
  assert.ok(definition, 'submit_assessment_attempt exists')
  assert.match(definition, /returns table\(result_score numeric,result_max_score numeric,result_submitted_at timestamptz\)/i)
  assert.match(definition, /security definer set search_path\s*=\s*''/i)
  assert.match(definition, /where id=p_attempt_id and student_id=\(select auth\.uid\(\)\) for update/i)
  assert.match(definition, /if not found or v_attempt\.status<>'in_progress'/i)

  const scoreQuery = definition.match(/select coalesce\(sum\(q\.points\)[\s\S]*?where q\.assessment_version_id=v_attempt\.assessment_version_id;/i)?.[0]
  assert.ok(scoreQuery, 'score and max-score query targets the pinned assessment version')
  let depth = 0
  let inString = false
  for (let i = 0; i < scoreQuery.length; i += 1) {
    if (inString) {
      if (scoreQuery[i] === "'" && scoreQuery[i + 1] === "'") i += 1
      else if (scoreQuery[i] === "'") inString = false
      continue
    }
    if (scoreQuery[i] === "'") inString = true
    else if (scoreQuery[i] === '(') depth += 1
    else if (scoreQuery[i] === ')') {
      depth -= 1
      assert.ok(depth >= 0, 'score query does not close a parenthesis before opening it')
    }
  }
  assert.equal(depth, 0, 'score query closes FILTER and COALESCE before its semicolon')
  assert.match(scoreQuery, /into result_score,result_max_score/i)
  assert.match(scoreQuery, /q\.question_type='short_answer'[\s\S]*?unnest\(k\.acceptable_text_answers\)[\s\S]*?lower\(btrim\(accepted\.value\)\)=lower\(btrim\(ans\.response_text\)\)/i)
  assert.match(definition, /update public\.assessment_attempts set status='submitted',score=result_score,max_score=result_max_score[\s\S]*?returning public\.assessment_attempts\.submitted_at into result_submitted_at/i)
  assert.match(definition, /occurred_at,details\)[\s\S]*?result_submitted_at[\s\S]*?return next;/i)
})
test('published attempts pin assessment content and learners cannot write final scores', () => {
  assert.match(migration, /foreign key \(attempt_id, assessment_version_id\) references public\.assessment_attempts\(id, assessment_version_id\)/)
  assert.match(migration, /foreign key \(assessment_version_id, question_id\) references public\.assessment_questions\(assessment_version_id, id\)/)
  assert.match(migration, /create trigger assessment_attempts_state_guard/)
  assert.match(migration, /grant select\(id,display_name,avatar_path,locale,created_at,updated_at\) on public\.profiles/)
  assert.match(migration, /grant select on public\.user_roles[\s\S]*public\.assessment_attempts/)
  assert.doesNotMatch(migration, /grant\s+(?:insert|update|all)[^;]*public\.assessment_attempts/i)
})

test('archiving and membership removal retain historical learner records', () => {
  assert.match(migration, /archived_at timestamptz/)
  assert.match(migration, /references public\.profiles\(id\) on delete restrict/)
  assert.match(migration, /references public\.lessons\(course_version_id, id\) on delete restrict/)
  assert.match(migration, /unique \(student_id, lesson_id\)/)
})

test('RLS mutation assertions use top-level data-modifying CTEs', () => {
  assert.equal((rlsBehavior.match(/with changed as \(update /gi) ?? []).length, 19)
  assert.doesNotMatch(rlsBehavior, /select\s+is\s*\(\s*\(\s*with\s+changed\s+as\s*\(\s*update/i)
  assert.match(rlsBehavior, /with changed as \(update public\.classes[\s\S]*?select is\(\(select count\(\*\)::int from changed\),0,'Teacher cannot update another class'\)/i)
})
test('RLS fixtures use the private class-management helper signature', () => {
  assert.match(migration, /create function private\.can_manage_class\(p_id uuid\)[\s\S]*?returns boolean/i)
  assert.match(migration, /grant execute on function[\s\S]*?private\.can_manage_class\(uuid\)[\s\S]*?to authenticated;/i)
  assert.match(rlsBehavior, /select ok\(not private\.can_manage_class\('[0-9a-f-]+'\),'Teacher cannot manage another teacher class'\)/i)
  assert.doesNotMatch(rlsBehavior, /public\.can_manage_class\s*\(/i)
})
test('assessment read policy qualifies the outer assessment id and preserves access rules', () => {
  const policy = migration.match(/create policy assessments_select_accessible[\s\S]*?\n\);/i)?.[0]
  assert.ok(policy, 'assessments_select_accessible policy exists')
  const expression = policy.match(/using\s*\(([\s\S]*)\);/i)?.[1]
  assert.ok(expression, 'policy has a USING expression')
  assert.match(expression, /^\s*\(archived_at is null and \(private\.can_manage_course\(course_id\) or/i)
  assert.match(expression, /private\.can_view_course_version\(course_id,course_version_id\)/i)
  assert.match(expression, /class_id is null or private\.can_view_class\(class_id\)/i)
  assert.match(expression, /or exists\(select 1 from public\.assessment_versions av join public\.assessment_attempts at on at\.assessment_version_id=av\.id where av\.assessment_id\s*=\s*assessments\.id and at\.student_id=\(select auth\.uid\(\)\)\)/i)
  assert.doesNotMatch(expression, /av\.assessment_id\s*=\s*id\b/i)
})
test('class-scoped assessments must be attached to a class the creator manages', () => {
  assert.match(migration, /private\.can_manage_course\(course_id\) and created_by=\(select auth\.uid\(\)\) and \(class_id is null or private\.can_manage_class\(class_id\)\)/)
  assert.match(migration, /with check \(private\.can_manage_course\(course_id\) and \(class_id is null or private\.can_manage_class\(class_id\)\)\)/)
})

test('pgTAP plans match their assertions and behavior fixtures roll back', () => {
  for (const sql of [schemaContract, seedContract, rlsBehavior]) {
  const plan = Number(sql.match(/select plan\((\d+)\)/i)?.[1])
    const assertions = (sql.match(/^(?:select\b|with\b.*?\bselect)\s+(?:has_table|has_column|has_index|has_function|ok|is|isnt|throws_ok|lives_ok|results_eq|cmp_ok)\(/gim) ?? []).length
    assert.ok(plan > 0, 'pgTAP plan is declared')
    assert.equal(plan, assertions, 'pgTAP plan equals declared assertion calls')
    assert.match(sql, /select \* from finish\(\)/i)
    assert.match(sql, /rollback\s*;\s*$/i)
  }
  assert.match(rlsBehavior, /student-a@test\.invalid/)
  assert.match(rlsBehavior, /teacher-pending@test\.invalid/)
  assert.match(rlsBehavior, /teacher-approved@test\.invalid/)
  assert.match(rlsBehavior, /administrator@test\.invalid/)
})

test('development fixtures cover all courses, lessons and assessments with stable source keys', () => {
  assert.equal((seed.match(/'course-version:[^']+'/g) ?? []).length >= 3, true)
  assert.equal((seed.match(/^\s*\(md5\('lesson:[^']+'/gm) ?? []).length, 12)
  assert.equal((seed.match(/'assessment-version:[^']+'/g) ?? []).length >= 3, true)
  assert.match(seed, /on conflict\(source_key\) do nothing/i)
  assert.match(seed, /insert into private\.assessment_answer_keys/)
})

test('local catalog provider retains demo fixtures and Supabase API exposure excludes private schema', () => {
  assert.match(provider, /DEMO_COURSES/)
  assert.match(provider, /DEMO_EXAMS/)
  assert.match(provider, /DEMO_SCHEDULE_WEEKS/)
  assert.match(setup, /schemas\s*=\s*\["public", "graphql_public"\]/)
  assert.doesNotMatch(setup, /"private"/)
})
