-- Teacher draft editor support.
-- The existing answer-key table is private, and restrictive foreign keys prevent
-- safe question replacement/deletion from the browser. These owner-checked RPCs
-- expose draft-only editor data and keep each question save/delete atomic.

create or replace function public.create_draft_assessment(
  p_course_version_id uuid,
  p_title text,
  p_description text,
  p_duration_minutes integer
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_course_id uuid;
  v_status public.course_version_status;
  v_assessment_id uuid;
  v_version_id uuid;
begin
  perform private.lock_assessment_write_scope();
  select cv.course_id, cv.status into v_course_id, v_status
  from public.course_versions cv where cv.id = p_course_version_id for update;
  if not found or not private.can_manage_course(v_course_id) or v_status not in ('draft', 'published') then
    raise exception 'Draft assessment for a course you own required.' using errcode = '42501';
  end if;
  if p_title is null or pg_catalog.char_length(pg_catalog.btrim(p_title)) not between 1 and 240
    or p_description is null or pg_catalog.char_length(p_description) > 4000
    or p_duration_minutes is null or p_duration_minutes not between 1 and 1440 then
    raise exception 'Assessment settings are invalid.' using errcode = '22023';
  end if;

  insert into public.assessments(course_id, course_version_id, created_by)
    values(v_course_id, p_course_version_id, (select auth.uid()))
    returning id into v_assessment_id;
  insert into public.assessment_versions(assessment_id, version_number, title, description, duration_minutes, status)
    values(v_assessment_id, 1, pg_catalog.btrim(p_title), pg_catalog.btrim(p_description), p_duration_minutes, 'draft')
    returning id into v_version_id;
  return v_version_id;
end;
$$;

create or replace function public.get_draft_assessment_editor(p_version_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_editor jsonb;
begin
  if not private.can_manage_assessment_version(p_version_id) then
    raise exception 'Draft assessment for a course you own required.' using errcode = '42501';
  end if;

  select pg_catalog.jsonb_build_object(
    'id', av.id,
    'assessment_id', av.assessment_id,
    'version_number', av.version_number,
    'title', av.title,
    'description', av.description,
    'duration_minutes', av.duration_minutes,
    'status', av.status,
    'updated_at', av.updated_at,
    'questions', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', q.id,
          'type', q.question_type,
          'prompt', q.prompt,
          'points', q.points,
          'position', q.position,
          'options', coalesce((
            select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', o.id, 'text', o.option_text) order by o.position)
            from public.assessment_options o where o.question_id = q.id
          ), '[]'::jsonb),
          'correct_option_id', k.correct_option_id,
          'accepted_answers', k.acceptable_text_answers,
          'explanation', k.explanation
        ) order by q.position
      )
      from public.assessment_questions q
      left join private.assessment_answer_keys k on k.question_id = q.id
      where q.assessment_version_id = av.id
    ), '[]'::jsonb)
  ) into v_editor
  from public.assessment_versions av
  where av.id = p_version_id and av.status = 'draft';

  if v_editor is null then
    raise exception 'Draft assessment for a course you own required.' using errcode = '42501';
  end if;
  return v_editor;
end;
$$;

