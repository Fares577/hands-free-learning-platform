
-- Development-only catalog seed copied from src/data/demoData.ts.
-- It creates no auth users, student records, admin accounts, or real-person profile data.
-- Seeded course/assessment versions intentionally remain drafts until a real review workflow approves them.
insert into public.courses(id,source_key,slug,scope,owner_teacher_id)
values
  (md5('course:programming-basics')::uuid,'programming-basics','programming-basics','public',null),
  (md5('course:mathematics')::uuid,'mathematics','mathematics','public',null),
  (md5('course:computer-skills')::uuid,'computer-skills','computer-skills','public',null)
on conflict(source_key) do nothing;

insert into public.course_versions(id,course_id,source_key,version_number,title,description,icon_key,status)
values
  (md5('course-version:programming-basics:1')::uuid,md5('course:programming-basics')::uuid,'programming-basics:v1',1,'أساسيات البرمجة','ابدئي التفكير المنطقي واكتبي برامج بسيطة باستخدام لغة بايثون.','keyboard','draft'),
  (md5('course-version:mathematics:1')::uuid,md5('course:mathematics')::uuid,'mathematics:v1',1,'الرياضيات: المعادلات والدوال','تدربي على المعادلات الخطية وتمثيل العلاقات بين الأعداد.','sigma','draft'),
  (md5('course-version:computer-skills:1')::uuid,md5('course:computer-skills')::uuid,'computer-skills:v1',1,'مهارات الحاسب والإنترنت','تعرّفي إلى مكونات الحاسوب ومهارات البحث الرقمي الآمن.','computer','draft')
on conflict(source_key) do nothing;

insert into public.course_modules(id,source_key,course_id,course_version_id,title,description,position)
values
  (md5('module:programming-u1')::uuid,'programming-u1',md5('course:programming-basics')::uuid,md5('course-version:programming-basics:1')::uuid,'مدخل إلى البرمجة','ما البرنامج؟ وكيف نحول الفكرة إلى خطوات واضحة؟',1),
  (md5('module:programming-u2')::uuid,'programming-u2',md5('course:programming-basics')::uuid,md5('course-version:programming-basics:1')::uuid,'التكرار والاختيار','تنفيذ خطوات متكررة واتخاذ قرار.',2),
  (md5('module:math-u1')::uuid,'math-u1',md5('course:mathematics')::uuid,md5('course-version:mathematics:1')::uuid,'المعادلات الخطية','حل المعادلة مع الحفاظ على التوازن بين الطرفين.',1),
  (md5('module:math-u2')::uuid,'math-u2',md5('course:mathematics')::uuid,md5('course-version:mathematics:1')::uuid,'الدوال والتمثيل','قراءة القواعد والجداول والتمثيلات البسيطة.',2),
  (md5('module:computer-u1')::uuid,'computer-u1',md5('course:computer-skills')::uuid,md5('course-version:computer-skills:1')::uuid,'مكونات الحاسوب','التعرف إلى العتاد والبرمجيات وأدوارهما.',1),
  (md5('module:computer-u2')::uuid,'computer-u2',md5('course:computer-skills')::uuid,md5('course-version:computer-skills:1')::uuid,'البحث الرقمي الآمن','اختيار المصادر وحماية الخصوصية.',2)
on conflict(source_key) do nothing;

