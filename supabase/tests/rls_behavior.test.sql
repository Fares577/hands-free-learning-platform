begin;
select plan(103);

-- Disposable identities are created inside this test transaction. The auth trigger creates
-- their profiles and default student role; the rollback removes every fixture at test end.
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('10000000-0000-4000-8000-000000000001','authenticated','authenticated','student-a@test.invalid','',now(),'{}','{"display_name":"Student A"}',now(),now()),
 ('10000000-0000-4000-8000-000000000002','authenticated','authenticated','student-b@test.invalid','',now(),'{}','{"display_name":"Student B"}',now(),now()),
 ('10000000-0000-4000-8000-000000000003','authenticated','authenticated','teacher-pending@test.invalid','',now(),'{}','{"display_name":"Pending Teacher"}',now(),now()),
 ('10000000-0000-4000-8000-000000000004','authenticated','authenticated','teacher-approved@test.invalid','',now(),'{}','{"display_name":"Approved Teacher"}',now(),now()),
 ('10000000-0000-4000-8000-000000000005','authenticated','authenticated','teacher-other@test.invalid','',now(),'{}','{"display_name":"Other Teacher"}',now(),now()),
 ('10000000-0000-4000-8000-000000000006','authenticated','authenticated','administrator@test.invalid','',now(),'{}','{"display_name":"Test Administrator"}',now(),now());

insert into public.teacher_applications(id,applicant_id,subject_area,qualifications,status,decided_by,decided_at)
values
 ('20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000003','علوم','مؤهل تجريبي صالح للاختبار','pending',null,null),
 ('20000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000004','علوم','مؤهل تجريبي صالح للاختبار','approved','10000000-0000-4000-8000-000000000006',now()),
 ('20000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000005','رياضيات','مؤهل تجريبي صالح للاختبار','approved','10000000-0000-4000-8000-000000000006',now()),
 ('20000000-0000-4000-8000-000000000007','10000000-0000-4000-8000-000000000002','علوم','طلب ثانٍ للاختبار','pending',null,null);
update public.user_roles set revoked_at=now() where user_id in ('10000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000006') and role='student' and revoked_at is null;
insert into public.user_roles(user_id,role) values
 ('10000000-0000-4000-8000-000000000004','teacher'),
 ('10000000-0000-4000-8000-000000000005','teacher'),
 ('10000000-0000-4000-8000-000000000006','administrator');

insert into public.classes(id,teacher_id,name) values
 ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000004','Class A'),
 ('30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000005','Class B');
insert into public.class_enrollments(id,class_id,student_id,status,reviewed_at,reviewed_by) values
 ('d0000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','active',now(),'10000000-0000-4000-8000-000000000004'),
 ('d0000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','active',now(),'10000000-0000-4000-8000-000000000005');

insert into public.courses(id,slug,scope,owner_teacher_id) values
 ('40000000-0000-4000-8000-000000000001','public-test-course','public','10000000-0000-4000-8000-000000000004'),
 ('40000000-0000-4000-8000-000000000002','class-test-course','class','10000000-0000-4000-8000-000000000004');
insert into public.course_versions(id,course_id,version_number,title,status,created_by,published_at) values
 ('50000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001',1,'Published public course','published','10000000-0000-4000-8000-000000000004',now()),
 ('50000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000002',1,'Class course draft','draft','10000000-0000-4000-8000-000000000004',null),
 ('50000000-0000-4000-8000-000000000003','40000000-0000-4000-8000-000000000001',2,'Draft version','draft','10000000-0000-4000-8000-000000000004',null),
 ('50000000-0000-4000-8000-000000000004','40000000-0000-4000-8000-000000000001',3,'Draft assessment version','draft','10000000-0000-4000-8000-000000000004',null),
 ('50000000-0000-4000-8000-000000000005','40000000-0000-4000-8000-000000000001',4,'Submitted assessment fixture','draft','10000000-0000-4000-8000-000000000004',null),
 ('50000000-0000-4000-8000-000000000006','40000000-0000-4000-8000-000000000001',5,'Approved assessment fixture','draft','10000000-0000-4000-8000-000000000004',null),
 ('50000000-0000-4000-8000-000000000007','40000000-0000-4000-8000-000000000001',6,'Rejected assessment fixture','draft','10000000-0000-4000-8000-000000000004',null),
 ('50000000-0000-4000-8000-000000000008','40000000-0000-4000-8000-000000000001',7,'Retired assessment fixture','draft','10000000-0000-4000-8000-000000000004',null);
