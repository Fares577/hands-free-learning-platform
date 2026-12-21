export type CommandAction = 'navigate' | 'stop-listening' | 'help' | 'available-commands' | 'back' | 'cancel' | 'education'
export type CommandIntent = 'home' | 'courses' | 'schedule' | 'progress' | 'control-center' | 'stop-listening' | 'help' | 'available-commands' | 'back' | 'cancel'
  | 'open-invitations' | 'scroll-top' | 'scroll-bottom' | 'teacher-courses' | 'teacher-content' | 'teacher-assessments' | 'teacher-classes' | 'admin-user-management' | 'admin-teacher-applications' | 'admin-course-reviews' | 'open-course-by-name' | 'open-lesson-by-name'
  | 'open-first-course' | 'open-second-course' | 'open-third-course' | 'back-to-courses' | 'open-first-lesson' | 'next-lesson' | 'previous-lesson'
  | 'request-finish-lesson' | 'confirm-finish-lesson' | 'open-exams' | 'next-question' | 'previous-question' | 'answer-first' | 'answer-second' | 'answer-third' | 'request-submit-exam' | 'confirm-submit-exam'
  | 'scroll-up' | 'scroll-down' | 'scroll-page-up' | 'scroll-page-down' | 'start-scroll-up' | 'start-scroll-down' | 'stop-scroll'
  | 'activate-named-target' | 'open-named-target' | 'focus-named-field' | 'select-named-option' | 'type-text' | 'clear-focused-field' | 'start-dictation' | 'stop-dictation'
  | 'next-control' | 'previous-control' | 'close-dialog' | 'explain-named-target' | 'choose-first-target' | 'choose-second-target' | 'confirm-voice-action'

