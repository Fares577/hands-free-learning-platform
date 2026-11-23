begin;
select plan(12);

select has_table('public', 'profiles', 'Auth profiles exist');
select has_table('public', 'courses', 'Courses exist');
select has_table('public', 'course_versions', 'Immutable course versions exist');
select has_table('public', 'lessons', 'Lessons exist');
select has_table('public', 'assessment_attempts', 'Assessment attempts exist');
select has_table('public', 'lesson_completions', 'Lesson completions exist');
select has_table('private', 'assessment_answer_keys', 'Answer keys are in private schema');
select ok(not exists (
  select 1 from information_schema.tables where table_schema='public' and table_name='assessment_answer_keys'
), 'Answer keys are not exposed as a public table');
select ok((select relrowsecurity from pg_class where oid='public.profiles'::regclass), 'Profiles have RLS enabled');
select ok((select relrowsecurity from pg_class where oid='public.assessment_attempts'::regclass), 'Attempts have RLS enabled');
select ok((
  select count(*)=25 from unnest(array[
    'profiles','user_roles','teacher_applications','classes','class_join_codes','class_enrollments','class_invitations',
    'courses','course_versions','content_reviews','class_courses','course_modules','lessons','lesson_contents','lesson_attachments',
    'assessments','assessment_versions','assessment_questions','assessment_options','assessment_attempts','assessment_answers',
    'student_progress','lesson_completions','student_activity_logs','audit_logs'
  ]) expected(name)
  join pg_class c on c.oid=pg_catalog.to_regclass('public.'||expected.name) and c.relrowsecurity
), 'Every application table has RLS enabled');
select ok(exists(select 1 from storage.buckets where id='lesson-documents' and public=false), 'Lesson documents bucket is private');

select * from finish();
rollback;
