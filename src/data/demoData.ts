import type { DemoCourse, DemoExam } from '../education/types'

export const DEMO_COURSES: readonly DemoCourse[] = [
  {
    id: 'programming-basics', title: 'أساسيات البرمجة', teacher: 'أ. نورة حسن', icon: '⌨', status: 'قيد الدراسة',
    description: 'ابدئي التفكير المنطقي واكتبي برامج بسيطة باستخدام لغة بايثون.', examIds: ['programming-checkpoint'],
    units: [
      { id: 'programming-u1', title: 'مدخل إلى البرمجة', description: 'ما البرنامج؟ وكيف نحول الفكرة إلى خطوات واضحة؟', lessons: [
        { id: 'programming-l1', title: 'ما البرمجة؟', description: 'فهم التعليمات والخوارزميات.', durationMinutes: 8, contentType: 'reading', content: ['البرمجة هي كتابة تعليمات مرتبة ليقوم الحاسوب بمهمة محددة. الحاسوب ينفذ التعليمات بدقة، لذلك نحتاج إلى خطوات واضحة.', 'الخوارزمية وصف للحل خطوة بخطوة. مثال إعداد كوب شاي: أحضر الماء، سخّنه، ضع الشاي، ثم اسكبه. يمكن كتابة هذا الحل بلغة يفهمها الحاسوب.'] },
        { id: 'programming-l2', title: 'المتغيرات والبيانات', description: 'تخزين القيم واستخدامها في البرنامج.', durationMinutes: 10, contentType: 'practice', content: ['المتغير اسم يشير إلى قيمة نريد استخدامها لاحقًا. في بايثون نكتب: `الاسم = "مريم"` أو `العمر = 15`.', 'النصوص تكتب بين علامتي اقتباس، أما الأعداد فيمكن استخدامها في العمليات الحسابية مباشرة. اختر أسماء تصف محتوى المتغير لتصبح الشيفرة سهلة القراءة.'] },
      ] },
      { id: 'programming-u2', title: 'التكرار والاختيار', description: 'تنفيذ خطوات متكررة واتخاذ قرار.', lessons: [
        { id: 'programming-l3', title: 'الشروط واتخاذ القرار', description: 'استخدام الشرط لاختيار مسار التنفيذ.', durationMinutes: 9, contentType: 'reading', content: ['يسمح الشرط للبرنامج باتخاذ قرار. مثلًا: إذا كانت الدرجة 50 أو أكثر، اعرض كلمة «ناجح»، وإلا اعرض «حاول مرة أخرى».', 'في بايثون تبدأ جملة الشرط بكلمة `if`، ويحدد الإزاحة أي التعليمات تنتمي إلى الشرط.'] },
        { id: 'programming-l4', title: 'الحلقات التكرارية', description: 'تكرار عمل محدد دون كتابة الخطوة مرات كثيرة.', durationMinutes: 11, contentType: 'video-summary', content: ['تكرر الحلقة مجموعة تعليمات. حلقة `for` مناسبة عندما نعرف عدد مرات التكرار أو نمر على عناصر قائمة.', 'مثال: `for رقم in range(3):` يكرر الأوامر التابعة لها ثلاث مرات. احرص على تغيير قيمة التكرار أو استخدام نهاية واضحة لتجنب حلقة لا تنتهي.'] },
      ] },
    ],
  },
  {
    id: 'mathematics', title: 'الرياضيات: المعادلات والدوال', teacher: 'أ. أحمد علي', icon: '∑', status: 'متاح',
    description: 'تدربي على المعادلات الخطية وتمثيل العلاقات بين الأعداد.', examIds: ['math-checkpoint'],
    units: [
      { id: 'math-u1', title: 'المعادلات الخطية', description: 'حل المعادلة مع الحفاظ على التوازن بين الطرفين.', lessons: [
        { id: 'math-l1', title: 'مفهوم المعادلة', description: 'طرفان متساويان وقيمة مجهولة.', durationMinutes: 8, contentType: 'reading', content: ['المعادلة جملة رياضية تحتوي على علامة المساواة. تمثل العلامة توازنًا بين طرفين، وأي عملية نجريها على طرف يجب أن نجريها على الطرف الآخر.', 'في المعادلة س + 4 = 9، نبحث عن قيمة س التي تجعل الطرفين متساويين. نطرح 4 من الطرفين فنحصل على س = 5.'] },
        { id: 'math-l2', title: 'حل معادلة بخطوة واحدة', description: 'عزل المجهول باستخدام العملية العكسية.', durationMinutes: 10, contentType: 'practice', content: ['لحل س − 3 = 8 نضيف 3 إلى الطرفين، فتكون س = 11. ولحل 4س = 20 نقسم الطرفين على 4، فتكون س = 5.', 'التحقق مهم: عوّض بالإجابة في المعادلة الأصلية. إذا تساوى الطرفان فالحل صحيح.'] },
      ] },
      { id: 'math-u2', title: 'الدوال والتمثيل', description: 'قراءة القواعد والجداول والتمثيلات البسيطة.', lessons: [
        { id: 'math-l3', title: 'ما الدالة؟', description: 'قاعدة تربط كل مدخل بمخرج واحد.', durationMinutes: 9, contentType: 'reading', content: ['الدالة قاعدة تحول المدخل إلى مخرج. إذا كانت القاعدة ص = 2س، فإن المدخل 3 ينتج المخرج 6.', 'يمكن عرض الدالة بجدول قيم أو أزواج مرتبة أو رسم بياني. كل تمثيل يصف العلاقة نفسها بطريقة مختلفة.'] },
        { id: 'math-l4', title: 'قراءة الرسم البياني', description: 'تحديد النقاط والعلاقة بين المحورين.', durationMinutes: 12, contentType: 'video-summary', content: ['المحور الأفقي يمثل عادة قيمة المدخل، والرأسي قيمة المخرج. النقطة (2، 5) تعني أن قيمة ص تساوي 5 عندما س تساوي 2.', 'ابدأ بقراءة عنوان الرسم ومقياس المحاور، ثم اتبع الخط أو النقاط. لا تفترض أن المسافات تمثل وحدة واحدة قبل فحص التدريج.'] },
      ] },
    ],
  },
  {
    id: 'computer-skills', title: 'مهارات الحاسب والإنترنت', teacher: 'أ. منى إبراهيم', icon: '▣', status: 'متاح',
    description: 'تعرّفي إلى مكونات الحاسوب ومهارات البحث الرقمي الآمن.', examIds: ['computer-checkpoint'],
    units: [
      { id: 'computer-u1', title: 'مكونات الحاسوب', description: 'التعرف إلى العتاد والبرمجيات وأدوارهما.', lessons: [
        { id: 'computer-l1', title: 'العتاد والبرمجيات', description: 'الفرق بين الأجزاء المادية والبرامج.', durationMinutes: 7, contentType: 'reading', content: ['العتاد هو الأجزاء التي يمكن لمسها، مثل الشاشة ولوحة المفاتيح ووحدة المعالجة. البرمجيات هي البرامج والتعليمات التي تعمل على هذه الأجزاء.', 'يحتاج الحاسوب إلى الاثنين معًا: العتاد ينفذ العمل، والبرمجيات تخبره بما يجب فعله.'] },
        { id: 'computer-l2', title: 'الملفات والمجلدات', description: 'تنظيم الملفات والعثور عليها.', durationMinutes: 9, contentType: 'practice', content: ['الملف يحمل محتوى مثل مستند أو صورة، والمجلد يساعد على تجميع الملفات المرتبطة. استخدم أسماء واضحة ومجلدات مرتبة.', 'احفظ نسخة احتياطية من الملفات المهمة في مكان موثوق، وتحقق من اسم الملف وموقعه قبل المشاركة.'] },
      ] },
      { id: 'computer-u2', title: 'البحث الرقمي الآمن', description: 'اختيار المصادر وحماية الخصوصية.', lessons: [
        { id: 'computer-l3', title: 'البحث وتقييم المصدر', description: 'التحقق من موثوقية المعلومات.', durationMinutes: 10, contentType: 'reading', content: ['استخدم كلمات محددة في البحث، ثم قارن المعلومة بين مصادر موثوقة. تحقق من اسم الكاتب وتاريخ النشر والجهة التي أصدرت المحتوى.', 'قد تظهر نتائج كثيرة، لكن ترتيبها لا يضمن صحتها. ابحث عن دليل أو مرجع يدعم الادعاء قبل استخدامه.'] },
        { id: 'computer-l4', title: 'الخصوصية وكلمات المرور', description: 'حماية الحسابات والمعلومات الشخصية.', durationMinutes: 8, contentType: 'video-summary', content: ['لا تشارك كلمة المرور أو بياناتك الشخصية في مواقع غير موثوقة. استخدم كلمة مرور طويلة وفريدة لكل حساب، وفعل التحقق بخطوتين عند توفره.', 'افحص عنوان الموقع قبل إدخال بياناتك، وتجنب فتح الروابط المجهولة. اطلب المساعدة من شخص موثوق عند الشك.'] },
      ] },
    ],
  },
] as const

