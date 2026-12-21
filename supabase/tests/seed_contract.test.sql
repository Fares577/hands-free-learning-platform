begin;
select plan(13);

select is((select count(*)::int from public.courses where source_key is not null),3,'Development seed has all three demo courses');
select is((select count(*)::int from public.course_versions where source_key is not null),3,'Development seed has one version per course');
select is((select count(*)::int from public.course_modules where source_key is not null),6,'Development seed maps six units to modules');
select is((select count(*)::int from public.lessons where source_key is not null),12,'Development seed maps twelve lessons');
select is((select count(*)::int from public.lesson_contents),12,'Every seeded lesson has a text block');
select is((select count(*)::int from public.assessments where source_key is not null),3,'Development seed has three assessments');
select is((select count(*)::int from public.assessment_versions where source_key is not null),3,'Development seed versions each assessment');
select is((select count(*)::int from public.assessment_questions where source_key is not null),9,'Development seed has nine questions');
select is((select count(*)::int from public.assessment_options where source_key is not null),15,'Development seed has the expected answer choices');
select is((select count(*)::int from private.assessment_answer_keys k join public.assessment_questions q on q.id=k.question_id where q.source_key is not null),9,'Seeded questions have their expected private answer keys');
select is((select count(*)::int from (select q.id from public.assessment_questions q left join private.assessment_answer_keys k on k.question_id=q.id where q.source_key is not null group by q.id having count(k.question_id) <> 1) invalid_seed_keys),0,'Every seeded question has exactly one private key');
select is((select count(*)::int from public.course_versions where status='draft'),3,'Seeded catalog courses remain drafts');
select is((select count(*)::int from public.assessment_versions where status='draft'),3,'Seeded assessments remain drafts');

select * from finish();
rollback;
