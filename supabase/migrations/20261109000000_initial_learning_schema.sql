-- Initial Supabase/PostgreSQL schema. New-project migration; no production data is touched.
create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create type public.app_role as enum ('student', 'teacher', 'administrator');
create type public.teacher_application_status as enum ('pending', 'approved', 'rejected', 'withdrawn');
create type public.class_enrollment_status as enum ('pending', 'active', 'rejected', 'removed');
create type public.invitation_status as enum ('pending', 'accepted', 'declined', 'revoked', 'expired');
create type public.course_scope as enum ('public', 'class');
create type public.course_version_status as enum ('draft', 'submitted', 'approved', 'published', 'retired', 'rejected');
create type public.review_status as enum ('pending', 'approved', 'rejected');
create type public.lesson_content_type as enum ('text', 'pdf', 'image', 'video', 'presentation', 'audio');
create type public.lesson_mode as enum ('reading', 'practice', 'video_summary');
create type public.assessment_question_type as enum ('multiple_choice', 'true_false', 'short_answer');
create type public.assessment_version_status as enum ('draft', 'published', 'retired');
create type public.assessment_attempt_status as enum ('in_progress', 'submitted', 'abandoned');
create type public.activity_type as enum ('lesson_completed', 'assessment_submitted');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete restrict,
  display_name text not null check (char_length(display_name) between 1 and 120),
  avatar_path text,
  locale text not null default 'ar-EG' check (char_length(locale) between 2 and 20),
  email_verified_at timestamptz,
  disabled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.user_roles (
  user_id uuid not null references public.profiles(id) on delete restrict,
  role public.app_role not null,
  granted_by uuid references public.profiles(id) on delete set null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, role),
  check (revoked_at is null or revoked_at >= granted_at)
);
create index user_roles_active_idx on public.user_roles(role, user_id) where revoked_at is null;
create unique index user_roles_one_active_role on public.user_roles(user_id) where revoked_at is null;

create table public.teacher_applications (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid not null references public.profiles(id) on delete restrict,
  subject_area text not null check (char_length(subject_area) between 2 and 120),
  qualifications text not null check (char_length(qualifications) between 10 and 8000),
  status public.teacher_application_status not null default 'pending',
  decision_note text check (decision_note is null or char_length(decision_note) <= 2000),
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status in ('approved', 'rejected') and decided_at is not null) or status in ('pending', 'withdrawn'))
);
create unique index teacher_applications_one_pending on public.teacher_applications(applicant_id) where status = 'pending';
create index teacher_applications_queue on public.teacher_applications(created_at) where status = 'pending';

create table public.classes (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete restrict,
  name text not null check (char_length(name) between 1 and 160),
  description text not null default '' check (char_length(description) <= 4000),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index classes_teacher_active on public.classes(teacher_id, created_at desc) where archived_at is null;
create table public.class_join_codes (
  class_id uuid primary key references public.classes(id) on delete restrict,
  code_hash bytea not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.class_enrollments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete restrict,
  student_id uuid not null references public.profiles(id) on delete restrict,
  status public.class_enrollment_status not null default 'pending',
  requested_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (class_id, student_id),
  check ((status in ('active', 'rejected', 'removed') and reviewed_at is not null) or status = 'pending'),
  check ((status = 'removed' and removed_at is not null) or (status <> 'removed' and removed_at is null))
);
create index class_enrollments_student_status on public.class_enrollments(student_id, status, class_id);
create index class_enrollments_class_status on public.class_enrollments(class_id, status, student_id);
create table public.class_invitations (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete restrict,
  invited_student_id uuid not null references public.profiles(id) on delete restrict,
  invited_by uuid not null references public.profiles(id) on delete restrict,
  status public.invitation_status not null default 'pending',
  expires_at timestamptz not null default (now() + interval '14 days'),
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (expires_at > created_at),
  check ((status in ('accepted','declined') and responded_at is not null) or status not in ('accepted','declined'))
);
create unique index class_invitations_one_pending on public.class_invitations(class_id, invited_student_id) where status = 'pending';
create index class_invitations_inbox on public.class_invitations(invited_student_id, status, expires_at);

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  source_key text unique,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  scope public.course_scope not null,
  owner_teacher_id uuid references public.profiles(id) on delete restrict,
  current_published_version_id uuid,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (scope = 'public' or owner_teacher_id is not null)
);
create index courses_owner on public.courses(owner_teacher_id, created_at desc) where owner_teacher_id is not null;
create index courses_scope_archived on public.courses(scope, archived_at);
create table public.course_versions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete restrict,
  source_key text unique,
  version_number integer not null check (version_number > 0),
  title text not null check (char_length(title) between 1 and 240),
  description text not null default '' check (char_length(description) <= 8000),
  icon_key text check (icon_key is null or icon_key ~ '^[a-z0-9_-]{1,40}$'),
  status public.course_version_status not null default 'draft',
  created_by uuid references public.profiles(id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, version_number), unique (course_id, id),
  check ((status in ('published','retired') and published_at is not null) or (status not in ('published','retired') and published_at is null))
);
create index course_versions_status on public.course_versions(course_id, status, version_number desc);
alter table public.courses add constraint courses_current_version_fk foreign key (id, current_published_version_id)
  references public.course_versions(course_id, id) on delete restrict deferrable initially deferred;
create table public.content_reviews (
  id uuid primary key default gen_random_uuid(),
  course_version_id uuid not null references public.course_versions(id) on delete restrict,
  status public.review_status not null default 'pending',
  reviewer_id uuid references public.profiles(id) on delete set null,
  decision_note text check (decision_note is null or char_length(decision_note) <= 2000),
  decided_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check ((status = 'pending' and reviewer_id is null and decided_at is null) or (status <> 'pending' and reviewer_id is not null and decided_at is not null))
);
create unique index content_reviews_one_pending on public.content_reviews(course_version_id) where status = 'pending';
create index content_reviews_queue on public.content_reviews(created_at) where status = 'pending';
create table public.class_courses (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete restrict,
  course_id uuid not null,
  course_version_id uuid not null,
  assigned_by uuid not null references public.profiles(id) on delete restrict,
  assigned_at timestamptz not null default now(), unassigned_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key (course_id, course_version_id) references public.course_versions(course_id, id) on delete restrict,
  check (unassigned_at is null or unassigned_at >= assigned_at)
);
create unique index class_courses_one_current on public.class_courses(class_id, course_id) where unassigned_at is null;
create unique index class_courses_version on public.class_courses(class_id, course_version_id);
create index class_courses_version_lookup on public.class_courses(course_id, course_version_id, class_id);