const question = (id: string, type: 'multiple-choice' | 'true-false' | 'short-answer', prompt: string, correctAnswer: string, explanation: string, options?: string[]) => ({ id, type, prompt, correctAnswer, explanation, ...(options ? { options } : {}) })

export const DEMO_EXAMS: readonly DemoExam[] = [
  { id: 'programming-checkpoint', courseId: 'programming-basics', title: 'اختبار أساسيات البرمجة', description: 'ثلاثة أسئلة قصيرة عن الخوارزميات والمتغيرات والشروط.', durationMinutes: 10, questions: [
    question('prog-q1', 'multiple-choice', 'ما المقصود بالخوارزمية؟', 'b', 'الخوارزمية خطوات مرتبة لحل مشكلة.', ['برنامج مكتوب بلغة واحدة فقط', 'خطوات مرتبة لحل مشكلة', 'قطعة من عتاد الحاسوب']),
    question('prog-q2', 'true-false', 'المتغير يساعد على تخزين قيمة لاستخدامها لاحقًا.', 'true', 'المتغير اسم مرتبط بقيمة يمكن للبرنامج الرجوع إليها.', ['صحيح', 'خطأ']),
    question('prog-q3', 'short-answer', 'ما الكلمة المستخدمة لبدء شرط في بايثون؟', 'if', 'تبدأ جملة الشرط في بايثون بالكلمة if.'),
  ] },
  { id: 'math-checkpoint', courseId: 'mathematics', title: 'اختبار المعادلات والدوال', description: 'اختبري فهمك للمساواة والدوال والرسم البياني.', durationMinutes: 12, questions: [
    question('math-q1', 'multiple-choice', 'حل المعادلة س + 4 = 9 هو:', 'a', 'بطرح 4 من الطرفين تكون س = 5.', ['5', '13', '4']),
    question('math-q2', 'true-false', 'إذا أجرينا عملية على طرف المعادلة، نطبقها على الطرف الآخر أيضًا.', 'true', 'ذلك يحافظ على توازن طرفي المعادلة.', ['صحيح', 'خطأ']),
    question('math-q3', 'short-answer', 'إذا كانت ص = 2س، فما قيمة ص عندما س = 3؟', '6', 'نعوض 3 عن س: 2 × 3 = 6.'),
  ] },
  { id: 'computer-checkpoint', courseId: 'computer-skills', title: 'اختبار مهارات الحاسب', description: 'أسئلة عن الملفات والمصادر والخصوصية.', durationMinutes: 10, questions: [
    question('computer-q1', 'multiple-choice', 'أي مما يلي يعد من العتاد؟', 'c', 'لوحة المفاتيح جزء مادي من الحاسوب.', ['محرر النصوص', 'نظام التشغيل', 'لوحة المفاتيح']),
    question('computer-q2', 'true-false', 'ترتيب نتيجة البحث يضمن أن المعلومة صحيحة.', 'false', 'ينبغي تقييم المصدر والتحقق من المعلومة.', ['صحيح', 'خطأ']),
    question('computer-q3', 'short-answer', 'اذكر كلمة واحدة تصف كلمة مرور جيدة: طويلة أو قصيرة؟', 'طويلة', 'كلمة المرور الطويلة والفريدة أصعب في التخمين عادة.'),
  ] },
] as const

