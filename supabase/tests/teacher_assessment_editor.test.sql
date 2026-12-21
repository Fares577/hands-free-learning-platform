begin;
select plan(22);

select ok(has_function_privilege('authenticated', 'public.create_draft_assessment(uuid,text,text,integer)', 'EXECUTE'), 'authenticated can create a draft assessment');
select ok(has_function_privilege('authenticated', 'public.get_draft_assessment_editor(uuid)', 'EXECUTE'), 'authenticated can read the draft editor RPC');
select ok(has_function_privilege('anon', 'public.get_draft_assessment_editor(uuid)', 'EXECUTE') is false, 'anonymous users cannot execute the draft editor RPC');
select ok(has_table_privilege('authenticated', 'private.assessment_answer_keys', 'SELECT') is false, 'authenticated users cannot read answer keys directly');

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
  ('e1000000-0000-4000-8000-000000000001','authenticated','authenticated','assessment-owner@test.invalid','',now(),'{}','{"display_name":"Assessment Owner"}',now(),now()),
  ('e1000000-0000-4000-8000-000000000002','authenticated','authenticated','assessment-other@test.invalid','',now(),'{}','{"display_name":"Other Teacher"}',now(),now()),
  ('e1000000-0000-4000-8000-000000000003','authenticated','authenticated','assessment-student@test.invalid','',now(),'{}','{"display_name":"Assessment Student"}',now(),now());
update public.user_roles set revoked_at=now()
where user_id in ('e1000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000002') and role='student' and revoked_at is null;
insert into public.user_roles(user_id,role) values
  ('e1000000-0000-4000-8000-000000000001','teacher'),
  ('e1000000-0000-4000-8000-000000000002','teacher');
insert into public.teacher_applications(id,applicant_id,subject_area,qualifications,status,decided_by,decided_at)
values
  ('e2000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000001','Science','Local integration fixture','approved','e1000000-0000-4000-8000-000000000001',now()),
  ('e2000000-0000-4000-8000-000000000002','e1000000-0000-4000-8000-000000000002','Science','Local integration fixture','approved','e1000000-0000-4000-8000-000000000001',now());