insert into public.lessons(id,source_key,course_id,course_version_id,module_id,title,description,duration_minutes,content_type,lesson_mode,position)
values
  (md5('lesson:programming-l1')::uuid,'programming-l1',md5('course:programming-basics')::uuid,md5('course-version:programming-basics:1')::uuid,md5('module:programming-u1')::uuid,'ما البرمجة؟','فهم التعليمات والخوارزميات.',8,'text','reading',1),
  (md5('lesson:programming-l2')::uuid,'programming-l2',md5('course:programming-basics')::uuid,md5('course-version:programming-basics:1')::uuid,md5('module:programming-u1')::uuid,'المتغيرات والبيانات','تخزين القيم واستخدامها في البرنامج.',10,'text','practice',2),
  (md5('lesson:programming-l3')::uuid,'programming-l3',md5('course:programming-basics')::uuid,md5('course-version:programming-basics:1')::uuid,md5('module:programming-u2')::uuid,'الشروط واتخاذ القرار','استخدام الشرط لاختيار مسار التنفيذ.',9,'text','reading',1),
  (md5('lesson:programming-l4')::uuid,'programming-l4',md5('course:programming-basics')::uuid,md5('course-version:programming-basics:1')::uuid,md5('module:programming-u2')::uuid,'الحلقات التكرارية','تكرار عمل محدد دون كتابة الخطوة مرات كثيرة.',11,'text','video_summary',2),
  (md5('lesson:math-l1')::uuid,'math-l1',md5('course:mathematics')::uuid,md5('course-version:mathematics:1')::uuid,md5('module:math-u1')::uuid,'مفهوم المعادلة','طرفان متساويان وقيمة مجهولة.',8,'text','reading',1),
  (md5('lesson:math-l2')::uuid,'math-l2',md5('course:mathematics')::uuid,md5('course-version:mathematics:1')::uuid,md5('module:math-u1')::uuid,'حل معادلة بخطوة واحدة','عزل المجهول باستخدام العملية العكسية.',10,'text','practice',2),
  (md5('lesson:math-l3')::uuid,'math-l3',md5('course:mathematics')::uuid,md5('course-version:mathematics:1')::uuid,md5('module:math-u2')::uuid,'ما الدالة؟','قاعدة تربط كل مدخل بمخرج واحد.',9,'text','reading',1),
  (md5('lesson:math-l4')::uuid,'math-l4',md5('course:mathematics')::uuid,md5('course-version:mathematics:1')::uuid,md5('module:math-u2')::uuid,'قراءة الرسم البياني','تحديد النقاط والعلاقة بين المحورين.',12,'text','video_summary',2),
  (md5('lesson:computer-l1')::uuid,'computer-l1',md5('course:computer-skills')::uuid,md5('course-version:computer-skills:1')::uuid,md5('module:computer-u1')::uuid,'العتاد والبرمجيات','الفرق بين الأجزاء المادية والبرامج.',7,'text','reading',1),
  (md5('lesson:computer-l2')::uuid,'computer-l2',md5('course:computer-skills')::uuid,md5('course-version:computer-skills:1')::uuid,md5('module:computer-u1')::uuid,'الملفات والمجلدات','تنظيم الملفات والعثور عليها.',9,'text','practice',2),
  (md5('lesson:computer-l3')::uuid,'computer-l3',md5('course:computer-skills')::uuid,md5('course-version:computer-skills:1')::uuid,md5('module:computer-u2')::uuid,'البحث وتقييم المصدر','التحقق من موثوقية المعلومات.',10,'text','reading',1),
  (md5('lesson:computer-l4')::uuid,'computer-l4',md5('course:computer-skills')::uuid,md5('course-version:computer-skills:1')::uuid,md5('module:computer-u2')::uuid,'الخصوصية وكلمات المرور','حماية الحسابات والمعلومات الشخصية.',8,'text','video_summary',2)
on conflict(source_key) do nothing;