export type DemoScheduleEntry = { id: string; weekday: string; time: string; courseId: string; title: string; durationMinutes: number; status: 'منتهية' | 'قادمة' | 'الحصة القادمة' }
const weekdayNames = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']
const weekOne: DemoScheduleEntry[] = [
  { id: 's1', weekday: 'الأحد', time: '٩:٠٠ ص', courseId: 'programming-basics', title: 'الدرس: المتغيرات والبيانات', durationMinutes: 35, status: 'منتهية' },
  { id: 's2', weekday: 'الاثنين', time: '١٢:٣٠ م', courseId: 'computer-skills', title: 'نشاط: تنظيم الملفات', durationMinutes: 40, status: 'منتهية' },
  { id: 's3', weekday: 'الثلاثاء', time: '١٠:٠٠ ص', courseId: 'mathematics', title: 'الدرس: حل معادلة بخطوة', durationMinutes: 45, status: 'الحصة القادمة' },
  { id: 's4', weekday: 'الأربعاء', time: '١١:٠٠ ص', courseId: 'programming-basics', title: 'تدريب: الشروط', durationMinutes: 35, status: 'قادمة' },
  { id: 's5', weekday: 'الخميس', time: '١٠:٠٠ ص', courseId: 'mathematics', title: 'اختبار المعادلات', durationMinutes: 30, status: 'قادمة' },
  { id: 's6', weekday: 'السبت', time: '١٢:٠٠ م', courseId: 'computer-skills', title: 'الخصوصية وكلمات المرور', durationMinutes: 40, status: 'قادمة' },
]
export const DEMO_SCHEDULE_WEEKS: Record<number, readonly DemoScheduleEntry[]> = {
  0: weekOne.map((item, index) => ({ ...item, id: `prev-${item.id}`, weekday: weekdayNames[(weekdayNames.indexOf(item.weekday) + 6) % 7], status: 'منتهية', time: index % 2 ? '١١:٠٠ ص' : '٩:٣٠ ص' })),
  1: weekOne,
  2: weekOne.map((item, index) => ({ ...item, id: `next-${item.id}`, weekday: weekdayNames[(weekdayNames.indexOf(item.weekday) + 1) % 7], status: index === 0 ? 'الحصة القادمة' : 'قادمة', time: index % 2 ? '١:٠٠ م' : '١٠:٣٠ ص' })),
}