insert into public.courses(id,slug,scope,owner_teacher_id)
values ('e3000000-0000-4000-8000-000000000001','assessment-editor-rpc-test','public','e1000000-0000-4000-8000-000000000001');
insert into public.course_versions(id,course_id,version_number,title,status,created_by)
values ('e4000000-0000-4000-8000-000000000001','e3000000-0000-4000-8000-000000000001',1,'Assessment editor RPC test','draft','e1000000-0000-4000-8000-000000000001');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}',true);
select throws_ok($$select public.create_draft_assessment('e4000000-0000-4000-8000-000000000001','Invalid duration','',0)$$,'22023',null,'invalid assessment settings are rejected');
select set_config('test.assessment_version_id',public.create_draft_assessment('e4000000-0000-4000-8000-000000000001','Draft RPC test','Integration fixture',30)::text,true);
select is((public.get_draft_assessment_editor(current_setting('test.assessment_version_id')::uuid)->>'status'),'draft','owner can create and load a draft assessment');
select is((public.get_draft_assessment_editor(current_setting('test.assessment_version_id')::uuid)->>'title'),'Draft RPC test','editor returns draft assessment settings');
select lives_ok(format('update public.assessment_versions set title=''Updated settings'',description=''Updated instructions'',duration_minutes=45 where id=%L::uuid and status=''draft'' and updated_at=%L::timestamptz',current_setting('test.assessment_version_id'),(public.get_draft_assessment_editor(current_setting('test.assessment_version_id')::uuid)->>'updated_at')),'owner can update draft title, instructions and duration with optimistic concurrency');
select is((select jsonb_build_array(title,description,duration_minutes) from public.assessment_versions where id=current_setting('test.assessment_version_id')::uuid),'["Updated settings", "Updated instructions", 45]'::jsonb,'draft assessment settings persist in PostgreSQL');
select set_config('test.question_one', (public.save_draft_assessment_question(current_setting('test.assessment_version_id')::uuid,null,'multiple_choice','First question',2.5,array['Option A','Option B'],2,'{}'::text[],'Private explanation', (public.get_draft_assessment_editor(current_setting('test.assessment_version_id')::uuid)->>'updated_at')::timestamptz)->>'question_id'),true);
select set_config('test.question_two', (public.save_draft_assessment_question(current_setting('test.assessment_version_id')::uuid,null,'short_answer','Second question',1.5,'{}'::text[],null,array[' Accepted answer '],'Short answer explanation',(public.get_draft_assessment_editor(current_setting('test.assessment_version_id')::uuid)->>'updated_at')::timestamptz)->>'question_id'),true);
select ok((public.get_draft_assessment_editor(current_setting('test.assessment_version_id')::uuid)->'questions'->0->>'correct_option_id') is not null,'multiple-choice save stores a private correct option');
select is((public.get_draft_assessment_editor(current_setting('test.assessment_version_id')::uuid)->'questions'->1->'accepted_answers'->>0),'Accepted answer','short-answer save normalizes accepted answers');
select throws_ok(format('select public.save_draft_assessment_question(%L::uuid,null,''multiple_choice'',''Stale update'',1,array[''A'',''B''],1,''{}''::text[],'''',%L::timestamptz)',current_setting('test.assessment_version_id'), '2000-01-01T00:00:00Z'), '40001', null, 'stale assessment writes are rejected');
select set_config('test.updated_at', (public.move_draft_assessment_question(current_setting('test.assessment_version_id')::uuid,current_setting('test.question_one')::uuid,'down',(public.get_draft_assessment_editor(current_setting('test.assessment_version_id')::uuid)->>'updated_at')::timestamptz)->>'updated_at'),true);
select is((select position from public.assessment_questions where id=current_setting('test.question_one')::uuid),2,'move RPC changes question ordering');
select set_config('test.updated_at', (public.save_draft_assessment_question(current_setting('test.assessment_version_id')::uuid,current_setting('test.question_one')::uuid,'multiple_choice','Updated first question',3,array['Updated A','Updated B'],1,'{}'::text[],'Updated explanation',current_setting('test.updated_at')::timestamptz)->>'updated_at'),true);
select is((public.get_draft_assessment_editor(current_setting('test.assessment_version_id')::uuid)->'questions'->1->>'prompt'),'Updated first question','save RPC updates an existing question and its answer data');
select set_config('test.updated_at', (public.delete_draft_assessment_question(current_setting('test.assessment_version_id')::uuid,current_setting('test.question_two')::uuid,(public.get_draft_assessment_editor(current_setting('test.assessment_version_id')::uuid)->>'updated_at')::timestamptz)->>'updated_at'),true);
select is(jsonb_array_length(public.get_draft_assessment_editor(current_setting('test.assessment_version_id')::uuid)->'questions'),1,'delete RPC removes the selected draft question and dependent answer data');
select set_config('request.jwt.claims','{"sub":"e1000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}',true);
select throws_ok(format('select public.get_draft_assessment_editor(%L::uuid)',current_setting('test.assessment_version_id')), '42501', null, 'a different teacher cannot load the owner draft');
select set_config('request.jwt.claims','{"sub":"e1000000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}',true);
select throws_ok(format('select public.create_draft_assessment(%L::uuid,''Unauthorized'','''',10)', 'e4000000-0000-4000-8000-000000000001'), '42501', null, 'a student cannot create a teacher draft');
select set_config('request.jwt.claims','{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}',true);
select public.publish_assessment_version(current_setting('test.assessment_version_id')::uuid);
select is((select status::text from public.assessment_versions where id=current_setting('test.assessment_version_id')::uuid),'published','owner can publish a complete assessment');
select throws_ok(format('select public.publish_assessment_version(%L::uuid)',current_setting('test.assessment_version_id')), '42501', null, 'a published assessment cannot be published twice');
select is((select status::text from public.assessment_versions where id=current_setting('test.assessment_version_id')::uuid),'published','a rejected duplicate publish leaves the published record unchanged');
select throws_ok(format('select public.move_draft_assessment_question(%L::uuid,%L::uuid,''up'',now())',current_setting('test.assessment_version_id'),current_setting('test.question_one')), '42501', null, 'draft RPCs cannot mutate a published assessment');
reset role;
set local role anon;
select throws_ok(format('select public.get_draft_assessment_editor(%L::uuid)',current_setting('test.assessment_version_id')), '42501', null, 'anonymous role cannot call the protected editor RPC');

rollback;