insert into public.lesson_contents(id,lesson_id,block_position,content_type,body)
values
  (md5('content:programming-l1')::uuid,md5('lesson:programming-l1')::uuid,1,'text',$body$البرمجة هي كتابة تعليمات مرتبة ليقوم الحاسوب بمهمة محددة. الحاسوب ينفذ التعليمات بدقة، لذلك نحتاج إلى خطوات واضحة.
الخوارزمية وصف للحل خطوة بخطوة. مثال إعداد كوب شاي: أحضر الماء، سخّنه، ضع الشاي، ثم اسكبه. يمكن كتابة هذا الحل بلغة يفهمها الحاسوب.$body$),
  (md5('content:programming-l2')::uuid,md5('lesson:programming-l2')::uuid,1,'text',$body$المتغير اسم يشير إلى قيمة نريد استخدامها لاحقًا. في بايثون نكتب: الاسم = "مريم" أو العمر = 15.
النصوص تكتب بين علامتي اقتباس، أما الأعداد فيمكن استخدامها في العمليات الحسابية مباشرة. اختر أسماء تصف محتوى المتغير لتصبح الشيفرة سهلة القراءة.$body$),
  (md5('content:programming-l3')::uuid,md5('lesson:programming-l3')::uuid,1,'text',$body$يسمح الشرط للبرنامج باتخاذ قرار. مثلًا: إذا كانت الدرجة 50 أو أكثر، اعرض كلمة «ناجح»، وإلا اعرض «حاول مرة أخرى».
في بايثون تبدأ جملة الشرط بكلمة if، ويحدد الإزاحة أي التعليمات تنتمي إلى الشرط.$body$),
  (md5('content:programming-l4')::uuid,md5('lesson:programming-l4')::uuid,1,'text',$body$تكرر الحلقة مجموعة تعليمات. حلقة for مناسبة عندما نعرف عدد مرات التكرار أو نمر على عناصر قائمة.
مثال: for رقم in range(3): يكرر الأوامر التابعة لها ثلاث مرات. احرص على تغيير قيمة التكرار أو استخدام نهاية واضحة لتجنب حلقة لا تنتهي.$body$),
  (md5('content:math-l1')::uuid,md5('lesson:math-l1')::uuid,1,'text',$body$المعادلة جملة رياضية تحتوي على علامة المساواة. تمثل العلامة توازنًا بين طرفين، وأي عملية نجريها على طرف يجب أن نجريها على الطرف الآخر.
في المعادلة س + 4 = 9، نبحث عن قيمة س التي تجعل الطرفين متساويين. نطرح 4 من الطرفين فنحصل على س = 5.$body$),
  (md5('content:math-l2')::uuid,md5('lesson:math-l2')::uuid,1,'text',$body$لحل س − 3 = 8 نضيف 3 إلى الطرفين، فتكون س = 11. ولحل 4س = 20 نقسم الطرفين على 4، فتكون س = 5.
التحقق مهم: عوّض بالإجابة في المعادلة الأصلية. إذا تساوى الطرفان فالحل صحيح.$body$),
  (md5('content:math-l3')::uuid,md5('lesson:math-l3')::uuid,1,'text',$body$الدالة قاعدة تحول المدخل إلى مخرج. إذا كانت القاعدة ص = 2س، فإن المدخل 3 ينتج المخرج 6.
يمكن عرض الدالة بجدول قيم أو أزواج مرتبة أو رسم بياني. كل تمثيل يصف العلاقة نفسها بطريقة مختلفة.$body$),
  (md5('content:math-l4')::uuid,md5('lesson:math-l4')::uuid,1,'text',$body$المحور الأفقي يمثل عادة قيمة المدخل، والرأسي قيمة المخرج. النقطة (2، 5) تعني أن قيمة ص تساوي 5 عندما س تساوي 2.
ابدأ بقراءة عنوان الرسم ومقياس المحاور، ثم اتبع الخط أو النقاط. لا تفترض أن المسافات تمثل وحدة واحدة قبل فحص التدريج.$body$),
  (md5('content:computer-l1')::uuid,md5('lesson:computer-l1')::uuid,1,'text',$body$العتاد هو الأجزاء التي يمكن لمسها، مثل الشاشة ولوحة المفاتيح ووحدة المعالجة. البرمجيات هي البرامج والتعليمات التي تعمل على هذه الأجزاء.
يحتاج الحاسوب إلى الاثنين معًا: العتاد ينفذ العمل، والبرمجيات تخبره بما يجب فعله.$body$),
  (md5('content:computer-l2')::uuid,md5('lesson:computer-l2')::uuid,1,'text',$body$الملف يحمل محتوى مثل مستند أو صورة، والمجلد يساعد على تجميع الملفات المرتبطة. استخدم أسماء واضحة ومجلدات مرتبة.
احفظ نسخة احتياطية من الملفات المهمة في مكان موثوق، وتحقق من اسم الملف وموقعه قبل المشاركة.$body$),
  (md5('content:computer-l3')::uuid,md5('lesson:computer-l3')::uuid,1,'text',$body$استخدم كلمات محددة في البحث، ثم قارن المعلومة بين مصادر موثوقة. تحقق من اسم الكاتب وتاريخ النشر والجهة التي أصدرت المحتوى.
قد تظهر نتائج كثيرة، لكن ترتيبها لا يضمن صحتها. ابحث عن دليل أو مرجع يدعم الادعاء قبل استخدامه.$body$),
  (md5('content:computer-l4')::uuid,md5('lesson:computer-l4')::uuid,1,'text',$body$لا تشارك كلمة المرور أو بياناتك الشخصية في مواقع غير موثوقة. استخدم كلمة مرور طويلة وفريدة لكل حساب، وفعل التحقق بخطوتين عند توفره.
افحص عنوان الموقع قبل إدخال بياناتك، وتجنب فتح الروابط المجهولة. اطلب المساعدة من شخص موثوق عند الشك.$body$)
on conflict(id) do nothing;