update public.courses set current_published_version_id='50000000-0000-4000-8000-000000000001' where id='40000000-0000-4000-8000-000000000001';
insert into public.content_reviews(course_version_id,status,reviewer_id,decided_at)
values ('50000000-0000-4000-8000-000000000001','approved','10000000-0000-4000-8000-000000000006',now());
insert into public.course_modules(id,course_id,course_version_id,title,position)
values ('60000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000002','Module A',1),
 ('60000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000003','Draft module',1);
insert into public.lessons(id,course_id,course_version_id,module_id,title,position)
values ('70000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000002','60000000-0000-4000-8000-000000000001','Published lesson',1),
 ('70000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000003','60000000-0000-4000-8000-000000000002','Draft lesson',1);
insert into storage.objects(bucket_id,name) values
 ('lesson-documents','40000000-0000-4000-8000-000000000002/50000000-0000-4000-8000-000000000002/70000000-0000-4000-8000-000000000001/lesson.pdf');
insert into public.lesson_attachments(lesson_id,bucket_id,object_path,content_type,mime_type,size_bytes,display_name,created_by)
values ('70000000-0000-4000-8000-000000000001','lesson-documents','40000000-0000-4000-8000-000000000002/50000000-0000-4000-8000-000000000002/70000000-0000-4000-8000-000000000001/lesson.pdf','pdf','application/pdf',1024,'lesson.pdf','10000000-0000-4000-8000-000000000004');
update public.course_versions set title='Published class course',status='published',published_at=now() where id='50000000-0000-4000-8000-000000000002';
insert into public.class_courses(class_id,course_id,course_version_id,assigned_by) values
 ('30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000004');

insert into public.assessments(id,course_id,course_version_id,created_by)
values ('80000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000004');
insert into public.assessment_versions(id,assessment_id,version_number,title,status,published_at)
values ('90000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000001',1,'Assessment draft','draft',null);
insert into public.assessment_questions(id,assessment_version_id,question_type,prompt,position)
values ('a0000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000001','multiple_choice','Question?',1);
insert into public.assessment_options(id,question_id,option_text,position) values
 ('b0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','Right',1),
 ('b0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000001','Wrong',2);
insert into private.assessment_answer_keys(question_id,correct_option_id,explanation)
values ('a0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001','Private feedback');
update public.assessment_versions set title='Published test',status='published',published_at=now() where id='90000000-0000-4000-8000-000000000001';
insert into public.assessment_attempts(id,assessment_version_id,student_id) values
 ('c0000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001'),
 ('c0000000-0000-4000-8000-000000000002','90000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002');
-- Isolated assessment fixtures for answer-key authorization and publication guards.
insert into public.assessments(id,course_id,course_version_id,created_by) values
 ('80000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000004'),
 ('80000000-0000-4000-8000-000000000003','40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000004'),
  ('80000000-0000-4000-8000-000000000004','40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000004'),
  ('80000000-0000-4000-8000-000000000005','40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000004'),
  ('80000000-0000-4000-8000-000000000006','40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000006','10000000-0000-4000-8000-000000000004'),
  ('80000000-0000-4000-8000-000000000007','40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000007','10000000-0000-4000-8000-000000000004'),
  ('80000000-0000-4000-8000-000000000008','40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000008','10000000-0000-4000-8000-000000000004');
insert into public.assessment_versions(id,assessment_id,version_number,title,status,published_at) values
 ('90000000-0000-4000-8000-000000000002','80000000-0000-4000-8000-000000000002',1,'Empty draft assessment','draft',null),
 ('90000000-0000-4000-8000-000000000003','80000000-0000-4000-8000-000000000003',1,'Unkeyed draft assessment','draft',null),
 ('90000000-0000-4000-8000-000000000004','80000000-0000-4000-8000-000000000004',1,'Assessment in submitted course','draft',null),
  ('90000000-0000-4000-8000-000000000005','80000000-0000-4000-8000-000000000001',2,'New draft in published course','draft',null),
  ('90000000-0000-4000-8000-000000000006','80000000-0000-4000-8000-000000000005',1,'Submitted assessment fixture','draft',null),
  ('90000000-0000-4000-8000-000000000007','80000000-0000-4000-8000-000000000006',1,'Approved assessment fixture','draft',null),
  ('90000000-0000-4000-8000-000000000008','80000000-0000-4000-8000-000000000007',1,'Rejected assessment fixture','draft',null),
  ('90000000-0000-4000-8000-000000000009','80000000-0000-4000-8000-000000000008',1,'Retired assessment fixture','draft',null);
