-- Keep assessment content and answer keys aligned with the course version under review.
-- A course version cannot be edited while review is pending or after a review decision.
-- Published course versions may still receive a new draft assessment version.

create or replace function private.can_manage_assessment_version(p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(
    select 1
    from public.assessment_versions av
    join public.assessments a on a.id = av.assessment_id
    join public.course_versions cv on cv.id = a.course_version_id
    where av.id = p_id
      and av.status = 'draft'
      and cv.status in ('draft', 'published')
      and private.can_manage_course(a.course_id)
  )
$$;

-- This transaction-scoped lock serializes assessment writes with course-version
-- state transitions. It is intentionally global for now because PostgREST writes
-- can move rows between parents and row triggers run after a target row is locked.
create or replace function private.lock_assessment_write_scope()
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(1212566608, 1);
end;
$$;
revoke all on function private.lock_assessment_write_scope() from public, anon, authenticated;

-- Call only after taking the write-scope advisory lock. Parent row locks are always
-- acquired in UUID order to avoid source/destination lock-order deadlocks.
create or replace function private.lock_assessment_course_versions(p_source uuid, p_target uuid)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  v_parent record;
  v_expected integer;
  v_locked integer := 0;
begin
  perform private.lock_assessment_write_scope();
  v_expected := case
    when p_source is not null and p_target is not null and p_source <> p_target then 2
    when p_source is not null or p_target is not null then 1
    else 0
  end;

  for v_parent in
    select cv.id, cv.status
    from public.course_versions cv
    where cv.id = any(array_remove(array[p_source, p_target], null::uuid))
    order by cv.id
    for update of cv
  loop
    v_locked := v_locked + 1;
    if v_parent.status not in ('draft', 'published') then
      return false;
    end if;
  end loop;

  return v_expected > 0 and v_locked = v_expected;
end;
$$;
revoke all on function private.lock_assessment_course_versions(uuid, uuid) from public, anon, authenticated;

create or replace function private.serialize_assessment_writes()
returns trigger language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.lock_assessment_write_scope();
  return null;
end;
$$;
revoke all on function private.serialize_assessment_writes() from public, anon, authenticated;

create trigger assessments_write_scope
before insert or update or delete on public.assessments
for each statement execute function private.serialize_assessment_writes();
create trigger assessment_versions_write_scope
before insert or update or delete on public.assessment_versions
for each statement execute function private.serialize_assessment_writes();
create trigger assessment_questions_write_scope
before insert or update or delete on public.assessment_questions
for each statement execute function private.serialize_assessment_writes();
create trigger assessment_options_write_scope
before insert or update or delete on public.assessment_options
for each statement execute function private.serialize_assessment_writes();
create trigger assessment_answer_keys_write_scope
before insert or update or delete on private.assessment_answer_keys
for each statement execute function private.serialize_assessment_writes();
create trigger course_versions_write_scope
before insert or update or delete on public.course_versions
for each statement execute function private.serialize_assessment_writes();

create or replace function public.set_assessment_answer_key(
  p_question_id uuid,
  p_correct_option_id uuid default null,
  p_acceptable_text_answers text[] default '{}',
  p_explanation text default ''
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_question public.assessment_questions%rowtype;
  v_course_version_status public.course_version_status;
begin
  perform private.lock_assessment_write_scope();
  select * into v_question
  from public.assessment_questions
  where id = p_question_id;

  if not found then
    raise exception 'Draft question in an assessment you own required.' using errcode = '42501';
  end if;

  -- The write-scope lock serializes this check with submission. Lock the parent too
  -- so writes remain safe if another trusted path changes the course-version row.
  select cv.status into v_course_version_status
  from public.assessment_versions av
  join public.assessments a on a.id = av.assessment_id
  join public.course_versions cv on cv.id = a.course_version_id
  where av.id = v_question.assessment_version_id
  for update of cv;

  if not found
    or v_course_version_status not in ('draft', 'published')
    or not private.can_manage_assessment_version(v_question.assessment_version_id) then
    raise exception 'Draft question in an assessment you own required.' using errcode = '42501';
  end if;

  if v_question.question_type = 'short_answer' then
    if p_correct_option_id is not null or coalesce(cardinality(p_acceptable_text_answers), 0) = 0 then
      raise exception 'Short-answer keys require accepted text values.' using errcode = '22023';
    end if;
  elsif p_correct_option_id is null
    or coalesce(cardinality(p_acceptable_text_answers), 0) <> 0
    or not exists (
      select 1 from public.assessment_options o
      where o.id = p_correct_option_id and o.question_id = p_question_id
    ) then
    raise exception 'Choice keys require an option belonging to the question.' using errcode = '22023';
  end if;

  insert into private.assessment_answer_keys(question_id, correct_option_id, acceptable_text_answers, explanation)
  values (p_question_id, p_correct_option_id, coalesce(p_acceptable_text_answers, '{}'), coalesce(p_explanation, ''))
  on conflict (question_id) do update set
    correct_option_id = excluded.correct_option_id,
    acceptable_text_answers = excluded.acceptable_text_answers,
    explanation = excluded.explanation,
    updated_at = pg_catalog.now();
end;
$$;

create or replace function private.guard_assessment_content_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_old_assessment_version_id uuid;
  v_new_assessment_version_id uuid;
  v_old_course_version_id uuid;
  v_new_course_version_id uuid;
begin
  if tg_op <> 'INSERT' then
    if tg_table_name = 'assessment_questions' then
      v_old_assessment_version_id := old.assessment_version_id;
    else
      select q.assessment_version_id into v_old_assessment_version_id
      from public.assessment_questions q where q.id = old.question_id;
    end if;
    select a.course_version_id into v_old_course_version_id
    from public.assessment_versions av
    join public.assessments a on a.id = av.assessment_id
    where av.id = v_old_assessment_version_id;
  end if;

  if tg_op <> 'DELETE' then
    if tg_table_name = 'assessment_questions' then
      v_new_assessment_version_id := new.assessment_version_id;
    else
      select q.assessment_version_id into v_new_assessment_version_id
      from public.assessment_questions q where q.id = new.question_id;
    end if;
    select a.course_version_id into v_new_course_version_id
    from public.assessment_versions av
    join public.assessments a on a.id = av.assessment_id
    where av.id = v_new_assessment_version_id;
  end if;

  if not private.lock_assessment_course_versions(v_old_course_version_id, v_new_course_version_id) then
    raise exception 'Course assessment content is immutable while its course version is under review.' using errcode = '55000';
  end if;
  if v_old_assessment_version_id is not null and not exists (
    select 1 from public.assessment_versions av where av.id = v_old_assessment_version_id and av.status = 'draft'
  ) then
    raise exception 'Published assessment content is immutable; create a new assessment version.' using errcode = '55000';
  end if;
  if v_new_assessment_version_id is not null and not exists (
    select 1 from public.assessment_versions av where av.id = v_new_assessment_version_id and av.status = 'draft'
  ) then
    raise exception 'Published assessment content is immutable; create a new assessment version.' using errcode = '55000';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.guard_assessment_content_write() from public, anon, authenticated;

create or replace function private.guard_assessment_parent_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_old_course_version_id uuid;
  v_new_course_version_id uuid;
  v_old_assessment_version_status public.assessment_version_status;
begin
  if tg_op <> 'INSERT' then
    if tg_table_name = 'assessments' then
      v_old_course_version_id := old.course_version_id;
    else
      select a.course_version_id into v_old_course_version_id
      from public.assessments a where a.id = old.assessment_id;
      v_old_assessment_version_status := old.status;
    end if;
  end if;

  if tg_op <> 'DELETE' then
    if tg_table_name = 'assessments' then
      v_new_course_version_id := new.course_version_id;
    else
      select a.course_version_id into v_new_course_version_id
      from public.assessments a where a.id = new.assessment_id;
    end if;
  end if;

  if not private.lock_assessment_course_versions(v_old_course_version_id, v_new_course_version_id) then
    raise exception 'Course assessment content is immutable while its course version is under review.' using errcode = '55000';
  end if;

  if tg_table_name = 'assessments' then
    if tg_op <> 'INSERT' and exists (
      select 1 from public.course_versions cv
      where cv.id = v_old_course_version_id and cv.status = 'published'
    ) then
      raise exception 'Assessments in a published course cannot be reassigned or archived.' using errcode = '55000';
    end if;
  else
    if tg_op = 'INSERT' and new.status <> 'draft' then
      raise exception 'New assessment versions must start as drafts.' using errcode = '55000';
    elsif tg_op = 'UPDATE' and not (
      (old.status = 'draft' and new.status in ('draft', 'published'))
      or (old.status = 'published' and new.status = 'retired')
    ) then
      raise exception 'Published assessment versions are immutable; create a new version.' using errcode = '55000';
    elsif tg_op = 'DELETE' and old.status <> 'draft' then
      raise exception 'Published assessment versions cannot be deleted.' using errcode = '55000';
    end if;

    if tg_op <> 'INSERT' and v_old_assessment_version_status not in ('draft', 'published') then
      raise exception 'Assessment version is not editable.' using errcode = '55000';
    end if;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.guard_assessment_parent_write() from public, anon, authenticated;

create trigger assessments_parent_guard
before insert or update or delete on public.assessments
for each row execute function private.guard_assessment_parent_write();
create trigger assessment_versions_parent_guard
before insert or update or delete on public.assessment_versions
for each row execute function private.guard_assessment_parent_write();

create or replace function private.guard_assessment_answer_key_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_old_assessment_version_id uuid;
  v_new_assessment_version_id uuid;
  v_old_course_version_id uuid;
  v_new_course_version_id uuid;
begin
  if tg_op <> 'INSERT' then
    select q.assessment_version_id into v_old_assessment_version_id
    from public.assessment_questions q where q.id = old.question_id;
    select a.course_version_id into v_old_course_version_id
    from public.assessment_versions av join public.assessments a on a.id = av.assessment_id
    where av.id = v_old_assessment_version_id;
  end if;
  if tg_op <> 'DELETE' then
    select q.assessment_version_id into v_new_assessment_version_id
    from public.assessment_questions q where q.id = new.question_id;
    select a.course_version_id into v_new_course_version_id
    from public.assessment_versions av join public.assessments a on a.id = av.assessment_id
    where av.id = v_new_assessment_version_id;
  end if;

  if not private.lock_assessment_course_versions(v_old_course_version_id, v_new_course_version_id) then
    raise exception 'Course assessment content is immutable while its course version is under review.' using errcode = '55000';
  end if;
  if v_old_assessment_version_id is not null and not exists (
    select 1 from public.assessment_versions av where av.id = v_old_assessment_version_id and av.status = 'draft'
  ) then
    raise exception 'Published answer keys are immutable.' using errcode = '55000';
  end if;
  if v_new_assessment_version_id is not null and not exists (
    select 1 from public.assessment_versions av where av.id = v_new_assessment_version_id and av.status = 'draft'
  ) then
    raise exception 'Published answer keys are immutable.' using errcode = '55000';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.guard_assessment_answer_key_write() from public, anon, authenticated;

create trigger assessment_answer_keys_parent_guard
before insert or update or delete on private.assessment_answer_keys
for each row execute function private.guard_assessment_answer_key_write();

-- Override the review/publish RPCs so they take the write-scope lock before any
-- course/assessment row locks. The statement triggers then re-acquire it safely.
create or replace function public.submit_course_version_for_review(p_version_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_course_id uuid;
begin
  perform private.lock_assessment_write_scope();
  select c.id into v_course_id
  from public.course_versions v join public.courses c on c.id = v.course_id
  where v.id = p_version_id and v.status = 'draft' and c.scope = 'public'
  for update of v;
  if v_course_id is null or not private.can_manage_course(v_course_id) then
    raise exception 'Draft public course owned by an approved teacher required.' using errcode = '42501';
  end if;
  update public.course_versions set status = 'submitted' where id = p_version_id;
  insert into public.content_reviews(course_version_id) values (p_version_id);
end;
$$;

create or replace function public.review_course_version(p_version_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_review_id uuid;
begin
  perform private.lock_assessment_write_scope();
  if not private.is_admin() then raise exception 'Administrator AAL2 role required.' using errcode = '42501'; end if;
  select id into v_review_id from public.content_reviews
  where course_version_id = p_version_id and status = 'pending' for update;
  if v_review_id is null then raise exception 'Pending review required.' using errcode = '22023'; end if;
  update public.content_reviews
  set status = case when p_approve then 'approved'::public.review_status else 'rejected'::public.review_status end,
      reviewer_id = (select auth.uid()), decision_note = nullif(pg_catalog.btrim(p_note), ''), decided_at = pg_catalog.now()
  where id = v_review_id;
  update public.course_versions
  set status = case when p_approve then 'approved'::public.course_version_status else 'rejected'::public.course_version_status end
  where id = p_version_id;
  perform private.write_audit_log(
    case when p_approve then 'course_version.approved' else 'course_version.rejected' end,
    'course_version', p_version_id,
    pg_catalog.jsonb_build_object('review_id', v_review_id, 'note', nullif(pg_catalog.btrim(p_note), ''))
  );
end;
$$;

create or replace function public.publish_course_version(p_version_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_course public.courses%rowtype; v_status public.course_version_status;
begin
  perform private.lock_assessment_write_scope();
  select c.* into v_course
  from public.course_versions v join public.courses c on c.id = v.course_id
  where v.id = p_version_id for update of v;
  if not found then raise exception 'Publishable version and owner required.' using errcode = '42501'; end if;
  select v.status into v_status from public.course_versions v where v.id = p_version_id;
  if v_status not in ('draft', 'approved') or not private.can_manage_course(v_course.id) then
    raise exception 'Publishable version and owner required.' using errcode = '42501';
  end if;
  if v_course.scope = 'public' and (not private.is_admin() or v_status <> 'approved' or not exists(
    select 1 from public.content_reviews r where r.course_version_id = p_version_id and r.status = 'approved'
  )) then raise exception 'Public course publication requires completed administrator review.' using errcode = '42501'; end if;
  if v_course.scope = 'class' and v_status <> 'draft' then
    raise exception 'Class course must be published by its owner from draft.' using errcode = '42501';
  end if;
  update public.course_versions set status = 'published', published_at = pg_catalog.now() where id = p_version_id;
  update public.courses set current_published_version_id = p_version_id where id = v_course.id;
  perform private.write_audit_log('course_version.published', 'course_version', p_version_id, pg_catalog.jsonb_build_object('course_id', v_course.id));
end;
$$;

create or replace function public.publish_assessment_version(p_version_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_course_id uuid; v_course_version_status public.course_version_status;
begin
  perform private.lock_assessment_write_scope();
  select a.course_id, cv.status into v_course_id, v_course_version_status
  from public.assessment_versions av
  join public.assessments a on a.id = av.assessment_id
  join public.course_versions cv on cv.id = a.course_version_id
  where av.id = p_version_id and av.status = 'draft' for update of av;
  if v_course_id is null or not private.can_manage_course(v_course_id)
    or v_course_version_status not in ('draft', 'published') then
    raise exception 'Draft assessment for a course you own required.' using errcode = '42501';
  end if;
  if not exists(select 1 from public.assessment_questions where assessment_version_id = p_version_id) then
    raise exception 'Assessment needs questions.' using errcode = '23514';
  end if;
  if exists(
    select 1 from public.assessment_questions q
    left join private.assessment_answer_keys k on k.question_id = q.id
    where q.assessment_version_id = p_version_id and (
      k.question_id is null
      or (q.question_type = 'multiple_choice' and (k.correct_option_id is null or (select count(*) from public.assessment_options o where o.question_id = q.id) < 2))
      or (q.question_type = 'true_false' and (k.correct_option_id is null or (select count(*) from public.assessment_options o where o.question_id = q.id) <> 2))
      or (q.question_type = 'short_answer' and (k.correct_option_id is not null or cardinality(k.acceptable_text_answers) = 0))
    )
  ) then raise exception 'Every question needs a valid answer key and valid choices.' using errcode = '23514'; end if;
  update public.assessment_versions set status = 'published', published_at = pg_catalog.now() where id = p_version_id;
  perform private.write_audit_log('assessment_version.published', 'assessment_version', p_version_id, pg_catalog.jsonb_build_object('course_id', v_course_id));
end;
$$;