insert into public.assessments(id,source_key,course_id,course_version_id)
values
  (md5('assessment:programming-checkpoint')::uuid,'programming-checkpoint',md5('course:programming-basics')::uuid,md5('course-version:programming-basics:1')::uuid),
  (md5('assessment:math-checkpoint')::uuid,'math-checkpoint',md5('course:mathematics')::uuid,md5('course-version:mathematics:1')::uuid),
  (md5('assessment:computer-checkpoint')::uuid,'computer-checkpoint',md5('course:computer-skills')::uuid,md5('course-version:computer-skills:1')::uuid)
on conflict(source_key) do nothing;
insert into public.assessment_versions(id,assessment_id,source_key,version_number,title,description,duration_minutes,status)
values
  (md5('assessment-version:programming-checkpoint:1')::uuid,md5('assessment:programming-checkpoint')::uuid,'programming-checkpoint:v1',1,'اختبار أساسيات البرمجة','ثلاثة أسئلة قصيرة عن الخوارزميات والمتغيرات والشروط.',10,'draft'),
  (md5('assessment-version:math-checkpoint:1')::uuid,md5('assessment:math-checkpoint')::uuid,'math-checkpoint:v1',1,'اختبار المعادلات والدوال','اختبري فهمك للمساواة والدوال والرسم البياني.',12,'draft'),
  (md5('assessment-version:computer-checkpoint:1')::uuid,md5('assessment:computer-checkpoint')::uuid,'computer-checkpoint:v1',1,'اختبار مهارات الحاسب','أسئلة عن الملفات والمصادر والخصوصية.',10,'draft')
on conflict(source_key) do nothing;

insert into public.assessment_questions(id,source_key,assessment_version_id,question_type,prompt,points,position)
values
  (md5('question:prog-q1')::uuid,'prog-q1',md5('assessment-version:programming-checkpoint:1')::uuid,'multiple_choice','ما المقصود بالخوارزمية؟',1,1),
  (md5('question:prog-q2')::uuid,'prog-q2',md5('assessment-version:programming-checkpoint:1')::uuid,'true_false','المتغير يساعد على تخزين قيمة لاستخدامها لاحقًا.',1,2),
  (md5('question:prog-q3')::uuid,'prog-q3',md5('assessment-version:programming-checkpoint:1')::uuid,'short_answer','ما الكلمة المستخدمة لبدء شرط في بايثون؟',1,3),
  (md5('question:math-q1')::uuid,'math-q1',md5('assessment-version:math-checkpoint:1')::uuid,'multiple_choice','حل المعادلة س + 4 = 9 هو:',1,1),
  (md5('question:math-q2')::uuid,'math-q2',md5('assessment-version:math-checkpoint:1')::uuid,'true_false','إذا أجرينا عملية على طرف المعادلة، نطبقها على الطرف الآخر أيضًا.',1,2),
  (md5('question:math-q3')::uuid,'math-q3',md5('assessment-version:math-checkpoint:1')::uuid,'short_answer','إذا كانت ص = 2س، فما قيمة ص عندما س = 3؟',1,3),
  (md5('question:computer-q1')::uuid,'computer-q1',md5('assessment-version:computer-checkpoint:1')::uuid,'multiple_choice','أي مما يلي يعد من العتاد؟',1,1),
  (md5('question:computer-q2')::uuid,'computer-q2',md5('assessment-version:computer-checkpoint:1')::uuid,'true_false','ترتيب نتيجة البحث يضمن أن المعلومة صحيحة.',1,2),
  (md5('question:computer-q3')::uuid,'computer-q3',md5('assessment-version:computer-checkpoint:1')::uuid,'short_answer','اذكر كلمة واحدة تصف كلمة مرور جيدة: طويلة أو قصيرة؟',1,3)