insert into public.assessment_questions(id,assessment_version_id,question_type,prompt,position)
values
 ('a0000000-0000-4000-8000-000000000002','90000000-0000-4000-8000-000000000003','multiple_choice','Draft security question?',1),
 ('a0000000-0000-4000-8000-000000000003','90000000-0000-4000-8000-000000000004','multiple_choice','Submitted course question?',1),
  ('a0000000-0000-4000-8000-000000000004','90000000-0000-4000-8000-000000000005','multiple_choice','Published course draft question?',1),
  ('a0000000-0000-4000-8000-000000000005','90000000-0000-4000-8000-000000000006','multiple_choice','Submitted version question?',1),
  ('a0000000-0000-4000-8000-000000000006','90000000-0000-4000-8000-000000000007','multiple_choice','Approved version question?',1),
  ('a0000000-0000-4000-8000-000000000007','90000000-0000-4000-8000-000000000008','multiple_choice','Rejected version question?',1),
  ('a0000000-0000-4000-8000-000000000008','90000000-0000-4000-8000-000000000009','multiple_choice','Retired version question?',1);
insert into public.assessment_options(id,question_id,option_text,position) values
 ('b0000000-0000-4000-8000-000000000003','a0000000-0000-4000-8000-000000000002','Option A',1),
 ('b0000000-0000-4000-8000-000000000004','a0000000-0000-4000-8000-000000000002','Option B',2),
 ('b0000000-0000-4000-8000-000000000005','a0000000-0000-4000-8000-000000000003','Submitted option A',1),
 ('b0000000-0000-4000-8000-000000000006','a0000000-0000-4000-8000-000000000003','Submitted option B',2),
 ('b0000000-0000-4000-8000-000000000007','a0000000-0000-4000-8000-000000000004','Published option A',1),
  ('b0000000-0000-4000-8000-000000000008','a0000000-0000-4000-8000-000000000004','Published option B',2),
  ('b0000000-0000-4000-8000-000000000009','a0000000-0000-4000-8000-000000000005','Submitted version option A',1),
  ('b0000000-0000-4000-8000-000000000010','a0000000-0000-4000-8000-000000000005','Submitted version option B',2),
  ('b0000000-0000-4000-8000-000000000011','a0000000-0000-4000-8000-000000000006','Approved version option A',1),
  ('b0000000-0000-4000-8000-000000000012','a0000000-0000-4000-8000-000000000006','Approved version option B',2),
  ('b0000000-0000-4000-8000-000000000013','a0000000-0000-4000-8000-000000000007','Rejected version option A',1),
  ('b0000000-0000-4000-8000-000000000014','a0000000-0000-4000-8000-000000000007','Rejected version option B',2),
  ('b0000000-0000-4000-8000-000000000015','a0000000-0000-4000-8000-000000000008','Retired version option A',1),
  ('b0000000-0000-4000-8000-000000000016','a0000000-0000-4000-8000-000000000008','Retired version option B',2);