/** Curated command catalog. Definitions stay separate from speech and app side effects. */
export const COMMAND_REGISTRY: ReadonlyArray<{
  intent: CommandIntent
  label: string
  action: CommandAction
  phrases: readonly string[]
  prefix?: boolean
}> = [
  { intent: 'home', label: 'الرئيسية', action: 'navigate', phrases: ['افتح الرئيسية', 'روح للرئيسية', 'ارجع للرئيسية', 'عايز الرئيسية', 'افتح الصفحة الرئيسية', 'افتح الرئيسيه', 'روح للرئيسيه', 'ارجع للرئيسيه', 'افتح الصفحه الرئيسيه'] },
  { intent: 'courses', label: 'المقررات الدراسية', action: 'navigate', phrases: ['افتح مقرراتي', 'افتح المقررات', 'وريني المقررات', 'عايز أشوف موادي', 'ادخل على المقررات', 'افتح الكورسات', 'روح للمقررات', 'عاوز أشوف موادي'] },
  { intent: 'schedule', label: 'الجدول الدراسي', action: 'navigate', phrases: ['افتح الجدول الدراسي', 'وريني الجدول', 'عندي إيه في الجدول', 'عايز أشوف مواعيدي'] },
  { intent: 'progress', label: 'التقدّم الدراسي', action: 'navigate', phrases: ['افتح تقدمي', 'وريني مستوايا', 'وصلت لفين في الدراسة', 'عايز أشوف تقدمي الدراسي'] },
  { intent: 'control-center', label: 'مركز التحكم', action: 'navigate', phrases: ['افتح مركز التحكم', 'وريني إعدادات التحكم', 'افتح التحكم الصوتي', 'ادخل على إعدادات التحكم'] },
  { intent: 'stop-listening', label: 'إيقاف التحكم الصوتي', action: 'stop-listening', phrases: ['أوقف الاستماع', 'وقف الاستماع', 'اسكت', 'توقف', 'اقفل التحكم الصوتي'] },
  { intent: 'help', label: 'دليل التحكم بدون استخدام اليدين', action: 'help', phrases: ['ساعدني', 'افتح المساعدة', 'اعرض دليل التحكم'] },
  { intent: 'available-commands', label: 'الأوامر المتاحة', action: 'available-commands', phrases: ['إيه الأوامر المتاحة', 'ما هي الأوامر المتاحة', 'قول لي الأوامر'] },
  { intent: 'back', label: 'الصفحة السابقة', action: 'back', phrases: ['ارجع للخلف', 'الصفحة السابقة', 'ارجع صفحة', 'ارجع للصفحة السابقة'] },
  { intent: 'cancel', label: 'إلغاء الاختيار المعلّق', action: 'cancel', phrases: ['إلغاء', 'الغي', 'ألغي الاختيار', 'إلغاء الاختيار'] },
  { intent: 'open-invitations', label: 'دعوات الصفوف', action: 'navigate', phrases: ['افتح الدعوات', 'افتح دعوات الصفوف', 'وريني الدعوات'] },
  { intent: 'scroll-top', label: 'أعلى الصفحة', action: 'navigate', phrases: ['انتقل إلى أعلى الصفحة', 'روح لأعلى الصفحة', 'اذهب إلى أعلى الصفحة'] },
  { intent: 'scroll-bottom', label: 'أسفل الصفحة', action: 'navigate', phrases: ['انتقل إلى أسفل الصفحة', 'روح لأسفل الصفحة', 'اذهب إلى أسفل الصفحة'] },
  { intent: 'scroll-up', label: 'اطلع شوية', action: 'education', phrases: ['اطلع شوية', 'اطلع قليلًا', 'مرر لأعلى شوي'] },
  { intent: 'scroll-down', label: 'انزل شوية', action: 'education', phrases: ['انزل شوية', 'انزل تحت', 'مرر لأسفل شوي'] },
  { intent: 'scroll-page-up', label: 'اطلع كثير', action: 'education', phrases: ['اطلع كثير', 'اطلع لفوق كثير', 'اطلع لأول الصفحة'] },
  { intent: 'scroll-page-down', label: 'انزل كثير', action: 'education', phrases: ['انزل كثير', 'انزل لآخر الصفحة', 'انزل لآخر'] },
  { intent: 'start-scroll-up', label: 'ابدأ التمرير لأعلى', action: 'education', phrases: ['ابدأ التمرير لأعلى', 'ابدأ التمرير لفوق'] },
  { intent: 'start-scroll-down', label: 'ابدأ التمرير لأسفل', action: 'education', phrases: ['ابدأ التمرير لأسفل', 'ابدأ التمرير لتحت'] },
  { intent: 'stop-scroll', label: 'توقف عن التمرير', action: 'education', phrases: ['توقف عن التمرير', 'أوقف التمرير', 'وقف التمرير'] },
  { intent: 'start-dictation', label: 'بدء الإملاء الصوتي', action: 'education', phrases: ['ابدأ الإملاء', 'ابدأ الإملاء الصوتي', 'إملاء الإجابة صوتيًا'] },
  { intent: 'stop-dictation', label: 'إيقاف الإملاء الصوتي', action: 'education', phrases: ['أوقف الإملاء', 'وقف الإملاء', 'توقف عن الإملاء'] },
  { intent: 'activate-named-target', label: 'اضغط على عنصر بالاسم', action: 'education', prefix: true, phrases: ['اضغط على', 'اضغط'] },
  { intent: 'open-named-target', label: 'افتح عنصر بالاسم', action: 'education', prefix: true, phrases: ['افتح العنصر', 'افتح القسم'] },
  { intent: 'focus-named-field', label: 'انتقل إلى خانة بالاسم', action: 'education', prefix: true, phrases: ['انتقل إلى خانة', 'ركز على خانة', 'روح لخانة'] },
  { intent: 'select-named-option', label: 'اختر عنصر بالاسم', action: 'education', prefix: true, phrases: ['اختر', 'اختار', 'حدد'] },
  { intent: 'type-text', label: 'اكتب النص في الخانة الحالية', action: 'education', prefix: true, phrases: ['اكتب', 'أملِ', 'سجل النص'] },
  { intent: 'clear-focused-field', label: 'امسح الخانة الحالية', action: 'education', phrases: ['امسح الخانة', 'امسح النص', 'امسح'] },
  { intent: 'next-control', label: 'انتقل إلى العنصر التالي', action: 'education', phrases: ['اضغط التالي', 'انتقل للتالي', 'العنصر التالي'] },
  { intent: 'previous-control', label: 'انتقل إلى العنصر السابق', action: 'education', phrases: ['اضغط السابق', 'انتقل للسابق', 'العنصر السابق'] },
  { intent: 'close-dialog', label: 'أغلق النافذة', action: 'education', phrases: ['اقفل النافذة', 'أغلق النافذة', 'اقفل المودال'] },
  { intent: 'explain-named-target', label: 'اشرح عنصر بالاسم', action: 'education', prefix: true, phrases: ['ما وصف', 'اشرح'] },
  { intent: 'choose-first-target', label: 'اختر العنصر الأول', action: 'education', phrases: ['اختر الأول', 'اختار الأول'] },
  { intent: 'choose-second-target', label: 'اختر العنصر الثاني', action: 'education', phrases: ['اختر الثاني', 'اختار الثاني'] },
  { intent: 'confirm-voice-action', label: 'أكد الإجراء الصوتي', action: 'education', phrases: ['أكد الإجراء', 'أكد'] },
  { intent: 'teacher-courses', label: 'مقررات المعلم', action: 'navigate', phrases: ['افتح مقررات المعلم', 'افتح كورساتي كمعلم', 'افتح قسم المقررات'] },
  { intent: 'teacher-content', label: 'محتوى المقرر', action: 'navigate', phrases: ['افتح محتوى المقرر', 'افتح محتوى الكورس'] },
  { intent: 'teacher-assessments', label: 'تقييمات المعلم', action: 'navigate', phrases: ['افتح تقييمات المعلم', 'افتح تقييمات المقرر', 'افتح اختبارات المقرر'] },
  { intent: 'teacher-classes', label: 'فصول المعلم', action: 'navigate', phrases: ['افتح الفصول', 'افتح فصولي'] },
  { intent: 'admin-user-management', label: 'إدارة الحسابات', action: 'navigate', phrases: ['افتح إدارة الحسابات', 'افتح حسابات المستخدمين'] },
  { intent: 'admin-teacher-applications', label: 'طلبات المعلمين', action: 'navigate', phrases: ['افتح طلبات المعلمين', 'راجع طلبات المعلمين'] },
  { intent: 'admin-course-reviews', label: 'مراجعة المقررات', action: 'navigate', phrases: ['افتح مراجعة المقررات', 'افتح مراجعات الكورسات', 'راجع المقررات'] },
  { intent: 'open-course-by-name', label: 'فتح مقرر بالاسم', action: 'education', prefix: true, phrases: ['افتح مقرر', 'افتح المقرر'] },
  { intent: 'open-lesson-by-name', label: 'فتح درس بالاسم', action: 'education', prefix: true, phrases: ['افتح درس', 'افتح الدرس'] },
  { intent: 'open-first-course', label: 'فتح المقرر الأول', action: 'education', phrases: ['افتح أول مقرر', 'افتح المقرر الأول'] },
  { intent: 'open-second-course', label: 'فتح المقرر الثاني', action: 'education', phrases: ['افتح ثاني مقرر', 'افتح المقرر الثاني'] },
  { intent: 'open-third-course', label: 'فتح المقرر الثالث', action: 'education', phrases: ['افتح ثالث مقرر', 'افتح المقرر الثالث'] },
  { intent: 'back-to-courses', label: 'العودة إلى المقررات', action: 'education', phrases: ['ارجع للمقررات', 'افتح قائمة المقررات'] },
  { intent: 'open-first-lesson', label: 'فتح الدرس الأول', action: 'education', phrases: ['افتح الدرس الأول', 'ابدأ الدرس الأول'] },
  { intent: 'next-lesson', label: 'الدرس التالي', action: 'education', phrases: ['الدرس التالي', 'افتح الدرس التالي'] },
  { intent: 'previous-lesson', label: 'الدرس السابق', action: 'education', phrases: ['الدرس السابق', 'افتح الدرس السابق'] },
  { intent: 'request-finish-lesson', label: 'طلب إنهاء الدرس', action: 'education', phrases: ['أنهي الدرس', 'انهي الدرس'] },
  { intent: 'confirm-finish-lesson', label: 'تأكيد إنهاء الدرس', action: 'education', phrases: ['أكد إنهاء الدرس', 'أؤكد إنهاء الدرس'] },
  { intent: 'open-exams', label: 'فتح الاختبارات والتقييمات', action: 'education', phrases: ['افتح الاختبارات', 'افتح صفحة الاختبارات', 'افتح التقييمات', 'افتح اختباراتي'] },
  { intent: 'next-question', label: 'السؤال التالي', action: 'education', phrases: ['السؤال التالي', 'روح للسؤال التالي'] },
  { intent: 'previous-question', label: 'السؤال السابق', action: 'education', phrases: ['السؤال السابق', 'روح للسؤال السابق'] },
  { intent: 'answer-first', label: 'اختيار الإجابة الأولى', action: 'education', phrases: ['اختر الإجابة الأولى', 'اختار الإجابة الأولى'] },
  { intent: 'answer-second', label: 'اختيار الإجابة الثانية', action: 'education', phrases: ['اختر الإجابة الثانية', 'اختار الإجابة الثانية'] },
  { intent: 'answer-third', label: 'اختيار الإجابة الثالثة', action: 'education', phrases: ['اختر الإجابة الثالثة', 'اختار الإجابة الثالثة'] },
  { intent: 'request-submit-exam', label: 'طلب تسليم الاختبار', action: 'education', phrases: ['سلّم الاختبار', 'سلم الاختبار'] },
  { intent: 'confirm-submit-exam', label: 'تأكيد تسليم الاختبار', action: 'education', phrases: ['أكد تسليم الاختبار', 'أؤكد تسليم الاختبار'] },
]