on conflict(source_key) do nothing;

insert into public.assessment_options(id,source_key,question_id,option_text,position)
values
  (md5('option:prog-q1-a')::uuid,'prog-q1-a',md5('question:prog-q1')::uuid,'برنامج مكتوب بلغة واحدة فقط',1),
  (md5('option:prog-q1-b')::uuid,'prog-q1-b',md5('question:prog-q1')::uuid,'خطوات مرتبة لحل مشكلة',2),
  (md5('option:prog-q1-c')::uuid,'prog-q1-c',md5('question:prog-q1')::uuid,'قطعة من عتاد الحاسوب',3),
  (md5('option:prog-q2-true')::uuid,'prog-q2-true',md5('question:prog-q2')::uuid,'صحيح',1),
  (md5('option:prog-q2-false')::uuid,'prog-q2-false',md5('question:prog-q2')::uuid,'خطأ',2),
  (md5('option:math-q1-a')::uuid,'math-q1-a',md5('question:math-q1')::uuid,'5',1),
  (md5('option:math-q1-b')::uuid,'math-q1-b',md5('question:math-q1')::uuid,'13',2),
  (md5('option:math-q1-c')::uuid,'math-q1-c',md5('question:math-q1')::uuid,'4',3),
  (md5('option:math-q2-true')::uuid,'math-q2-true',md5('question:math-q2')::uuid,'صحيح',1),
  (md5('option:math-q2-false')::uuid,'math-q2-false',md5('question:math-q2')::uuid,'خطأ',2),
  (md5('option:computer-q1-a')::uuid,'computer-q1-a',md5('question:computer-q1')::uuid,'محرر النصوص',1),
  (md5('option:computer-q1-b')::uuid,'computer-q1-b',md5('question:computer-q1')::uuid,'نظام التشغيل',2),
  (md5('option:computer-q1-c')::uuid,'computer-q1-c',md5('question:computer-q1')::uuid,'لوحة المفاتيح',3),
  (md5('option:computer-q2-true')::uuid,'computer-q2-true',md5('question:computer-q2')::uuid,'صحيح',1),
  (md5('option:computer-q2-false')::uuid,'computer-q2-false',md5('question:computer-q2')::uuid,'خطأ',2)
on conflict(source_key) do nothing;

insert into private.assessment_answer_keys(question_id,correct_option_id,acceptable_text_answers,explanation)
values
  (md5('question:prog-q1')::uuid,md5('option:prog-q1-b')::uuid,'{}','الخوارزمية خطوات مرتبة لحل مشكلة.'),
  (md5('question:prog-q2')::uuid,md5('option:prog-q2-true')::uuid,'{}','المتغير اسم مرتبط بقيمة يمكن للبرنامج الرجوع إليها.'),
  (md5('question:prog-q3')::uuid,null,array['if'],'تبدأ جملة الشرط في بايثون بالكلمة if.'),
  (md5('question:math-q1')::uuid,md5('option:math-q1-a')::uuid,'{}','بطرح 4 من الطرفين تكون س = 5.'),
  (md5('question:math-q2')::uuid,md5('option:math-q2-true')::uuid,'{}','ذلك يحافظ على توازن طرفي المعادلة.'),
  (md5('question:math-q3')::uuid,null,array['6'],'نعوض 3 عن س: 2 × 3 = 6.'),
  (md5('question:computer-q1')::uuid,md5('option:computer-q1-c')::uuid,'{}','لوحة المفاتيح جزء مادي من الحاسوب.'),
  (md5('question:computer-q2')::uuid,md5('option:computer-q2-false')::uuid,'{}','ينبغي تقييم المصدر والتحقق من المعلومة.'),
  (md5('question:computer-q3')::uuid,null,array['طويلة'],'كلمة المرور الطويلة والفريدة أصعب في التخمين عادة.')
on conflict(question_id) do nothing;