update public.course_versions set status='submitted' where id='50000000-0000-4000-8000-000000000005';
update public.course_versions set status='approved' where id='50000000-0000-4000-8000-000000000006';
update public.course_versions set status='rejected' where id='50000000-0000-4000-8000-000000000007';
update public.course_versions set status='retired',published_at=now() where id='50000000-0000-4000-8000-000000000008';
-- Student A: profile/role boundaries, published and class access, test safety, idempotent completion.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}',true);
select is((select count(id)::int from public.profiles),1,'Student A sees only their own profile');
select is((select count(id)::int from public.profiles where id='10000000-0000-4000-8000-000000000002'),0,'Student A cannot read Student B profile');
select is((select count(*)::int from public.user_roles where user_id='10000000-0000-4000-8000-000000000001'),1,'Student A can read their own role');
select ok(not has_table_privilege(current_user,'public.user_roles','UPDATE'),'Student cannot update role table');
select throws_ok($$select public.change_user_role('10000000-0000-4000-8000-000000000001','teacher',true,'self-promotion')$$,'42501','Administrator AAL2 role required.','Student cannot promote self');
select throws_ok($$select public.review_teacher_application('20000000-0000-4000-8000-000000000003',true,'student approval')$$,'42501','Administrator AAL2 role required.','Student cannot approve a teacher application directly');
select is((select count(*)::int from public.course_versions where id='50000000-0000-4000-8000-000000000001'),1,'Student can read published public course');
select is((select count(*)::int from public.course_versions where id='50000000-0000-4000-8000-000000000003'),0,'Student cannot read draft course version');
select is((select count(*)::int from public.lessons where id='70000000-0000-4000-8000-000000000001'),1,'Enrolled student can read assigned class lesson');
select is((select count(*)::int from public.lessons where id='70000000-0000-4000-8000-000000000002'),0,'Student cannot read draft lesson');
select is((select count(*)::int from public.assessment_attempts where id='c0000000-0000-4000-8000-000000000001'),1,'Student can read own attempt');
select is((select count(*)::int from public.assessment_attempts where id='c0000000-0000-4000-8000-000000000002'),0,'Student cannot read another attempt');
select is((select count(*)::int from storage.objects where name='40000000-0000-4000-8000-000000000002/50000000-0000-4000-8000-000000000002/70000000-0000-4000-8000-000000000001/lesson.pdf'),1,'Enrolled student can read an attached private lesson file');
select ok(not has_schema_privilege(current_user,'private','USAGE') or not has_table_privilege(current_user,'private.assessment_answer_keys','SELECT'),'Answer key is unavailable to the student');
select throws_ok($$select * from public.get_assessment_review('c0000000-0000-4000-8000-000000000001')$$,'42501','Only the owner of a submitted attempt can view its review.','Review is blocked until submission');
select ok(not has_table_privilege(current_user,'public.assessment_attempts','UPDATE'),'Student cannot update final attempt score');
select lives_ok($$select public.save_assessment_answer('c0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001',null)$$,'Student can save an answer on their open attempt');
select is((select count(*)::int from public.submit_assessment_attempt('c0000000-0000-4000-8000-000000000001')),1,'Submission records a final result');
select is((select correct from public.get_assessment_review('c0000000-0000-4000-8000-000000000001')),true,'Owner sees correct answer feedback only after submission');
select is(public.complete_lesson('70000000-0000-4000-8000-000000000001'),true,'Lesson completion is recorded once');
select is(public.complete_lesson('70000000-0000-4000-8000-000000000001'),false,'Duplicate completion is idempotent');
reset role;

-- Student B is in a different class and cannot see Class A content or Student A's records.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}',true);
select is((select count(*)::int from public.lessons where id='70000000-0000-4000-8000-000000000001'),0,'Different-class student cannot read assigned lesson');
select is((select count(*)::int from storage.objects where name='40000000-0000-4000-8000-000000000002/50000000-0000-4000-8000-000000000002/70000000-0000-4000-8000-000000000001/lesson.pdf'),0,'Different-class student cannot read private file');
select throws_ok($$select * from public.get_assessment_review('c0000000-0000-4000-8000-000000000001')$$,'42501','Only the owner of a submitted attempt can view its review.','Student cannot review another learner attempt');
reset role;

-- Pending teacher is verified but not approved; class creation and course editing remain blocked.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}',true);
select throws_ok($$select public.create_class('Forbidden','', 'pending-code-1234')$$,'42501','Verified approved teacher required.','Pending teacher cannot create class');
select throws_ok($$select public.publish_course_version('50000000-0000-4000-8000-000000000003')$$,'42501','Publishable version and owner required.','Pending teacher cannot publish course');
select ok(not private.can_manage_course('40000000-0000-4000-8000-000000000001'),'Pending teacher cannot manage course');
select throws_ok($$insert into storage.objects(bucket_id,name) values('lesson-documents','40000000-0000-4000-8000-000000000001/50000000-0000-4000-8000-000000000003/70000000-0000-4000-8000-000000000002/blocked.pdf')$$,'42501','new row violates row-level security policy for table "objects"','Pending teacher cannot upload lesson file');
reset role;