create table public.course_modules (
  id uuid primary key default gen_random_uuid(), source_key text unique,
  course_id uuid not null, course_version_id uuid not null,
  title text not null check (char_length(title) between 1 and 240),
  description text not null default '' check (char_length(description) <= 4000),
  position integer not null check (position > 0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key (course_id, course_version_id) references public.course_versions(course_id, id) on delete restrict,
  unique (course_version_id, id), unique (course_version_id, position)
);
create index course_modules_order on public.course_modules(course_version_id, position);
create table public.lessons (
  id uuid primary key default gen_random_uuid(), source_key text unique,
  course_id uuid not null, course_version_id uuid not null, module_id uuid not null,
  title text not null check (char_length(title) between 1 and 240),
  description text not null default '' check (char_length(description) <= 4000),
  duration_minutes smallint not null default 1 check (duration_minutes between 1 and 1440),
  lesson_mode public.lesson_mode not null default 'reading',
  content_type public.lesson_content_type not null default 'text',
  position integer not null check (position > 0), archived_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key (course_id, course_version_id) references public.course_versions(course_id, id) on delete restrict,
  foreign key (course_version_id, module_id) references public.course_modules(course_version_id, id) on delete restrict,
  unique (course_version_id, id), unique (module_id, position)
);
create index lessons_order on public.lessons(course_version_id, module_id, position) where archived_at is null;
create table public.lesson_contents (
  id uuid primary key default gen_random_uuid(), lesson_id uuid not null references public.lessons(id) on delete restrict,
  block_position integer not null check (block_position > 0),
  content_type public.lesson_content_type not null default 'text',
  body text not null check (char_length(body) <= 100000),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (lesson_id, block_position)
);
create index lesson_contents_order on public.lesson_contents(lesson_id, block_position);
create table public.lesson_attachments (
  id uuid primary key default gen_random_uuid(), lesson_id uuid not null references public.lessons(id) on delete restrict,
  bucket_id text not null check (bucket_id in ('lesson-documents','lesson-media')),
  object_path text not null unique, content_type public.lesson_content_type not null check (content_type <> 'text'),
  mime_type text not null check (mime_type ~ '^[a-z0-9.+-]+/[a-z0-9.+-]+$'),
  size_bytes bigint not null check (size_bytes between 1 and 524288000),
  checksum_sha256 text check (checksum_sha256 is null or checksum_sha256 ~ '^[a-f0-9]{64}$'),
  display_name text not null check (char_length(display_name) between 1 and 240),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (bucket_id, object_path)
);
create index lesson_attachments_lesson on public.lesson_attachments(lesson_id, created_at);

create table public.assessments (
  id uuid primary key default gen_random_uuid(), source_key text unique,
  course_id uuid not null, course_version_id uuid not null,
  class_id uuid references public.classes(id) on delete restrict,
  created_by uuid references public.profiles(id) on delete set null, archived_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key (course_id, course_version_id) references public.course_versions(course_id, id) on delete restrict
);
create index assessments_course_version on public.assessments(course_version_id) where archived_at is null;
create index assessments_class on public.assessments(class_id) where class_id is not null;
create table public.assessment_versions (
  id uuid primary key default gen_random_uuid(), assessment_id uuid not null references public.assessments(id) on delete restrict,
  source_key text unique, version_number integer not null check (version_number > 0),
  title text not null check (char_length(title) between 1 and 240),
  description text not null default '' check (char_length(description) <= 4000),
  duration_minutes smallint not null default 30 check (duration_minutes between 1 and 1440),
  status public.assessment_version_status not null default 'draft', published_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (assessment_id, version_number), unique (assessment_id, id),
  check ((status in ('published','retired') and published_at is not null) or (status = 'draft' and published_at is null))
);
create index assessment_versions_status on public.assessment_versions(assessment_id, status, version_number desc);
create table public.assessment_questions (
  id uuid primary key default gen_random_uuid(), source_key text unique,
  assessment_version_id uuid not null references public.assessment_versions(id) on delete restrict,
  question_type public.assessment_question_type not null,
  prompt text not null check (char_length(prompt) between 1 and 8000),
  points numeric(7,2) not null default 1 check (points > 0 and points <= 1000), position integer not null check (position > 0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (assessment_version_id, id), unique (assessment_version_id, position)
);
create index assessment_questions_order on public.assessment_questions(assessment_version_id, position);
create table public.assessment_options (
  id uuid primary key default gen_random_uuid(), source_key text unique,
  question_id uuid not null references public.assessment_questions(id) on delete restrict,
  option_text text not null check (char_length(option_text) between 1 and 4000), position integer not null check (position > 0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (question_id, id), unique (question_id, position)
);
create index assessment_options_order on public.assessment_options(question_id, position);
create table private.assessment_answer_keys (
  question_id uuid primary key references public.assessment_questions(id) on delete restrict,
  correct_option_id uuid, acceptable_text_answers text[] not null default '{}',
  explanation text not null default '' check (char_length(explanation) <= 8000),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key (question_id, correct_option_id) references public.assessment_options(question_id, id) on delete restrict,
  check ((correct_option_id is not null and cardinality(acceptable_text_answers) = 0) or (correct_option_id is null and cardinality(acceptable_text_answers) > 0))
);
revoke all on table private.assessment_answer_keys from public, anon, authenticated;

create table public.assessment_attempts (
  id uuid primary key default gen_random_uuid(), assessment_version_id uuid not null references public.assessment_versions(id) on delete restrict,
  student_id uuid not null references public.profiles(id) on delete restrict,
  origin text not null default 'platform' check (origin in ('platform','legacy_import')),
  legacy_import_key text,
  status public.assessment_attempt_status not null default 'in_progress', score numeric(9,2), max_score numeric(9,2),
  started_at timestamptz not null default now(), submitted_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (id, assessment_version_id),
  check ((status = 'in_progress' and score is null and max_score is null and submitted_at is null)
    or (status = 'submitted' and score between 0 and max_score and max_score > 0 and submitted_at is not null)
    or (status = 'abandoned' and score is null and max_score is null and submitted_at is null))
);
create unique index assessment_attempts_legacy_import_once on public.assessment_attempts(student_id,legacy_import_key) where legacy_import_key is not null;
create unique index assessment_attempts_one_open on public.assessment_attempts(student_id, assessment_version_id) where status = 'in_progress';
create index assessment_attempts_student on public.assessment_attempts(student_id, started_at desc);
create index assessment_attempts_version_results on public.assessment_attempts(assessment_version_id, submitted_at desc) where status = 'submitted';
create table public.assessment_answers (
  id uuid primary key default gen_random_uuid(), attempt_id uuid not null, assessment_version_id uuid not null, question_id uuid not null,
  selected_option_id uuid, response_text text check (response_text is null or char_length(response_text) <= 20000),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key (attempt_id, assessment_version_id) references public.assessment_attempts(id, assessment_version_id) on delete restrict,
  foreign key (assessment_version_id, question_id) references public.assessment_questions(assessment_version_id, id) on delete restrict,
  foreign key (question_id, selected_option_id) references public.assessment_options(question_id, id) on delete restrict,
  unique (attempt_id, question_id), check ((selected_option_id is not null and response_text is null) or (selected_option_id is null and response_text is not null))
);
create index assessment_answers_attempt on public.assessment_answers(attempt_id, question_id);

create table public.student_progress (
  id uuid primary key default gen_random_uuid(), student_id uuid not null references public.profiles(id) on delete restrict,
  course_id uuid not null, course_version_id uuid not null, completed_lessons integer not null default 0 check (completed_lessons >= 0),
  last_activity_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key (course_id, course_version_id) references public.course_versions(course_id, id) on delete restrict,
  unique (student_id, course_version_id)
);
create index student_progress_student on public.student_progress(student_id, last_activity_at desc nulls last);
create index student_progress_course on public.student_progress(course_version_id, student_id);
create table public.lesson_completions (
  id uuid primary key default gen_random_uuid(), student_id uuid not null references public.profiles(id) on delete restrict,
  course_id uuid not null, course_version_id uuid not null, lesson_id uuid not null,
  completed_at timestamptz not null default now(), source text not null default 'student' check (source in ('student','teacher','system','legacy_import')),
  created_at timestamptz not null default now(),
  foreign key (course_id, course_version_id) references public.course_versions(course_id, id) on delete restrict,
  foreign key (course_version_id, lesson_id) references public.lessons(course_version_id, id) on delete restrict,
  unique (student_id, lesson_id)
);
create index lesson_completions_student_course on public.lesson_completions(student_id, course_version_id, completed_at desc);
create index lesson_completions_lesson on public.lesson_completions(lesson_id, completed_at desc);
create table public.student_activity_logs (
  id uuid primary key default gen_random_uuid(), student_id uuid not null references public.profiles(id) on delete restrict,
  course_id uuid not null, course_version_id uuid not null, activity_type public.activity_type not null,
  lesson_id uuid references public.lessons(id) on delete restrict,
  assessment_attempt_id uuid references public.assessment_attempts(id) on delete restrict,
  occurred_at timestamptz not null default now(),
  details jsonb not null default '{}'::jsonb check (pg_catalog.octet_length(details::text) <= 8000),
  created_at timestamptz not null default now(),
  foreign key (course_id, course_version_id) references public.course_versions(course_id, id) on delete restrict,
  check ((activity_type = 'lesson_completed' and lesson_id is not null and assessment_attempt_id is null)
    or (activity_type = 'assessment_submitted' and assessment_attempt_id is not null and lesson_id is null))
);
create index student_activity_recent on public.student_activity_logs(student_id, occurred_at desc);
create index student_activity_course on public.student_activity_logs(course_version_id, student_id, occurred_at desc);
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(), actor_id uuid references public.profiles(id) on delete set null,
  action text not null check (action ~ '^[a-z][a-z0-9_.-]{1,100}$'), target_type text not null check (char_length(target_type) between 1 and 80),
  target_id uuid, details jsonb not null default '{}'::jsonb check (pg_catalog.octet_length(details::text) <= 8000),
  request_id uuid, created_at timestamptz not null default now()
);
create index audit_logs_recent on public.audit_logs(created_at desc);
create index audit_logs_actor on public.audit_logs(actor_id, created_at desc);
create index audit_logs_target on public.audit_logs(target_type, target_id, created_at desc);

-- Privileged helpers run with a pinned empty search_path and schema-qualified relations.
create function private.set_updated_at()
returns trigger language plpgsql security definer set search_path = '' as $$
begin new.updated_at := pg_catalog.now(); return new; end;
$$;
revoke all on function private.set_updated_at() from public, anon, authenticated;
create function private.sync_auth_user_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  v_name := coalesce(nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'display_name'), ''), nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'full_name'), ''), nullif(pg_catalog.split_part(new.email, '@', 1), ''), 'طالب');
  if tg_op = 'INSERT' then
    insert into public.profiles(id, display_name, email_verified_at) values(new.id, pg_catalog.left(v_name, 120), new.email_confirmed_at)
      on conflict(id) do update set email_verified_at = excluded.email_verified_at, updated_at = pg_catalog.now();
    -- Ignore all user metadata role values; public registration always starts as student.
    insert into public.user_roles(user_id, role) values(new.id, 'student') on conflict(user_id, role) do nothing;
  else
    update public.profiles set email_verified_at = new.email_confirmed_at, updated_at = pg_catalog.now() where id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function private.sync_auth_user_profile() from public, anon, authenticated;
create trigger on_auth_user_profile_created after insert on auth.users for each row execute function private.sync_auth_user_profile();
create trigger on_auth_user_email_verification_changed after update of email_confirmed_at on auth.users for each row execute function private.sync_auth_user_profile();