create or replace function public.save_draft_assessment_question(
  p_version_id uuid,
  p_question_id uuid,
  p_question_type public.assessment_question_type,
  p_prompt text,
  p_points numeric,
  p_options text[],
  p_correct_option_index integer,
  p_accepted_text_answers text[],
  p_explanation text,
  p_expected_updated_at timestamptz
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_updated_at timestamptz;
  v_question public.assessment_questions%rowtype;
  v_options text[] := coalesce(p_options, '{}'::text[]);
  v_answers text[] := '{}'::text[];
  v_option text;
  v_option_id uuid;
  v_option_ids uuid[] := '{}'::uuid[];
  v_position integer;
begin
  perform private.lock_assessment_write_scope();
  select av.updated_at into v_updated_at
  from public.assessment_versions av
  where av.id = p_version_id and av.status = 'draft'
    and private.can_manage_assessment_version(av.id)
  for update;
  if not found then
    raise exception 'Draft assessment for a course you own required.' using errcode = '42501';
  end if;
  if v_updated_at is distinct from p_expected_updated_at then
    raise exception 'Assessment changed since it was loaded; reload before saving.' using errcode = '40001';
  end if;
  if p_prompt is null or pg_catalog.char_length(pg_catalog.btrim(p_prompt)) not between 1 and 8000
    or p_points is null or p_points <= 0 or p_points > 1000
    or p_explanation is null or pg_catalog.char_length(p_explanation) > 8000 then
    raise exception 'Question fields are invalid.' using errcode = '22023';
  end if;

  if p_question_type = 'short_answer' then
    if pg_catalog.cardinality(v_options) <> 0 or p_correct_option_index is not null then
      raise exception 'Short-answer questions cannot include choices.' using errcode = '22023';
    end if;
    select coalesce(pg_catalog.array_agg(pg_catalog.btrim(answer)), '{}'::text[])
      into v_answers from pg_catalog.unnest(coalesce(p_accepted_text_answers, '{}'::text[])) answer
      where pg_catalog.btrim(answer) <> '';
    if pg_catalog.cardinality(v_answers) = 0 then
      raise exception 'Short-answer questions require an accepted answer.' using errcode = '22023';
    end if;
  else
    if coalesce(pg_catalog.cardinality(p_accepted_text_answers), 0) <> 0
      or exists(select 1 from pg_catalog.unnest(v_options) option_text where pg_catalog.btrim(option_text) = '')
      or p_correct_option_index is null or p_correct_option_index < 1 or p_correct_option_index > pg_catalog.cardinality(v_options)
      or (p_question_type = 'multiple_choice' and pg_catalog.cardinality(v_options) < 2)
      or (p_question_type = 'true_false' and pg_catalog.cardinality(v_options) <> 2) then
      raise exception 'Question choices or correct answer are invalid.' using errcode = '22023';
    end if;
  end if;

  if p_question_id is null then
    select coalesce(pg_catalog.max(q.position), 0) + 1 into v_position
    from public.assessment_questions q where q.assessment_version_id = p_version_id;
    insert into public.assessment_questions(assessment_version_id, question_type, prompt, points, position)
      values(p_version_id, p_question_type, pg_catalog.btrim(p_prompt), p_points, v_position)
      returning * into v_question;
  else
    select q.* into v_question from public.assessment_questions q
    where q.id = p_question_id and q.assessment_version_id = p_version_id for update;
    if not found then
      raise exception 'Question does not belong to this draft.' using errcode = '42501';
    end if;
    update public.assessment_questions q set
      question_type = p_question_type,
      prompt = pg_catalog.btrim(p_prompt),
      points = p_points
    where q.id = p_question_id returning * into v_question;
    delete from private.assessment_answer_keys where question_id = p_question_id;
    delete from public.assessment_options where question_id = p_question_id;
  end if;

  if p_question_type <> 'short_answer' then
    for v_position in 1..pg_catalog.cardinality(v_options) loop
      insert into public.assessment_options(question_id, option_text, position)
        values(v_question.id, pg_catalog.btrim(v_options[v_position]), v_position)
        returning id into v_option_id;
      v_option_ids := pg_catalog.array_append(v_option_ids, v_option_id);
    end loop;
    insert into private.assessment_answer_keys(question_id, correct_option_id, acceptable_text_answers, explanation)
      values(v_question.id, v_option_ids[p_correct_option_index], '{}'::text[], pg_catalog.btrim(p_explanation));
  else
    insert into private.assessment_answer_keys(question_id, correct_option_id, acceptable_text_answers, explanation)
      values(v_question.id, null, v_answers, pg_catalog.btrim(p_explanation));
  end if;

  update public.assessment_versions av set updated_at = pg_catalog.now()
  where av.id = p_version_id returning av.updated_at into v_updated_at;
  return pg_catalog.jsonb_build_object('question_id', v_question.id, 'updated_at', v_updated_at);
end;
$$;

create or replace function public.delete_draft_assessment_question(
  p_version_id uuid,
  p_question_id uuid,
  p_expected_updated_at timestamptz
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_updated_at timestamptz;
begin
  perform private.lock_assessment_write_scope();
  select av.updated_at into v_updated_at
  from public.assessment_versions av
  where av.id = p_version_id and av.status = 'draft'
    and private.can_manage_assessment_version(av.id)
  for update;
  if not found then
    raise exception 'Draft assessment for a course you own required.' using errcode = '42501';
  end if;
  if v_updated_at is distinct from p_expected_updated_at then
    raise exception 'Assessment changed since it was loaded; reload before saving.' using errcode = '40001';
  end if;
  if not exists(select 1 from public.assessment_questions q where q.id = p_question_id and q.assessment_version_id = p_version_id) then
    raise exception 'Question does not belong to this draft.' using errcode = '42501';
  end if;

  delete from private.assessment_answer_keys where question_id = p_question_id;
  delete from public.assessment_options where question_id = p_question_id;
  delete from public.assessment_questions where id = p_question_id;
  update public.assessment_versions av set updated_at = pg_catalog.now()
  where av.id = p_version_id returning av.updated_at into v_updated_at;
  return pg_catalog.jsonb_build_object('updated_at', v_updated_at);
end;
$$;

create or replace function public.move_draft_assessment_question(
  p_version_id uuid,
  p_question_id uuid,
  p_direction text,
  p_expected_updated_at timestamptz
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_updated_at timestamptz;
  v_position integer;
  v_adjacent_id uuid;
  v_adjacent_position integer;
  v_temporary_position integer;
begin
  if p_direction is null or p_direction not in ('up', 'down') then
    raise exception 'Question direction is invalid.' using errcode = '22023';
  end if;
  perform private.lock_assessment_write_scope();
  select av.updated_at into v_updated_at
  from public.assessment_versions av
  where av.id = p_version_id and av.status = 'draft'
    and private.can_manage_assessment_version(av.id)
  for update;
  if not found then
    raise exception 'Draft assessment for a course you own required.' using errcode = '42501';
  end if;
  if v_updated_at is distinct from p_expected_updated_at then
    raise exception 'Assessment changed since it was loaded; reload before saving.' using errcode = '40001';
  end if;

  select q.position into v_position from public.assessment_questions q
  where q.id = p_question_id and q.assessment_version_id = p_version_id for update;
  if not found then
    raise exception 'Question does not belong to this draft.' using errcode = '42501';
  end if;

  if p_direction = 'up' then
    select q.id, q.position into v_adjacent_id, v_adjacent_position
    from public.assessment_questions q
    where q.assessment_version_id = p_version_id and q.position < v_position
    order by q.position desc limit 1 for update;
  else
    select q.id, q.position into v_adjacent_id, v_adjacent_position
    from public.assessment_questions q
    where q.assessment_version_id = p_version_id and q.position > v_position
    order by q.position asc limit 1 for update;
  end if;

  if v_adjacent_id is not null then
    select coalesce(pg_catalog.max(q.position), 0) + 1 into v_temporary_position
    from public.assessment_questions q where q.assessment_version_id = p_version_id;
    update public.assessment_questions set position = v_temporary_position where id = p_question_id;
    update public.assessment_questions set position = v_position where id = v_adjacent_id;
    update public.assessment_questions set position = v_adjacent_position where id = p_question_id;
    update public.assessment_versions av set updated_at = pg_catalog.now()
    where av.id = p_version_id returning av.updated_at into v_updated_at;
  end if;
  return pg_catalog.jsonb_build_object('updated_at', v_updated_at);
end;
$$;

revoke all on function public.get_draft_assessment_editor(uuid),
  public.save_draft_assessment_question(uuid,uuid,public.assessment_question_type,text,numeric,text[],integer,text[],text,timestamptz),
  public.delete_draft_assessment_question(uuid,uuid,timestamptz),
  public.move_draft_assessment_question(uuid,uuid,text,timestamptz),
  public.create_draft_assessment(uuid,text,text,integer) from public, anon, authenticated;
grant execute on function public.get_draft_assessment_editor(uuid),
  public.save_draft_assessment_question(uuid,uuid,public.assessment_question_type,text,numeric,text[],integer,text[],text,timestamptz),
  public.delete_draft_assessment_question(uuid,uuid,timestamptz),
  public.move_draft_assessment_question(uuid,uuid,text,timestamptz),
  public.create_draft_assessment(uuid,text,text,integer) to authenticated;