-- Approved teacher can manage their own class, but cannot see or edit another teacher's class.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}',true);
select ok(public.create_class('Created by owner','', 'approved-code-1234') is not null,'Approved teacher can create a class');
select ok(not private.can_manage_class('30000000-0000-4000-8000-000000000002'),'Teacher cannot manage another teacher class');
with changed as (update public.classes set name='Unauthorized rename' where id='30000000-0000-4000-8000-000000000002' returning 1) select is((select count(*)::int from changed),0,'Teacher cannot update another class');
select is((select count(id)::int from public.profiles where id='10000000-0000-4000-8000-000000000002'),0,'Teacher cannot read student outside their classes');
select ok(not has_table_privilege(current_user,'public.user_roles','UPDATE'),'Teacher cannot alter roles');
select throws_ok($$select public.change_user_role('10000000-0000-4000-8000-000000000004','administrator',true,'self-grant')$$,'42501','Administrator AAL2 role required.','Teacher cannot grant self privileges');
select throws_ok($$select public.review_teacher_application('20000000-0000-4000-8000-000000000007',true,'teacher approval')$$,'42501','Administrator AAL2 role required.','Teacher cannot approve another application directly');
select throws_ok($$insert into public.classes(teacher_id,name) values('10000000-0000-4000-8000-000000000005','Spoofed owner')$$,'42501','new row violates row-level security policy for table "classes"','Teacher cannot create a class for another owner');
select lives_ok($$insert into storage.objects(bucket_id,name) values('lesson-documents','40000000-0000-4000-8000-000000000001/50000000-0000-4000-8000-000000000003/70000000-0000-4000-8000-000000000002/teacher-upload.pdf')$$,'Approved owner can upload to their draft lesson');
select lives_ok($$insert into public.lesson_attachments(lesson_id,bucket_id,object_path,content_type,mime_type,size_bytes,display_name,created_by) values('70000000-0000-4000-8000-000000000002','lesson-documents','40000000-0000-4000-8000-000000000001/50000000-0000-4000-8000-000000000003/70000000-0000-4000-8000-000000000002/teacher-upload.pdf','pdf','application/pdf',2048,'teacher-upload.pdf','10000000-0000-4000-8000-000000000004')$$,'Owner can attach validated draft file metadata');
with changed as (update storage.objects set name=name||'.renamed' where name='40000000-0000-4000-8000-000000000002/50000000-0000-4000-8000-000000000002/70000000-0000-4000-8000-000000000001/lesson.pdf' returning 1) select is((select count(*)::int from changed),0,'Teacher cannot alter an immutable published asset');
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}',true);
with changed as (update public.assessment_versions set title='Tampered published assessment' where id='90000000-0000-4000-8000-000000000001' returning 1) select is((select count(*)::int from changed),0,'Owner cannot modify a published assessment version pinned by an attempt');
with changed as (update public.assessment_questions set prompt='Tampered question' where id='a0000000-0000-4000-8000-000000000001' returning 1) select is((select count(*)::int from changed),0,'Owner cannot modify question content for a published version');
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000005","role":"authenticated","aal":"aal1"}',true);
select throws_ok($$select public.remove_class_student('d0000000-0000-4000-8000-000000000001')$$,'42501','Active enrollment for your class required.','Teacher cannot remove a student from another class');
select throws_ok($$insert into storage.objects(bucket_id,name) values('lesson-documents','40000000-0000-4000-8000-000000000001/50000000-0000-4000-8000-000000000003/70000000-0000-4000-8000-000000000002/other-teacher.pdf')$$,'42501','new row violates row-level security policy for table "objects"','Other teacher cannot upload to another owner draft');
with changed as (update storage.objects set name=name||'.renamed' where name='40000000-0000-4000-8000-000000000001/50000000-0000-4000-8000-000000000003/70000000-0000-4000-8000-000000000002/teacher-upload.pdf' returning 1) select is((select count(*)::int from changed),0,'Other teacher cannot modify owner draft file');
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}',true);
select throws_ok($$insert into storage.objects(bucket_id,name) values('lesson-documents','40000000-0000-4000-8000-000000000002/50000000-0000-4000-8000-000000000002/70000000-0000-4000-8000-000000000001/student-upload.pdf')$$,'42501','new row violates row-level security policy for table "objects"','Student cannot upload teaching content');
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}',true);
select lives_ok($$select public.submit_course_version_for_review('50000000-0000-4000-8000-000000000003')$$,'Approved teacher can submit public draft for review');
select throws_ok($$select public.set_assessment_answer_key('a0000000-0000-4000-8000-000000000003','b0000000-0000-4000-8000-000000000005','{}','Edit during review')$$,'42501','Draft question in an assessment you own required.','Course owner cannot change an answer key after course submission');
with changed as (update public.assessment_questions set prompt='Changed during review' where id='a0000000-0000-4000-8000-000000000003' returning 1) select is((select count(*)::int from changed),0,'Course owner cannot change a question after course submission');
with changed as (update public.assessment_options set option_text='Changed during review' where id='b0000000-0000-4000-8000-000000000005' returning 1) select is((select count(*)::int from changed),0,'Course owner cannot change options after course submission');
select lives_ok($$select public.remove_class_student('d0000000-0000-4000-8000-000000000001')$$,'Teacher can remove a learner from their class');
select lives_ok($$select public.archive_class('30000000-0000-4000-8000-000000000001')$$,'Teacher can archive their class');
reset role;
select is((select count(*)::int from public.class_enrollments where id='d0000000-0000-4000-8000-000000000001' and status='removed'),1,'Removal retains the enrollment record');
select is((select count(*)::int from public.lesson_completions where student_id='10000000-0000-4000-8000-000000000001' and lesson_id='70000000-0000-4000-8000-000000000001'),1,'Class removal retains lesson completion');
select is((select completed_lessons from public.student_progress where student_id='10000000-0000-4000-8000-000000000001' and course_version_id='50000000-0000-4000-8000-000000000002'),1,'Class removal retains progress summary');
select is((select count(*)::int from public.student_activity_logs where student_id='10000000-0000-4000-8000-000000000001' and activity_type='lesson_completed'),1,'Class removal retains activity history');
select is((select count(*)::int from public.classes where id='30000000-0000-4000-8000-000000000001' and archived_at is not null),1,'Class archiving retains the class row');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}',true);
select is((select count(*)::int from public.lessons where id='70000000-0000-4000-8000-000000000001'),0,'Removed learner no longer reads class content');
select is((select count(*)::int from storage.objects where name='40000000-0000-4000-8000-000000000002/50000000-0000-4000-8000-000000000002/70000000-0000-4000-8000-000000000001/lesson.pdf'),0,'Removed learner no longer reads class files');
select throws_ok($$select * from public.get_assessment_review('c0000000-0000-4000-8000-000000000002')$$,'42501','Only the owner of a submitted attempt can view its review.','Learner cannot review another submitted attempt');
reset role;