create function private.current_user_has_role(p_role public.app_role)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.user_roles r where r.user_id = (select auth.uid()) and r.role = p_role and r.revoked_at is null)
$$;
create function private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.current_user_has_role('administrator'::public.app_role) and coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2'
$$;
create function private.is_verified_user()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.profiles p where p.id = (select auth.uid()) and p.email_verified_at is not null and p.disabled_at is null)
$$;
create function private.is_approved_teacher()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_verified_user() and private.current_user_has_role('teacher'::public.app_role)
    and exists(select 1 from public.teacher_applications a where a.applicant_id = (select auth.uid()) and a.status = 'approved')
$$;
create function private.can_view_class(p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_admin() or exists(select 1 from public.classes c where c.id = p_id and (
    (c.teacher_id = (select auth.uid()) and private.is_approved_teacher())
    or exists(select 1 from public.class_enrollments e where e.class_id = c.id and e.student_id = (select auth.uid()) and e.status in ('pending','active'))
    or exists(select 1 from public.class_invitations i where i.class_id = c.id and i.invited_student_id = (select auth.uid()) and i.status = 'pending')
  ))
$$;
create function private.can_manage_class(p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.classes c where c.id = p_id and c.teacher_id = (select auth.uid()) and c.archived_at is null and private.is_approved_teacher())
$$;
create function private.can_manage_course(p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_admin() or exists(select 1 from public.courses c where c.id = p_id and c.owner_teacher_id = (select auth.uid()) and c.archived_at is null and private.is_approved_teacher())
$$;
create function private.can_view_course(p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_admin() or exists(select 1 from public.courses c where c.id = p_id and c.archived_at is null and (
    c.owner_teacher_id = (select auth.uid())
    or (c.scope = 'public' and private.is_verified_user() and (private.current_user_has_role('student'::public.app_role) or private.is_approved_teacher())
      and exists(select 1 from public.course_versions v join public.content_reviews r on r.course_version_id = v.id where v.id = c.current_published_version_id and v.status = 'published' and r.status = 'approved'))
    or exists(select 1 from public.class_courses cc join public.classes cl on cl.id=cc.class_id and cl.archived_at is null join public.class_enrollments e on e.class_id = cc.class_id where cc.course_id = c.id and cc.unassigned_at is null and e.student_id = (select auth.uid()) and e.status = 'active')
  ))
$$;
create function private.can_view_course_version(p_course_id uuid, p_version_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_admin() or private.can_manage_course(p_course_id) or exists(
    select 1 from public.courses c join public.course_versions v on v.course_id = c.id
    where c.id = p_course_id and v.id = p_version_id and c.archived_at is null and v.status = 'published' and (
      (c.scope = 'public' and c.current_published_version_id = v.id and private.is_verified_user() and (private.current_user_has_role('student'::public.app_role) or private.is_approved_teacher())
        and exists(select 1 from public.content_reviews r where r.course_version_id = v.id and r.status = 'approved'))
      or exists(select 1 from public.class_courses cc join public.classes cl on cl.id=cc.class_id and cl.archived_at is null join public.class_enrollments e on e.class_id = cc.class_id where cc.course_id = c.id and cc.course_version_id = v.id and cc.unassigned_at is null and e.student_id = (select auth.uid()) and e.status = 'active')
    )
  )
$$;
create function private.can_view_student_in_course(p_student_id uuid, p_version_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_admin() or p_student_id = (select auth.uid()) or exists(
    select 1 from public.classes cl join public.class_courses cc on cc.class_id = cl.id and cc.unassigned_at is null
    join public.class_enrollments e on e.class_id = cl.id and e.status = 'active'
    where cl.teacher_id = (select auth.uid()) and private.is_approved_teacher() and cc.course_version_id = p_version_id and e.student_id = p_student_id
  )
$$;
create function private.can_view_student_profile(p_student_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_admin() or p_student_id = (select auth.uid()) or exists(
    select 1 from public.classes cl
    join public.class_enrollments e on e.class_id = cl.id and e.student_id = p_student_id and e.status = 'active'
    where cl.teacher_id = (select auth.uid()) and cl.archived_at is null and private.is_approved_teacher()
  )
$$;
create function private.can_view_assessment_version(p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_admin() or exists(
    select 1 from public.assessment_versions av join public.assessments a on a.id = av.assessment_id
    where av.id = p_id and av.status = 'published' and a.archived_at is null and private.can_view_course_version(a.course_id, a.course_version_id)
      and (a.class_id is null or exists(select 1 from public.class_enrollments e where e.class_id = a.class_id and e.student_id = (select auth.uid()) and e.status = 'active'))
  ) or exists(select 1 from public.assessment_versions av join public.assessments a on a.id = av.assessment_id where av.id = p_id and private.can_manage_course(a.course_id))
    or exists(select 1 from public.assessment_attempts at where at.assessment_version_id=p_id and at.student_id=(select auth.uid()))
$$;
create function private.can_manage_assessment_version(p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.assessment_versions av join public.assessments a on a.id = av.assessment_id join public.course_versions cv on cv.id = a.course_version_id
    where av.id = p_id and av.status = 'draft' and private.can_manage_course(a.course_id))
$$;
create function private.can_view_attempt(p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_admin() or exists(select 1 from public.assessment_attempts at join public.assessment_versions av on av.id = at.assessment_version_id
    join public.assessments a on a.id = av.assessment_id where at.id = p_id and (
      at.student_id=(select auth.uid())
      or (a.class_id is not null and private.can_manage_class(a.class_id))
      or (a.class_id is null and private.can_view_student_in_course(at.student_id, a.course_version_id))
    ))
$$;
create function private.can_manage_lesson(p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.lessons l join public.course_versions v on v.id = l.course_version_id where l.id = p_id and v.status = 'draft' and private.can_manage_course(l.course_id))
$$;
create function private.can_view_lesson_asset(p_bucket text, p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.lesson_attachments la join public.lessons l on l.id = la.lesson_id where la.bucket_id = p_bucket and la.object_path = p_name and private.can_view_course_version(l.course_id, l.course_version_id))
$$;
create function private.can_manage_lesson_asset(p_bucket text, p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_bucket in ('lesson-documents','lesson-media') and exists(select 1 from public.lessons l join public.course_versions v on v.id = l.course_version_id
    where pg_catalog.array_length(storage.foldername(p_name), 1) = 3 and p_name like l.course_id::text || '/' || l.course_version_id::text || '/' || l.id::text || '/%'
      and v.status = 'draft' and private.can_manage_course(l.course_id))
$$;

revoke all on function private.current_user_has_role(public.app_role), private.is_admin(), private.is_verified_user(), private.is_approved_teacher(),
  private.can_view_class(uuid), private.can_manage_class(uuid), private.can_manage_course(uuid), private.can_view_course(uuid),
  private.can_view_course_version(uuid,uuid), private.can_view_student_in_course(uuid,uuid), private.can_view_student_profile(uuid),
  private.can_view_assessment_version(uuid), private.can_manage_assessment_version(uuid), private.can_view_attempt(uuid),
  private.can_manage_lesson(uuid), private.can_view_lesson_asset(text,text), private.can_manage_lesson_asset(text,text)
  from public, anon, authenticated;
grant execute on function private.current_user_has_role(public.app_role), private.is_admin(), private.is_verified_user(), private.is_approved_teacher(),
  private.can_view_class(uuid), private.can_manage_class(uuid), private.can_manage_course(uuid), private.can_view_course(uuid),
  private.can_view_course_version(uuid,uuid), private.can_view_student_in_course(uuid,uuid), private.can_view_student_profile(uuid),
  private.can_view_assessment_version(uuid), private.can_manage_assessment_version(uuid), private.can_view_attempt(uuid),
  private.can_manage_lesson(uuid), private.can_view_lesson_asset(text,text), private.can_manage_lesson_asset(text,text) to authenticated;

create function private.prevent_published_course_edit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status in ('published','retired') and (new.course_id is distinct from old.course_id or new.version_number is distinct from old.version_number or new.title is distinct from old.title or new.description is distinct from old.description or new.icon_key is distinct from old.icon_key or new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at) then
    raise exception 'Published course versions are immutable; create a new version.' using errcode = '55000';
  end if;
  return new;
end;
$$;
revoke all on function private.prevent_published_course_edit() from public, anon, authenticated;
create trigger course_versions_immutable before update on public.course_versions for each row execute function private.prevent_published_course_edit();
create function private.prevent_published_assessment_edit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status in ('published','retired') and (new.assessment_id is distinct from old.assessment_id or new.version_number is distinct from old.version_number or new.title is distinct from old.title or new.description is distinct from old.description or new.duration_minutes is distinct from old.duration_minutes or new.created_at is distinct from old.created_at) then
    raise exception 'Published assessment versions are immutable; create a new version.' using errcode = '55000';
  end if;
  return new;
end;
$$;
revoke all on function private.prevent_published_assessment_edit() from public, anon, authenticated;
create trigger assessment_versions_immutable before update on public.assessment_versions for each row execute function private.prevent_published_assessment_edit();
create function private.prevent_attempt_result_mutation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status <> 'in_progress' or new.id is distinct from old.id or new.student_id is distinct from old.student_id or new.assessment_version_id is distinct from old.assessment_version_id or new.started_at is distinct from old.started_at then
    raise exception 'Submitted or identified attempts are immutable.' using errcode = '55000';
  end if;
  return new;
end;
$$;
revoke all on function private.prevent_attempt_result_mutation() from public, anon, authenticated;
create trigger assessment_attempts_state_guard before update on public.assessment_attempts for each row execute function private.prevent_attempt_result_mutation();

do $$
declare v_table text;
begin
  foreach v_table in array array['profiles','user_roles','teacher_applications','classes','class_enrollments','class_invitations','courses','course_versions','content_reviews','class_courses','course_modules','lessons','lesson_contents','lesson_attachments','assessments','assessment_versions','assessment_questions','assessment_options','assessment_attempts','assessment_answers','student_progress'] loop
    execute pg_catalog.format('create trigger set_updated_at before update on public.%I for each row execute function private.set_updated_at()', v_table);
  end loop;
end;
$$;
create trigger set_updated_at before update on private.assessment_answer_keys for each row execute function private.set_updated_at();

create function private.write_audit_log(p_action text, p_target_type text, p_target_id uuid, p_details jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_logs(actor_id, action, target_type, target_id, details) values((select auth.uid()), p_action, p_target_type, p_target_id, coalesce(p_details, '{}'::jsonb));
end;
$$;
revoke all on function private.write_audit_log(text,text,uuid,jsonb) from public, anon, authenticated;

create function public.submit_course_version_for_review(p_version_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_course_id uuid;
begin
  select c.id into v_course_id from public.course_versions v join public.courses c on c.id=v.course_id
    where v.id=p_version_id and v.status='draft' and c.scope='public' for update of v;
  if v_course_id is null or not private.can_manage_course(v_course_id) then raise exception 'Draft public course owned by an approved teacher required.' using errcode='42501'; end if;
  update public.course_versions set status='submitted' where id=p_version_id;
  insert into public.content_reviews(course_version_id) values(p_version_id);
end;
$$;
create function public.review_course_version(p_version_id uuid,p_approve boolean,p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_review_id uuid;
begin
  if not private.is_admin() then raise exception 'Administrator AAL2 role required.' using errcode='42501'; end if;
  select id into v_review_id from public.content_reviews where course_version_id=p_version_id and status='pending' for update;
  if v_review_id is null then raise exception 'Pending review required.' using errcode='22023'; end if;
  update public.content_reviews set status=case when p_approve then 'approved'::public.review_status else 'rejected'::public.review_status end,
    reviewer_id=(select auth.uid()),decision_note=nullif(pg_catalog.btrim(p_note),''),decided_at=pg_catalog.now() where id=v_review_id;
  update public.course_versions set status=case when p_approve then 'approved'::public.course_version_status else 'rejected'::public.course_version_status end where id=p_version_id;
  perform private.write_audit_log(case when p_approve then 'course_version.approved' else 'course_version.rejected' end,'course_version',p_version_id,
    pg_catalog.jsonb_build_object('review_id',v_review_id,'note',nullif(pg_catalog.btrim(p_note),'')));
end;
$$;
create function public.publish_course_version(p_version_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_course public.courses%rowtype; v_status public.course_version_status;
begin
  -- A composite row target must be the only INTO target. Lock the version while
  -- fetching its course, then read the status separately under the same lock.
  select c.* into v_course from public.course_versions v join public.courses c on c.id=v.course_id
    where v.id=p_version_id for update of v;
  if not found then raise exception 'Publishable version and owner required.' using errcode='42501'; end if;
  select v.status into v_status from public.course_versions v where v.id=p_version_id;
  if v_status not in ('draft','approved') or not private.can_manage_course(v_course.id) then raise exception 'Publishable version and owner required.' using errcode='42501'; end if;
  if v_course.scope='public' and (not private.is_admin() or v_status<>'approved' or not exists(select 1 from public.content_reviews r where r.course_version_id=p_version_id and r.status='approved')) then
    raise exception 'Public course publication requires completed administrator review.' using errcode='42501';
  end if;
  if v_course.scope='class' and v_status<>'draft' then raise exception 'Class course must be published by its owner from draft.' using errcode='42501'; end if;
  update public.course_versions set status='published',published_at=pg_catalog.now() where id=p_version_id;
  update public.courses set current_published_version_id=p_version_id where id=v_course.id;
  perform private.write_audit_log('course_version.published','course_version',p_version_id,pg_catalog.jsonb_build_object('course_id',v_course.id));
end;
$$;
create function public.publish_assessment_version(p_version_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_course_id uuid; v_course_version_status public.course_version_status;
begin
  select a.course_id,cv.status into v_course_id,v_course_version_status from public.assessment_versions av join public.assessments a on a.id=av.assessment_id
    join public.course_versions cv on cv.id=a.course_version_id where av.id=p_version_id and av.status='draft' for update of av;
  if v_course_id is null or not private.can_manage_course(v_course_id) or v_course_version_status not in ('draft','published') then raise exception 'Draft assessment for a course you own required.' using errcode='42501'; end if;
  if not exists(select 1 from public.assessment_questions where assessment_version_id=p_version_id) then raise exception 'Assessment needs questions.' using errcode='23514'; end if;
  if exists(
    select 1 from public.assessment_questions q
    left join private.assessment_answer_keys k on k.question_id=q.id
    where q.assessment_version_id=p_version_id and (
      k.question_id is null
      or (q.question_type='multiple_choice' and (k.correct_option_id is null or (select count(*) from public.assessment_options o where o.question_id=q.id)<2))
      or (q.question_type='true_false' and (k.correct_option_id is null or (select count(*) from public.assessment_options o where o.question_id=q.id)<>2))
      or (q.question_type='short_answer' and (k.correct_option_id is not null or cardinality(k.acceptable_text_answers)=0))
    )
  ) then raise exception 'Every question needs a valid answer key and valid choices.' using errcode='23514'; end if;
  update public.assessment_versions set status='published',published_at=pg_catalog.now() where id=p_version_id;
  perform private.write_audit_log('assessment_version.published','assessment_version',p_version_id,pg_catalog.jsonb_build_object('course_id',v_course_id));
end;
$$;

-- Answer keys are deliberately outside the exposed Data API schema. Teachers can edit
-- keys only while the assessment version is a draft; learners see feedback via a post-submit RPC.
create function public.set_assessment_answer_key(p_question_id uuid,p_correct_option_id uuid default null,p_acceptable_text_answers text[] default '{}',p_explanation text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare v_question public.assessment_questions%rowtype;
begin
  select * into v_question from public.assessment_questions where id=p_question_id;
  if not found or not private.can_manage_assessment_version(v_question.assessment_version_id) then raise exception 'Draft question in an assessment you own required.' using errcode='42501'; end if;
  if v_question.question_type='short_answer' then
    if p_correct_option_id is not null or coalesce(cardinality(p_acceptable_text_answers),0)=0 then raise exception 'Short-answer keys require accepted text values.' using errcode='22023'; end if;
  elsif p_correct_option_id is null or coalesce(cardinality(p_acceptable_text_answers),0)<>0 or not exists(select 1 from public.assessment_options o where o.id=p_correct_option_id and o.question_id=p_question_id) then
    raise exception 'Choice keys require an option belonging to the question.' using errcode='22023';
  end if;
  insert into private.assessment_answer_keys(question_id,correct_option_id,acceptable_text_answers,explanation)
    values(p_question_id,p_correct_option_id,coalesce(p_acceptable_text_answers,'{}'),coalesce(p_explanation,''))
    on conflict(question_id) do update set correct_option_id=excluded.correct_option_id,acceptable_text_answers=excluded.acceptable_text_answers,explanation=excluded.explanation,updated_at=pg_catalog.now();
end;
$$;

create function public.get_assessment_review(p_attempt_id uuid)
returns table(question_id uuid,prompt text,question_type public.assessment_question_type,response_text text,selected_option text,correct boolean,correct_option text,accepted_text_answers text[],explanation text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.assessment_attempts at where at.id=p_attempt_id and at.student_id=(select auth.uid()) and at.status='submitted')
    and not private.is_admin() then raise exception 'Only the owner of a submitted attempt can view its review.' using errcode='42501'; end if;
  return query
    select q.id,q.prompt,q.question_type,ans.response_text,chosen.option_text,
      case when q.question_type='short_answer' then exists(select 1 from unnest(k.acceptable_text_answers) accepted(value) where lower(btrim(accepted.value))=lower(btrim(ans.response_text)))
        else ans.selected_option_id=k.correct_option_id end,
      right_option.option_text,k.acceptable_text_answers,k.explanation
    from public.assessment_attempts at
    join public.assessment_questions q on q.assessment_version_id=at.assessment_version_id
    left join public.assessment_answers ans on ans.attempt_id=at.id and ans.question_id=q.id
    left join public.assessment_options chosen on chosen.id=ans.selected_option_id
    left join private.assessment_answer_keys k on k.question_id=q.id
    left join public.assessment_options right_option on right_option.id=k.correct_option_id
    where at.id=p_attempt_id order by q.position;
end;
$$;

create function public.start_assessment_attempt(p_version_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not private.is_verified_user() or not private.current_user_has_role('student'::public.app_role) then raise exception 'Verified student account required.' using errcode='42501'; end if;
  if not private.can_view_assessment_version(p_version_id) then raise exception 'Published assessment is not available to this student.' using errcode='42501'; end if;
  select id into v_id from public.assessment_attempts where student_id=(select auth.uid()) and assessment_version_id=p_version_id and status='in_progress';
  if v_id is not null then return v_id; end if;
  insert into public.assessment_attempts(assessment_version_id,student_id) values(p_version_id,(select auth.uid())) returning id into v_id;
  return v_id;
exception when unique_violation then
  select id into v_id from public.assessment_attempts where student_id=(select auth.uid()) and assessment_version_id=p_version_id and status='in_progress';
  return v_id;
end;
$$;
create function public.save_assessment_answer(p_attempt_id uuid,p_question_id uuid,p_option_id uuid default null,p_text text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_attempt public.assessment_attempts%rowtype; v_question public.assessment_questions%rowtype;
begin
  select * into v_attempt from public.assessment_attempts where id=p_attempt_id and student_id=(select auth.uid()) for update;
  if not found or v_attempt.status<>'in_progress' then raise exception 'Open attempt owned by the current student required.' using errcode='42501'; end if;
  select * into v_question from public.assessment_questions where id=p_question_id and assessment_version_id=v_attempt.assessment_version_id;
  if not found then raise exception 'Question is not in the pinned assessment version.' using errcode='22023'; end if;
  if v_question.question_type='short_answer' then
    if p_option_id is not null or p_text is null or pg_catalog.length(pg_catalog.btrim(p_text))=0 then raise exception 'Short answer text required.' using errcode='22023'; end if;
  else
    if p_option_id is null or p_text is not null or not exists(select 1 from public.assessment_options o where o.id=p_option_id and o.question_id=p_question_id) then raise exception 'An option belonging to the current question is required.' using errcode='22023'; end if;
  end if;
  insert into public.assessment_answers(attempt_id,assessment_version_id,question_id,selected_option_id,response_text)
    values(p_attempt_id,v_attempt.assessment_version_id,p_question_id,p_option_id,p_text)
    on conflict(attempt_id,question_id) do update set selected_option_id=excluded.selected_option_id,response_text=excluded.response_text,updated_at=pg_catalog.now();
end;
$$;
create function public.submit_assessment_attempt(p_attempt_id uuid)
returns table(result_score numeric,result_max_score numeric,result_submitted_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare v_attempt public.assessment_attempts%rowtype; v_course_id uuid; v_course_version_id uuid;
begin
  select * into v_attempt from public.assessment_attempts where id=p_attempt_id and student_id=(select auth.uid()) for update;
  if not found or v_attempt.status<>'in_progress' then raise exception 'Open attempt owned by the current student required.' using errcode='42501'; end if;
  select coalesce(sum(q.points) filter (where
      (q.question_type<>'short_answer' and ans.selected_option_id=k.correct_option_id)
      or (q.question_type='short_answer' and exists(select 1 from unnest(k.acceptable_text_answers) accepted(value)
        where lower(btrim(accepted.value))=lower(btrim(ans.response_text)))
    )),0),coalesce(sum(q.points),0)
    into result_score,result_max_score
    from public.assessment_questions q
    left join public.assessment_answers ans on ans.question_id=q.id and ans.attempt_id=v_attempt.id
    left join private.assessment_answer_keys k on k.question_id=q.id
    where q.assessment_version_id=v_attempt.assessment_version_id;
  if result_max_score<=0 then raise exception 'Assessment has no scorable questions.' using errcode='23514'; end if;
  update public.assessment_attempts set status='submitted',score=result_score,max_score=result_max_score,submitted_at=pg_catalog.now()
    where id=v_attempt.id returning public.assessment_attempts.submitted_at into result_submitted_at;
  select a.course_id,a.course_version_id into v_course_id,v_course_version_id from public.assessments a
    join public.assessment_versions av on av.assessment_id=a.id where av.id=v_attempt.assessment_version_id;
  insert into public.student_activity_logs(student_id,course_id,course_version_id,activity_type,assessment_attempt_id,occurred_at,details)
    values(v_attempt.student_id,v_course_id,v_course_version_id,'assessment_submitted',v_attempt.id,result_submitted_at,
      pg_catalog.jsonb_build_object('score',result_score,'max_score',result_max_score));
  insert into public.student_progress(student_id,course_id,course_version_id,last_activity_at)
    values(v_attempt.student_id,v_course_id,v_course_version_id,result_submitted_at)
    on conflict(student_id,course_version_id) do update set last_activity_at=excluded.last_activity_at,updated_at=pg_catalog.now();
  return next;
end;
$$;
create function public.complete_lesson(p_lesson_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_lesson public.lessons%rowtype; v_added integer;
begin
  if not private.is_verified_user() or not private.current_user_has_role('student'::public.app_role) then raise exception 'Verified student account required.' using errcode='42501'; end if;
  select * into v_lesson from public.lessons where id=p_lesson_id and archived_at is null;
  if not found or not private.can_view_course_version(v_lesson.course_id,v_lesson.course_version_id) then raise exception 'Lesson is not available to this student.' using errcode='42501'; end if;
  insert into public.lesson_completions(student_id,course_id,course_version_id,lesson_id)
    values((select auth.uid()),v_lesson.course_id,v_lesson.course_version_id,v_lesson.id) on conflict(student_id,lesson_id) do nothing;
  get diagnostics v_added=row_count;
  if v_added>0 then
    insert into public.student_activity_logs(student_id,course_id,course_version_id,activity_type,lesson_id)
      values((select auth.uid()),v_lesson.course_id,v_lesson.course_version_id,'lesson_completed',v_lesson.id);
  end if;
  insert into public.student_progress(student_id,course_id,course_version_id,completed_lessons,last_activity_at)
    select (select auth.uid()),v_lesson.course_id,v_lesson.course_version_id,
      (select count(*)::integer from public.lesson_completions lc where lc.student_id=(select auth.uid()) and lc.course_version_id=v_lesson.course_version_id),
      case when v_added>0 then pg_catalog.now() else null end
    on conflict(student_id,course_version_id) do update set
      completed_lessons=(select count(*)::integer from public.lesson_completions lc where lc.student_id=(select auth.uid()) and lc.course_version_id=v_lesson.course_version_id),
      last_activity_at=case when v_added>0 then pg_catalog.now() else public.student_progress.last_activity_at end,updated_at=pg_catalog.now();
  return v_added>0;
end;
$$;

-- RLS is on for every public application table; no anon access is granted.
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.teacher_applications enable row level security;
alter table public.classes enable row level security;
alter table public.class_join_codes enable row level security;
alter table public.class_enrollments enable row level security;
alter table public.class_invitations enable row level security;
alter table public.courses enable row level security;
alter table public.course_versions enable row level security;
alter table public.content_reviews enable row level security;
alter table public.class_courses enable row level security;
alter table public.course_modules enable row level security;
alter table public.lessons enable row level security;
alter table public.lesson_contents enable row level security;
alter table public.lesson_attachments enable row level security;
alter table public.assessments enable row level security;
alter table public.assessment_versions enable row level security;
alter table public.assessment_questions enable row level security;
alter table public.assessment_options enable row level security;
alter table public.assessment_attempts enable row level security;
alter table public.assessment_answers enable row level security;
alter table public.student_progress enable row level security;
alter table public.lesson_completions enable row level security;
alter table public.student_activity_logs enable row level security;
alter table public.audit_logs enable row level security;

create policy profiles_select_authorized on public.profiles for select to authenticated using (private.can_view_student_profile(id));
create policy profiles_update_self on public.profiles for update to authenticated using (id=(select auth.uid())) with check (id=(select auth.uid()));
create policy user_roles_select_self_admin on public.user_roles for select to authenticated using (user_id=(select auth.uid()) or private.is_admin());
create policy teacher_applications_select_owner_admin on public.teacher_applications for select to authenticated using (applicant_id=(select auth.uid()) or private.is_admin());
create policy teacher_applications_insert_verified_student on public.teacher_applications for insert to authenticated with check (
  applicant_id=(select auth.uid()) and status='pending' and decided_by is null and decided_at is null
  and private.is_verified_user() and private.current_user_has_role('student'::public.app_role)
);

create policy classes_select_members on public.classes for select to authenticated using (private.can_view_class(id));
create policy classes_insert_approved_teacher on public.classes for insert to authenticated with check (
  teacher_id=(select auth.uid()) and archived_at is null and private.is_verified_user() and private.is_approved_teacher()
);
create policy classes_update_owner_fields on public.classes for update to authenticated using (private.can_manage_class(id))
  with check (private.can_manage_class(id) and teacher_id=(select auth.uid()));
create policy enrollments_select_participants on public.class_enrollments for select to authenticated using (
  student_id=(select auth.uid()) or private.can_manage_class(class_id) or private.is_admin()
);
create policy invitations_select_participants on public.class_invitations for select to authenticated using (
  invited_student_id=(select auth.uid()) or private.can_manage_class(class_id) or private.is_admin()
);
create policy class_courses_select_members on public.class_courses for select to authenticated using (private.can_view_class(class_id));

create policy courses_select_published_or_owned on public.courses for select to authenticated using (private.can_view_course(id));
create policy courses_insert_teacher_owned on public.courses for insert to authenticated with check (
  owner_teacher_id=(select auth.uid()) and private.is_verified_user() and private.is_approved_teacher()
);
create policy courses_update_teacher_owned on public.courses for update to authenticated using (private.can_manage_course(id))
  with check (private.can_manage_course(id) and owner_teacher_id=(select auth.uid()));
create policy course_versions_select_allowed on public.course_versions for select to authenticated using (
  private.can_view_course_version(course_id,id) or private.can_manage_course(course_id)
);
create policy course_versions_insert_draft on public.course_versions for insert to authenticated with check (
  status='draft' and created_by=(select auth.uid()) and private.can_manage_course(course_id)
);
create policy course_versions_update_draft on public.course_versions for update to authenticated using (
  status='draft' and private.can_manage_course(course_id)
) with check (status='draft' and private.can_manage_course(course_id));
create policy content_reviews_select_owner_admin on public.content_reviews for select to authenticated using (
  private.is_admin() or exists(select 1 from public.course_versions v where v.id=course_version_id and private.can_manage_course(v.course_id))
);

create policy course_modules_select_accessible on public.course_modules for select to authenticated using (private.can_view_course_version(course_id,course_version_id));
create policy course_modules_manage_draft on public.course_modules for all to authenticated using (
  exists(select 1 from public.course_versions v where v.id=course_version_id and v.status='draft' and private.can_manage_course(course_id))
) with check (
  exists(select 1 from public.course_versions v where v.id=course_version_id and v.status='draft' and private.can_manage_course(course_id))
);
create policy lessons_select_accessible on public.lessons for select to authenticated using (
  archived_at is null and private.can_view_course_version(course_id,course_version_id)
);
create policy lessons_manage_draft on public.lessons for all to authenticated using (
  exists(select 1 from public.course_versions v where v.id=course_version_id and v.status='draft' and private.can_manage_course(course_id))
) with check (
  exists(select 1 from public.course_versions v where v.id=course_version_id and v.status='draft' and private.can_manage_course(course_id))
);
create policy lesson_contents_select_accessible on public.lesson_contents for select to authenticated using (
  exists(select 1 from public.lessons l where l.id=lesson_id and private.can_view_course_version(l.course_id,l.course_version_id))
);
create policy lesson_contents_manage_draft on public.lesson_contents for all to authenticated using (private.can_manage_lesson(lesson_id))
  with check (private.can_manage_lesson(lesson_id));
create policy lesson_attachments_select_accessible on public.lesson_attachments for select to authenticated using (
  exists(select 1 from public.lessons l where l.id=lesson_id and private.can_view_course_version(l.course_id,l.course_version_id))
);
create policy lesson_attachments_insert_draft on public.lesson_attachments for insert to authenticated with check (
  private.can_manage_lesson(lesson_id) and created_by=(select auth.uid())
);

create policy assessments_select_accessible on public.assessments for select to authenticated using (
  (archived_at is null and (private.can_manage_course(course_id) or
    (private.can_view_course_version(course_id,course_version_id) and (class_id is null or private.can_view_class(class_id)))))
  or exists(select 1 from public.assessment_versions av join public.assessment_attempts at on at.assessment_version_id=av.id where av.assessment_id=assessments.id and at.student_id=(select auth.uid()))
);
create policy assessments_insert_owner on public.assessments for insert to authenticated with check (
  private.can_manage_course(course_id) and created_by=(select auth.uid()) and (class_id is null or private.can_manage_class(class_id))
);
create policy assessments_update_owner on public.assessments for update to authenticated using (private.can_manage_course(course_id))
  with check (private.can_manage_course(course_id) and (class_id is null or private.can_manage_class(class_id)));
create policy assessment_versions_select_accessible on public.assessment_versions for select to authenticated using (
  private.can_view_assessment_version(id)
);
create policy assessment_versions_insert_draft on public.assessment_versions for insert to authenticated with check (
  status='draft' and exists(select 1 from public.assessments a where a.id=assessment_id and private.can_manage_course(a.course_id))
);
create policy assessment_versions_update_draft on public.assessment_versions for update to authenticated using (
  status='draft' and private.can_manage_assessment_version(id)
) with check (status='draft' and private.can_manage_assessment_version(id));
create policy assessment_questions_select_accessible on public.assessment_questions for select to authenticated using (private.can_view_assessment_version(assessment_version_id));
create policy assessment_questions_manage_draft on public.assessment_questions for all to authenticated using (
  private.can_manage_assessment_version(assessment_version_id)
) with check (private.can_manage_assessment_version(assessment_version_id));
create policy assessment_options_select_accessible on public.assessment_options for select to authenticated using (
  exists(select 1 from public.assessment_questions q where q.id=question_id and private.can_view_assessment_version(q.assessment_version_id))
);
create policy assessment_options_manage_draft on public.assessment_options for all to authenticated using (
  exists(select 1 from public.assessment_questions q where q.id=question_id and private.can_manage_assessment_version(q.assessment_version_id))
) with check (
  exists(select 1 from public.assessment_questions q where q.id=question_id and private.can_manage_assessment_version(q.assessment_version_id))
);

create policy attempts_select_owner_teacher_admin on public.assessment_attempts for select to authenticated using (private.can_view_attempt(id));
create policy answers_select_owner_teacher_admin on public.assessment_answers for select to authenticated using (private.can_view_attempt(attempt_id));
create policy progress_select_owner_teacher_admin on public.student_progress for select to authenticated using (private.can_view_student_in_course(student_id,course_version_id));
create policy completions_select_owner_teacher_admin on public.lesson_completions for select to authenticated using (private.can_view_student_in_course(student_id,course_version_id));
create policy activity_select_owner_teacher_admin on public.student_activity_logs for select to authenticated using (private.can_view_student_in_course(student_id,course_version_id));
create policy audit_logs_select_admin on public.audit_logs for select to authenticated using (private.is_admin());

-- Explicit grants: RLS controls rows; column-level grants prevent role/status/result tampering.
revoke all on table public.profiles,public.user_roles,public.teacher_applications,public.classes,public.class_join_codes,
  public.class_enrollments,public.class_invitations,public.courses,public.course_versions,public.content_reviews,
  public.class_courses,public.course_modules,public.lessons,public.lesson_contents,public.lesson_attachments,
  public.assessments,public.assessment_versions,public.assessment_questions,public.assessment_options,
  public.assessment_attempts,public.assessment_answers,public.student_progress,public.lesson_completions,
  public.student_activity_logs,public.audit_logs from anon,authenticated;
grant select on public.user_roles,public.teacher_applications,public.classes,public.class_enrollments,
  public.class_invitations,public.courses,public.course_versions,public.content_reviews,public.class_courses,
  public.course_modules,public.lessons,public.lesson_contents,public.lesson_attachments,public.assessments,
  public.assessment_versions,public.assessment_questions,public.assessment_options,public.assessment_attempts,
  public.assessment_answers,public.student_progress,public.lesson_completions,public.student_activity_logs,public.audit_logs to authenticated;
grant select(id,display_name,avatar_path,locale,created_at,updated_at) on public.profiles to authenticated;
grant update(display_name,avatar_path,locale) on public.profiles to authenticated;
grant insert(applicant_id,subject_area,qualifications) on public.teacher_applications to authenticated;
grant insert(teacher_id,name,description) on public.classes to authenticated;
grant update(name,description) on public.classes to authenticated;
grant insert(slug,scope,owner_teacher_id) on public.courses to authenticated;
grant update(slug) on public.courses to authenticated;
grant insert(course_id,version_number,title,description,icon_key,created_by) on public.course_versions to authenticated;
grant update(title,description) on public.course_versions to authenticated;
grant insert,update on public.course_modules,public.lessons,public.lesson_contents to authenticated;
grant insert on public.lesson_attachments to authenticated;
grant insert,update on public.assessments,public.assessment_versions,public.assessment_questions,public.assessment_options to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
  ('lesson-documents','lesson-documents',false,104857600,array['application/pdf','image/jpeg','image/png','image/webp','application/vnd.openxmlformats-officedocument.presentationml.presentation','application/vnd.ms-powerpoint']),
  ('lesson-media','lesson-media',false,524288000,array['video/mp4','video/webm','audio/mpeg','audio/mp4','audio/ogg','audio/wav'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create policy lesson_storage_select_authorized on storage.objects for select to authenticated using (
  bucket_id in ('lesson-documents','lesson-media') and (
    private.can_manage_lesson_asset(bucket_id,name) or private.can_view_lesson_asset(bucket_id,name)
  )
);
create policy lesson_storage_insert_draft_owner on storage.objects for insert to authenticated with check (
  bucket_id in ('lesson-documents','lesson-media') and private.can_manage_lesson_asset(bucket_id,name)
);
create policy lesson_storage_update_draft_owner on storage.objects for update to authenticated using (
  bucket_id in ('lesson-documents','lesson-media') and private.can_manage_lesson_asset(bucket_id,name)
) with check (bucket_id in ('lesson-documents','lesson-media') and private.can_manage_lesson_asset(bucket_id,name));
create policy lesson_storage_delete_draft_owner_or_admin on storage.objects for delete to authenticated using (
  bucket_id in ('lesson-documents','lesson-media') and (private.can_manage_lesson_asset(bucket_id,name) or private.is_admin())
);



-- Checked RPCs implement workflows that must atomically modify protected rows.
create function public.request_teacher_application(p_subject text, p_qualifications text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not private.is_verified_user() or not private.current_user_has_role('student'::public.app_role) then raise exception 'Verified student account required.' using errcode = '42501'; end if;
  insert into public.teacher_applications(applicant_id,subject_area,qualifications) values((select auth.uid()),pg_catalog.btrim(p_subject),pg_catalog.btrim(p_qualifications)) returning id into v_id;
  return v_id;
end;
$$;
create function public.review_teacher_application(p_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_app public.teacher_applications%rowtype;
begin
  if not private.is_admin() then raise exception 'Administrator AAL2 role required.' using errcode = '42501'; end if;
  select * into v_app from public.teacher_applications where id=p_id for update;
  if not found or v_app.status <> 'pending' then raise exception 'Pending application required.' using errcode = '22023'; end if;
  update public.teacher_applications set status=case when p_approve then 'approved'::public.teacher_application_status else 'rejected'::public.teacher_application_status end,
    decision_note=nullif(pg_catalog.btrim(p_note),''),decided_by=(select auth.uid()),decided_at=pg_catalog.now() where id=p_id;
  if p_approve then
    update public.user_roles set revoked_at=pg_catalog.now() where user_id=v_app.applicant_id and revoked_at is null;
    insert into public.user_roles(user_id,role,granted_by) values(v_app.applicant_id,'teacher',(select auth.uid()))
      on conflict(user_id,role) do update set granted_by=excluded.granted_by,granted_at=pg_catalog.now(),revoked_at=null;
  end if;
  perform private.write_audit_log(case when p_approve then 'teacher_application.approved' else 'teacher_application.rejected' end,
    'teacher_application',p_id,pg_catalog.jsonb_build_object('applicant_id',v_app.applicant_id,'note',nullif(pg_catalog.btrim(p_note),'')));
end;
$$;
create function public.change_user_role(p_user_id uuid,p_role public.app_role,p_grant boolean,p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_count bigint;
begin
  if not private.is_admin() then raise exception 'Administrator AAL2 role required.' using errcode = '42501'; end if;
  if p_user_id=(select auth.uid()) and p_role='administrator' and not p_grant then raise exception 'Use another administrator to revoke your role.' using errcode='42501'; end if;
  if p_grant and p_role='teacher' and not exists(select 1 from public.teacher_applications where applicant_id=p_user_id and status='approved') then raise exception 'Teacher application must be approved first.' using errcode='42501'; end if;
  if not p_grant and p_role='administrator' then
    select pg_catalog.count(*) into v_count from public.user_roles where role='administrator' and revoked_at is null;
    if v_count<=1 and exists(select 1 from public.user_roles where user_id=p_user_id and role='administrator' and revoked_at is null) then raise exception 'Cannot revoke the final administrator.' using errcode='23514'; end if;
  end if;
  if p_grant then
    update public.user_roles set revoked_at=pg_catalog.now() where user_id=p_user_id and revoked_at is null and role<>p_role;
    insert into public.user_roles(user_id,role,granted_by) values(p_user_id,p_role,(select auth.uid()))
      on conflict(user_id,role) do update set granted_by=excluded.granted_by,granted_at=pg_catalog.now(),revoked_at=null;
  else
    update public.user_roles set revoked_at=pg_catalog.now() where user_id=p_user_id and role=p_role and revoked_at is null;
  end if;
  perform private.write_audit_log('user_role.changed','user_role',p_user_id,pg_catalog.jsonb_build_object('role',p_role,'granted',p_grant,'note',p_note));
end;
$$;

create function public.create_class(p_name text,p_description text,p_join_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not private.is_verified_user() or not private.is_approved_teacher() then raise exception 'Verified approved teacher required.' using errcode='42501'; end if;
  if p_join_code is null or p_join_code !~ '^[A-Za-z0-9-]{8,48}$' then raise exception 'Join code must be 8-48 letters, digits, or hyphens.' using errcode='22023'; end if;
  insert into public.classes(teacher_id,name,description) values((select auth.uid()),pg_catalog.btrim(p_name),coalesce(p_description,'')) returning id into v_id;
  insert into public.class_join_codes(class_id,code_hash) values(v_id,extensions.digest(pg_catalog.convert_to(pg_catalog.lower(pg_catalog.btrim(p_join_code)),'UTF8'),'sha256'));
  perform private.write_audit_log('class.created','class',v_id,'{}'::jsonb);
  return v_id;
end;
$$;
create function public.set_class_join_code(p_class_id uuid,p_join_code text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_manage_class(p_class_id) then raise exception 'Class owner required.' using errcode='42501'; end if;
  if p_join_code is null or p_join_code !~ '^[A-Za-z0-9-]{8,48}$' then raise exception 'Join code must be 8-48 letters, digits, or hyphens.' using errcode='22023'; end if;
  insert into public.class_join_codes(class_id,code_hash) values(p_class_id,extensions.digest(pg_catalog.convert_to(pg_catalog.lower(pg_catalog.btrim(p_join_code)),'UTF8'),'sha256'))
    on conflict(class_id) do update set code_hash=excluded.code_hash,updated_at=pg_catalog.now();
end;
$$;
create function public.request_class_join(p_join_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_class uuid; v_enrollment uuid;
begin
  if not private.is_verified_user() or not private.current_user_has_role('student'::public.app_role) then raise exception 'Verified student account required.' using errcode='42501'; end if;
  select jc.class_id into v_class from public.class_join_codes jc join public.classes c on c.id=jc.class_id
    where c.archived_at is null and jc.code_hash=extensions.digest(pg_catalog.convert_to(pg_catalog.lower(pg_catalog.btrim(p_join_code)),'UTF8'),'sha256');
  if v_class is null then raise exception 'Invalid or inactive join code.' using errcode='22023'; end if;
  insert into public.class_enrollments(class_id,student_id,status) values(v_class,(select auth.uid()),'pending')
    on conflict(class_id,student_id) do update set status='pending',requested_at=pg_catalog.now(),reviewed_by=null,reviewed_at=null,removed_at=null,updated_at=pg_catalog.now()
    where public.class_enrollments.status in ('rejected','removed') returning id into v_enrollment;
  if v_enrollment is null then select id into v_enrollment from public.class_enrollments where class_id=v_class and student_id=(select auth.uid()); end if;
  return v_enrollment;
end;
$$;
create function public.review_class_join_request(p_enrollment_id uuid,p_approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_e public.class_enrollments%rowtype;
begin
  select * into v_e from public.class_enrollments where id=p_enrollment_id for update;
  if not found or v_e.status<>'pending' or not private.can_manage_class(v_e.class_id) then raise exception 'Pending request for your class required.' using errcode='42501'; end if;
  update public.class_enrollments set status=case when p_approve then 'active'::public.class_enrollment_status else 'rejected'::public.class_enrollment_status end,
    reviewed_by=(select auth.uid()),reviewed_at=pg_catalog.now() where id=p_enrollment_id;
  perform private.write_audit_log(case when p_approve then 'class_enrollment.approved' else 'class_enrollment.rejected' end,'class_enrollment',p_enrollment_id,
    pg_catalog.jsonb_build_object('class_id',v_e.class_id,'student_id',v_e.student_id));
end;
$$;
create function public.remove_class_student(p_enrollment_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_e public.class_enrollments%rowtype;
begin
  select * into v_e from public.class_enrollments where id=p_enrollment_id for update;
  if not found or v_e.status<>'active' or not private.can_manage_class(v_e.class_id) then raise exception 'Active enrollment for your class required.' using errcode='42501'; end if;
  update public.class_enrollments set status='removed',removed_at=pg_catalog.now(),reviewed_by=(select auth.uid()),reviewed_at=pg_catalog.now() where id=p_enrollment_id;
  perform private.write_audit_log('class_enrollment.removed','class_enrollment',p_enrollment_id,pg_catalog.jsonb_build_object('class_id',v_e.class_id,'student_id',v_e.student_id));
end;
$$;
create function public.archive_class(p_class_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_manage_class(p_class_id) and not private.is_admin() then raise exception 'Class owner or administrator required.' using errcode='42501'; end if;
  update public.classes set archived_at=coalesce(archived_at,pg_catalog.now()) where id=p_class_id;
  perform private.write_audit_log('class.archived','class',p_class_id,'{}'::jsonb);
end;
$$;
create function public.assign_course_to_class(p_class_id uuid,p_course_id uuid,p_version_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not private.can_manage_class(p_class_id) then raise exception 'Class owner required.' using errcode='42501'; end if;
  if not private.can_view_course_version(p_course_id,p_version_id) then raise exception 'Published approved course version required.' using errcode='42501'; end if;
  if not exists(select 1 from public.courses c where c.id=p_course_id and (c.owner_teacher_id=(select auth.uid()) or c.scope='public')) then raise exception 'Only your course or a public catalog course can be assigned.' using errcode='42501'; end if;
  insert into public.class_courses(class_id,course_id,course_version_id,assigned_by) values(p_class_id,p_course_id,p_version_id,(select auth.uid())) returning id into v_id;
  perform private.write_audit_log('class_course.assigned','class_course',v_id,pg_catalog.jsonb_build_object('class_id',p_class_id,'course_id',p_course_id,'version_id',p_version_id));
  return v_id;
end;
$$;
create function public.unassign_course_from_class(p_assignment_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_class uuid;
begin
  select class_id into v_class from public.class_courses where id=p_assignment_id and unassigned_at is null;
  if v_class is null or not private.can_manage_class(v_class) then raise exception 'Current assignment for your class required.' using errcode='42501'; end if;
  update public.class_courses set unassigned_at=pg_catalog.now() where id=p_assignment_id;
  perform private.write_audit_log('class_course.unassigned','class_course',p_assignment_id,'{}'::jsonb);
end;
$$;
create function public.invite_student_to_class(p_class_id uuid,p_student_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not private.can_manage_class(p_class_id) then raise exception 'Class owner required.' using errcode='42501'; end if;
  if not exists(select 1 from public.user_roles r join public.profiles p on p.id=r.user_id where r.user_id=p_student_id and r.role='student' and r.revoked_at is null and p.email_verified_at is not null and p.disabled_at is null) then raise exception 'Verified student account required.' using errcode='22023'; end if;
  insert into public.class_invitations(class_id,invited_student_id,invited_by) values(p_class_id,p_student_id,(select auth.uid())) returning id into v_id;
  return v_id;
end;
$$;
create function public.respond_to_class_invitation(p_invitation_id uuid,p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_i public.class_invitations%rowtype;
begin
  if not private.is_verified_user() or not private.current_user_has_role('student'::public.app_role) then raise exception 'Verified student account required.' using errcode='42501'; end if;
  select * into v_i from public.class_invitations where id=p_invitation_id and invited_student_id=(select auth.uid()) for update;
  if not found or v_i.status<>'pending' or v_i.expires_at<=pg_catalog.now() then raise exception 'Invitation missing or expired.' using errcode='22023'; end if;
  update public.class_invitations set status=case when p_accept then 'accepted'::public.invitation_status else 'declined'::public.invitation_status end,responded_at=pg_catalog.now() where id=p_invitation_id;
  if p_accept then
    insert into public.class_enrollments(class_id,student_id,status,reviewed_by,reviewed_at) values(v_i.class_id,v_i.invited_student_id,'active',v_i.invited_by,pg_catalog.now())
    on conflict(class_id,student_id) do update set status='active',reviewed_by=excluded.reviewed_by,reviewed_at=excluded.reviewed_at,removed_at=null,updated_at=pg_catalog.now();
  end if;
end;
$$;

-- Protect snapshots even from accidental privileged-client writes. A later correction must copy
-- content into a new draft version; historical learner rows point at immutable version IDs.
create function private.guard_course_content_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_row jsonb; v_version uuid; v_lesson uuid;
begin
  v_row := case when tg_op='DELETE' then pg_catalog.to_jsonb(old) else pg_catalog.to_jsonb(new) end;
  if tg_table_name in ('course_modules','lessons') then
    v_version := (v_row->>'course_version_id')::uuid;
  else
    v_lesson := (v_row->>'lesson_id')::uuid;
    select course_version_id into v_version from public.lessons where id=v_lesson;
  end if;
  if not exists(select 1 from public.course_versions where id=v_version and status='draft') then
    raise exception 'Published course content is immutable; create a new version.' using errcode='55000';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.guard_course_content_write() from public,anon,authenticated;
create trigger course_modules_version_guard before insert or update or delete on public.course_modules for each row execute function private.guard_course_content_write();
create trigger lessons_version_guard before insert or update or delete on public.lessons for each row execute function private.guard_course_content_write();
create trigger lesson_contents_version_guard before insert or update or delete on public.lesson_contents for each row execute function private.guard_course_content_write();
create trigger lesson_attachments_version_guard before insert or update or delete on public.lesson_attachments for each row execute function private.guard_course_content_write();

create function private.guard_assessment_content_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_row jsonb; v_version uuid; v_question uuid;
begin
  v_row := case when tg_op='DELETE' then pg_catalog.to_jsonb(old) else pg_catalog.to_jsonb(new) end;
  if tg_table_name='assessment_questions' then
    v_version := (v_row->>'assessment_version_id')::uuid;
  else
    v_question := (v_row->>'question_id')::uuid;
    select assessment_version_id into v_version from public.assessment_questions where id=v_question;
  end if;
  if not exists(select 1 from public.assessment_versions where id=v_version and status='draft') then
    raise exception 'Published assessment content is immutable; create a new version.' using errcode='55000';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.guard_assessment_content_write() from public,anon,authenticated;
create trigger assessment_questions_version_guard before insert or update or delete on public.assessment_questions for each row execute function private.guard_assessment_content_write();
create trigger assessment_options_version_guard before insert or update or delete on public.assessment_options for each row execute function private.guard_assessment_content_write();

create function private.validate_lesson_attachment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_lesson public.lessons%rowtype;
begin
  select * into v_lesson from public.lessons where id=new.lesson_id;
  if not found or pg_catalog.array_length(pg_catalog.string_to_array(new.object_path,'/'),1)<>4
    or pg_catalog.split_part(new.object_path,'/',1)<>v_lesson.course_id::text
    or pg_catalog.split_part(new.object_path,'/',2)<>v_lesson.course_version_id::text
    or pg_catalog.split_part(new.object_path,'/',3)<>v_lesson.id::text then
    raise exception 'Attachment path must be course/version/lesson/file.' using errcode='23514';
  end if;
  if (new.bucket_id='lesson-documents' and new.content_type not in ('pdf','image','presentation'))
    or (new.bucket_id='lesson-media' and new.content_type not in ('video','audio')) then
    raise exception 'Attachment type does not match its private bucket.' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function private.validate_lesson_attachment() from public,anon,authenticated;
create trigger lesson_attachments_path_guard before insert or update on public.lesson_attachments for each row execute function private.validate_lesson_attachment();

-- Revoke PostgreSQL's default PUBLIC EXECUTE from this migration's RPCs, then grant only to signed-in callers.
revoke all on function public.request_teacher_application(text,text),public.review_teacher_application(uuid,boolean,text),
  public.change_user_role(uuid,public.app_role,boolean,text),public.create_class(text,text,text),public.set_class_join_code(uuid,text),
  public.request_class_join(text),public.review_class_join_request(uuid,boolean),public.remove_class_student(uuid),
  public.archive_class(uuid),public.assign_course_to_class(uuid,uuid,uuid),public.unassign_course_from_class(uuid),
  public.invite_student_to_class(uuid,uuid),public.respond_to_class_invitation(uuid,boolean),
  public.submit_course_version_for_review(uuid),public.review_course_version(uuid,boolean,text),public.publish_course_version(uuid),
  public.publish_assessment_version(uuid),public.start_assessment_attempt(uuid),public.save_assessment_answer(uuid,uuid,uuid,text),
  public.submit_assessment_attempt(uuid),public.complete_lesson(uuid),
  public.set_assessment_answer_key(uuid,uuid,text[],text),public.get_assessment_review(uuid) from public,anon,authenticated;
grant execute on function public.request_teacher_application(text,text),public.review_teacher_application(uuid,boolean,text),
  public.change_user_role(uuid,public.app_role,boolean,text),public.create_class(text,text,text),public.set_class_join_code(uuid,text),
  public.request_class_join(text),public.review_class_join_request(uuid,boolean),public.remove_class_student(uuid),
  public.archive_class(uuid),public.assign_course_to_class(uuid,uuid,uuid),public.unassign_course_from_class(uuid),
  public.invite_student_to_class(uuid,uuid),public.respond_to_class_invitation(uuid,boolean),
  public.submit_course_version_for_review(uuid),public.review_course_version(uuid,boolean,text),public.publish_course_version(uuid),
  public.publish_assessment_version(uuid),public.start_assessment_attempt(uuid),public.save_assessment_answer(uuid,uuid,uuid,text),
  public.submit_assessment_attempt(uuid),public.complete_lesson(uuid),
  public.set_assessment_answer_key(uuid,uuid,text[],text),public.get_assessment_review(uuid) to authenticated;