-- Assessment answer-key authorization and publication validation.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}',true);
select throws_ok($$select public.set_assessment_answer_key('a0000000-0000-4000-8000-000000000002','b0000000-0000-4000-8000-000000000003','{}','Student attempt')$$,'42501','Draft question in an assessment you own required.','Student cannot set an assessment answer key');
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}',true);
select throws_ok($$select public.set_assessment_answer_key('a0000000-0000-4000-8000-000000000002','b0000000-0000-4000-8000-000000000003','{}','Pending teacher attempt')$$,'42501','Draft question in an assessment you own required.','Pending teacher cannot set an answer key');
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000005","role":"authenticated","aal":"aal1"}',true);
select throws_ok($$select public.set_assessment_answer_key('a0000000-0000-4000-8000-000000000002','b0000000-0000-4000-8000-000000000003','{}','Non-owner attempt')$$,'42501','Draft question in an assessment you own required.','Approved non-owner cannot set an answer key');
select throws_ok($$select public.publish_assessment_version('90000000-0000-4000-8000-000000000003')$$,'42501','Draft assessment for a course you own required.','Approved non-owner cannot publish another teacher assessment');
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal1"}',true);
select throws_ok($$select public.set_assessment_answer_key('a0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001','{}','Published key edit attempt')$$,'42501','Draft question in an assessment you own required.','Owner cannot change a published assessment answer key');
select throws_ok($$select public.publish_assessment_version('90000000-0000-4000-8000-000000000002')$$,'23514','Assessment needs questions.','Publishing an assessment without questions is rejected');
select throws_ok($$select public.publish_assessment_version('90000000-0000-4000-8000-000000000003')$$,'23514','Every question needs a valid answer key and valid choices.','Publishing a choice question without a valid answer key is rejected');
select lives_ok($$select public.set_assessment_answer_key('a0000000-0000-4000-8000-000000000002','b0000000-0000-4000-8000-000000000003','{}','Owner draft answer')$$,'Approved course owner can set a draft assessment answer key');
with changed as (update public.assessment_versions set title='Submitted tamper' where id='90000000-0000-4000-8000-000000000006' returning 1) select is((select count(*)::int from changed),0,'Owner cannot edit assessment metadata under a submitted course');
with changed as (update public.assessment_questions set prompt='Submitted tamper' where id='a0000000-0000-4000-8000-000000000005' returning 1) select is((select count(*)::int from changed),0,'Owner cannot edit questions under a submitted course');
with changed as (update public.assessment_options set option_text='Submitted tamper' where id='b0000000-0000-4000-8000-000000000009' returning 1) select is((select count(*)::int from changed),0,'Owner cannot edit options under a submitted course');
select throws_ok($$select public.set_assessment_answer_key('a0000000-0000-4000-8000-000000000005','b0000000-0000-4000-8000-000000000009','{}','Submitted key tamper')$$,'42501','Draft question in an assessment you own required.','Owner cannot edit answer keys under a submitted course');
with changed as (update public.assessment_versions set title='Approved tamper' where id='90000000-0000-4000-8000-000000000007' returning 1) select is((select count(*)::int from changed),0,'Owner cannot edit assessment metadata under an approved course');
with changed as (update public.assessment_questions set prompt='Approved tamper' where id='a0000000-0000-4000-8000-000000000006' returning 1) select is((select count(*)::int from changed),0,'Owner cannot edit questions under an approved course');
with changed as (update public.assessment_options set option_text='Approved tamper' where id='b0000000-0000-4000-8000-000000000011' returning 1) select is((select count(*)::int from changed),0,'Owner cannot edit options under an approved course');
select throws_ok($$select public.set_assessment_answer_key('a0000000-0000-4000-8000-000000000006','b0000000-0000-4000-8000-000000000011','{}','Approved key tamper')$$,'42501','Draft question in an assessment you own required.','Owner cannot edit answer keys under an approved course');
with changed as (update public.assessment_versions set title='Rejected tamper' where id='90000000-0000-4000-8000-000000000008' returning 1) select is((select count(*)::int from changed),0,'Owner cannot edit assessment metadata under a rejected course');
with changed as (update public.assessment_questions set prompt='Rejected tamper' where id='a0000000-0000-4000-8000-000000000007' returning 1) select is((select count(*)::int from changed),0,'Owner cannot edit questions under a rejected course');
with changed as (update public.assessment_options set option_text='Rejected tamper' where id='b0000000-0000-4000-8000-000000000013' returning 1) select is((select count(*)::int from changed),0,'Owner cannot edit options under a rejected course');
select throws_ok($$select public.set_assessment_answer_key('a0000000-0000-4000-8000-000000000007','b0000000-0000-4000-8000-000000000013','{}','Rejected key tamper')$$,'42501','Draft question in an assessment you own required.','Owner cannot edit answer keys under a rejected course');
with changed as (update public.assessment_versions set title='Retired tamper' where id='90000000-0000-4000-8000-000000000009' returning 1) select is((select count(*)::int from changed),0,'Owner cannot edit assessment metadata under a retired course');
with changed as (update public.assessment_questions set prompt='Retired tamper' where id='a0000000-0000-4000-8000-000000000008' returning 1) select is((select count(*)::int from changed),0,'Owner cannot edit questions under a retired course');
with changed as (update public.assessment_options set option_text='Retired tamper' where id='b0000000-0000-4000-8000-000000000015' returning 1) select is((select count(*)::int from changed),0,'Owner cannot edit options under a retired course');
select throws_ok($$select public.set_assessment_answer_key('a0000000-0000-4000-8000-000000000008','b0000000-0000-4000-8000-000000000015','{}','Retired key tamper')$$,'42501','Draft question in an assessment you own required.','Owner cannot edit answer keys under a retired course');
select lives_ok($$insert into public.assessments(id,course_id,course_version_id,created_by) values('80000000-0000-4000-8000-000000000009','40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000004')$$,'Owner can create a distinct assessment under a published course');
select lives_ok($$insert into public.assessment_versions(id,assessment_id,version_number,title,status) values('90000000-0000-4000-8000-000000000010','80000000-0000-4000-8000-000000000009',1,'New published-course draft','draft')$$,'Owner can create its first draft assessment version');
select lives_ok($$insert into public.assessment_questions(id,assessment_version_id,question_type,prompt,position) values('a0000000-0000-4000-8000-000000000009','90000000-0000-4000-8000-000000000010','multiple_choice','New assessment question?',1)$$,'Owner can add a question to the new draft');
select lives_ok($$insert into public.assessment_options(id,question_id,option_text,position) values('b0000000-0000-4000-8000-000000000017','a0000000-0000-4000-8000-000000000009','New correct choice',1),('b0000000-0000-4000-8000-000000000018','a0000000-0000-4000-8000-000000000009','New distractor',2)$$,'Owner can add choices to the new draft question');
select lives_ok($$select public.set_assessment_answer_key('a0000000-0000-4000-8000-000000000009','b0000000-0000-4000-8000-000000000017','{}','New assessment answer key')$$,'Owner can set the new draft answer key');
reset role;

-- Admin approval is denied at AAL1 and allowed only at AAL2. It records the teacher role.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000006","role":"authenticated","aal":"aal1"}',true);
select throws_ok($$select public.review_teacher_application('20000000-0000-4000-8000-000000000003',true,'')$$,'42501','Administrator AAL2 role required.','Admin action denied without AAL2');
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000006","role":"authenticated","aal":"aal2"}',true);
select lives_ok($$select public.review_teacher_application('20000000-0000-4000-8000-000000000003',true,'Approved in isolated test')$$,'AAL2 administrator can approve teacher');
select throws_ok($$select public.review_teacher_application('20000000-0000-4000-8000-000000000003',true,'Duplicate approval')$$,'22023','Pending application required.','Duplicate teacher approval is rejected');
select lives_ok($$select public.review_teacher_application('20000000-0000-4000-8000-000000000007',false,'Rejected in isolated test')$$,'AAL2 administrator can reject teacher application');
select lives_ok($$select public.review_course_version('50000000-0000-4000-8000-000000000003',false,'Rejected in isolated test')$$,'AAL2 administrator can review and reject public content');
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}',true);
select lives_ok($$select public.resubmit_teacher_application('Advanced Mathematics','Updated professional training credentials for resubmission')$$,'Applicant can edit and resubmit their rejected application');
select is((select count(*)::int from public.teacher_applications where id='20000000-0000-4000-8000-000000000007' and status='pending' and subject_area='Advanced Mathematics' and qualifications='Updated professional training credentials for resubmission' and decided_by is null and decided_at is null and decision_note is null),1,'Resubmission reopens the same application and clears the old decision');
select throws_ok($$select public.resubmit_teacher_application('Mathematics','Second submission attempt')$$,'22023','Rejected teacher application required.','Applicant cannot resubmit while the application is pending');
reset role;
select is((select count(*)::int from public.user_roles where user_id='10000000-0000-4000-8000-000000000003' and role='teacher' and revoked_at is null),1,'Approval grants active teacher role');
select is((select count(*)::int from public.audit_logs where target_id='20000000-0000-4000-8000-000000000007' and action='teacher_application.rejected'),1,'Rejected application decision is retained in the audit log');
select is((select count(*)::int from public.course_versions where id='50000000-0000-4000-8000-000000000003' and status='rejected'),1,'Content review decision changes draft workflow state');
select is((select count(*)::int from public.audit_logs where target_id='20000000-0000-4000-8000-000000000003' and action='teacher_application.approved'),1,'Approval is written to audit log');

-- AAL2 alone is insufficient after the account is disabled; the server-side helper revokes admin access.
update public.profiles set disabled_at=now() where id='10000000-0000-4000-8000-000000000006';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000006","role":"authenticated","aal":"aal2"}',true);
select ok(not private.is_admin(),'Disabled administrator no longer has admin authorization');
select throws_ok($$select public.review_teacher_application('20000000-0000-4000-8000-000000000003',false,'disabled attempt')$$,'42501','Administrator AAL2 role required.','Disabled administrator RPC is rejected');
select is((select disabled_at is not null from public.profiles where id='10000000-0000-4000-8000-000000000006'),true,'Authenticated account can read its disabled marker');
reset role;

select * from finish();
rollback;
