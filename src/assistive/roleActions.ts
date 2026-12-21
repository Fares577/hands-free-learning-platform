import { AssistiveActionRegistry, type AssistiveActionDefinition, type AssistiveInputSource, type AssistiveRole } from './assistiveControl'

const workspaceInputs: readonly AssistiveInputSource[] = ['voice', 'head', 'keyboard', 'pointer']

type RoleActionSpec = {
  id: string
  label: string
  description: string
  commandIntent?: AssistiveActionDefinition['commandIntent']
  isAvailable?: AssistiveActionDefinition['isAvailable']
}

function defineWorkspaceActions(role: Extract<AssistiveRole, 'student' | 'teacher' | 'administrator'>, specs: readonly RoleActionSpec[]) {
  const pageActionIntents: readonly { intent: NonNullable<RoleActionSpec['commandIntent']>; label: string }[] = [
    { intent: 'scroll-top', label: 'الانتقال إلى أعلى الصفحة' }, { intent: 'scroll-bottom', label: 'الانتقال إلى أسفل الصفحة' },
    { intent: 'scroll-up', label: 'التمرير لأعلى قليلًا' }, { intent: 'scroll-down', label: 'التمرير لأسفل قليلًا' },
    { intent: 'scroll-page-up', label: 'التمرير لأعلى كثيرًا' }, { intent: 'scroll-page-down', label: 'التمرير لأسفل كثيرًا' },
    { intent: 'start-scroll-up', label: 'بدء التمرير لأعلى' }, { intent: 'start-scroll-down', label: 'بدء التمرير لأسفل' }, { intent: 'stop-scroll', label: 'إيقاف التمرير' },
    { intent: 'activate-named-target', label: 'تفعيل عنصر بالاسم' }, { intent: 'open-named-target', label: 'فتح عنصر بالاسم' },
    { intent: 'focus-named-field', label: 'الانتقال إلى خانة بالاسم' }, { intent: 'select-named-option', label: 'اختيار عنصر بالاسم' },
    { intent: 'type-text', label: 'إدخال نص في الخانة الحالية' }, { intent: 'clear-focused-field', label: 'مسح الخانة الحالية' },
    { intent: 'next-control', label: 'الانتقال إلى العنصر التالي' }, { intent: 'previous-control', label: 'الانتقال إلى العنصر السابق' },
    { intent: 'close-dialog', label: 'إغلاق النافذة الحالية' }, { intent: 'explain-named-target', label: 'شرح عنصر بالاسم' },
    { intent: 'choose-first-target', label: 'اختيار العنصر الأول' }, { intent: 'choose-second-target', label: 'اختيار العنصر الثاني' },
    { intent: 'confirm-voice-action', label: 'تأكيد الإجراء الصوتي' },
    { intent: 'start-dictation', label: 'بدء الإملاء الصوتي' }, { intent: 'stop-dictation', label: 'إيقاف الإملاء الصوتي' },
  ]
  const definitions: AssistiveActionDefinition[] = [
    { id: `${role}.home`, commandIntent: 'home', label: 'الرئيسية', description: 'العودة إلى مدخل مساحة العمل الفعلي للدور الحالي.', roles: [role], pages: [`${role}.workspace`], sources: ['voice'], requiresConfirmation: false },
    {
      id: `${role}.activate-visible-target`, label: 'تفعيل العنصر المركّز',
      description: 'تفعيل عنصر ظاهر ومتاح بعد اكتمال الثبات وتأكيد حركة الرأس للأسفل.',
      roles: [role], pages: [`${role}.workspace`], sources: ['head'], requiresConfirmation: false,
      isAvailable: (_context, payload) => {
        const target = payload?.target as (HTMLElement & { isConnected?: boolean }) | undefined
        if (!target || target.isConnected !== true || typeof target.click !== 'function'
          || typeof target.matches !== 'function' || typeof target.closest !== 'function') return false
        if (!target.matches('button, a[href], input:not([type="range"]), select, textarea, [role="button"], [role="radio"]')
          || target.matches(':disabled, [aria-disabled="true"]')
          || !target.closest('.app-shell-navigation, #app-shell-workspace')
          || target.closest('[hidden], [aria-hidden="true"], [inert], [aria-disabled="true"]')) return false
        const style = window.getComputedStyle(target)
        const rect = target.getBoundingClientRect()
        const topElement = typeof document !== 'undefined' ? document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2) : null
        return (!topElement || topElement === target || target.contains(topElement))
          && style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0'
          && rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight
          && rect.right > 0 && rect.left < window.innerWidth
      },
    },
    {
      id: `${role}.focus-workspace-section`, label: 'الانتقال إلى قسم مساحة العمل',
      description: 'نقل التركيز إلى قسم موجود ومتاح في مساحة الدور الحالية.',
      roles: [role], pages: [`${role}.workspace`], sources: workspaceInputs, requiresConfirmation: false,
      isAvailable: (_context, payload) => typeof payload?.sectionId === 'string' && /^[a-z][a-z0-9-]+$/.test(payload.sectionId),
    },
    ...pageActionIntents.map(({ intent, label }) => ({
      id: `${role}.page.${intent}`, commandIntent: intent, label,
      description: `تنفيذ أمر الصفحة الحالي «${label}» داخل نطاق الدور الحالي.`,
      roles: [role], pages: [`${role}.workspace`], sources: ['voice'] as const, requiresConfirmation: false,
    })),
    { id: `${role}.help`, commandIntent: 'help', label: 'مساعدة التحكم الصوتي', description: 'عرض طريقة استخدام التحكم الصوتي والأوامر المسجلة للدور الحالي.', roles: [role], pages: [`${role}.workspace`], sources: ['voice'], requiresConfirmation: false },
    { id: `${role}.available-commands`, commandIntent: 'available-commands', label: 'عرض الأوامر المتاحة', description: 'قراءة قائمة الأوامر المرتبطة بمعالجات فعالة في مساحة العمل الحالية.', roles: [role], pages: [`${role}.workspace`], sources: ['voice'], requiresConfirmation: false },
    ...specs.map((spec) => ({
      ...spec,
      roles: [role],
      pages: [`${role}.workspace`],
      sources: workspaceInputs,
      requiresConfirmation: false,
    })),
  ]
  return new AssistiveActionRegistry(definitions)
}

export const STUDENT_ASSISTIVE_ACTIONS = defineWorkspaceActions('student', [
  { id: 'student.open-courses', commandIntent: 'courses', label: 'فتح مقرراتي', description: 'عرض قائمة المقررات المتاحة للطالب.' },
  { id: 'student.open-progress', commandIntent: 'progress', label: 'عرض تقدم المقررات', description: 'عرض ملخص التقدم المحفوظ للمقررات الظاهرة للطالب.' },
  { id: 'student.open-invitations', commandIntent: 'open-invitations', label: 'فتح الدعوات', description: 'الانتقال إلى دعوات الصفوف الظاهرة للطالب.' },
  { id: 'student.open-assessments', commandIntent: 'open-exams', label: 'فتح التقييمات', description: 'عرض التقييمات المنشورة المتاحة للطالب.' },
  { id: 'student.open-first-course', commandIntent: 'open-first-course', label: 'فتح المقرر الأول', description: 'فتح أول مقرر ظاهر في قائمة مقررات الطالب.' },
  { id: 'student.open-second-course', commandIntent: 'open-second-course', label: 'فتح المقرر الثاني', description: 'فتح ثاني مقرر ظاهر في قائمة مقررات الطالب.' },
  { id: 'student.open-third-course', commandIntent: 'open-third-course', label: 'فتح المقرر الثالث', description: 'فتح ثالث مقرر ظاهر في قائمة مقررات الطالب.' },
  { id: 'student.back-to-courses', commandIntent: 'back-to-courses', label: 'العودة إلى المقررات', description: 'العودة مباشرة إلى قائمة مقررات الطالب.' },
  { id: 'student.open-first-lesson', commandIntent: 'open-first-lesson', label: 'فتح الدرس الأول', description: 'فتح أول درس ظاهر في المقرر الحالي.' },
  { id: 'student.next-lesson', commandIntent: 'next-lesson', label: 'فتح الدرس التالي', description: 'فتح الدرس التالي ضمن ترتيب دروس المقرر الحالي.' },
  { id: 'student.previous-lesson', commandIntent: 'previous-lesson', label: 'فتح الدرس السابق', description: 'فتح الدرس السابق ضمن ترتيب دروس المقرر الحالي.' },
  { id: 'student.request-finish-lesson', commandIntent: 'request-finish-lesson', label: 'طلب إنهاء الدرس', description: 'إظهار تأكيد قبل حفظ إكمال الدرس.' },
  { id: 'student.confirm-finish-lesson', commandIntent: 'confirm-finish-lesson', label: 'تأكيد إنهاء الدرس', description: 'حفظ إكمال الدرس بعد ظهور التأكيد.' },
  { id: 'student.next-question', commandIntent: 'next-question', label: 'السؤال التالي', description: 'الانتقال إلى السؤال التالي الظاهر في المحاولة الحالية.' },
  { id: 'student.previous-question', commandIntent: 'previous-question', label: 'السؤال السابق', description: 'العودة إلى السؤال السابق الظاهر في المحاولة الحالية.' },
  { id: 'student.answer-first', commandIntent: 'answer-first', label: 'اختيار الإجابة الأولى', description: 'اختيار أول إجابة ظاهرة للسؤال الحالي.' },
  { id: 'student.answer-second', commandIntent: 'answer-second', label: 'اختيار الإجابة الثانية', description: 'اختيار ثاني إجابة ظاهرة للسؤال الحالي.' },
  { id: 'student.answer-third', commandIntent: 'answer-third', label: 'اختيار الإجابة الثالثة', description: 'اختيار ثالث إجابة ظاهرة للسؤال الحالي.' },
  { id: 'student.request-submit-exam', commandIntent: 'request-submit-exam', label: 'طلب تسليم الاختبار', description: 'فتح تأكيد التسليم داخل صفحة المحاولة.' },
  { id: 'student.confirm-submit-exam', commandIntent: 'confirm-submit-exam', label: 'تأكيد تسليم الاختبار', description: 'تأكيد التسليم بعد ظهور رسالة التأكيد داخل الصفحة.' },
  { id: 'student.cancel-submit-exam', commandIntent: 'cancel', label: 'إلغاء التأكيد الحالي', description: 'إغلاق تأكيد إكمال الدرس أو تسليم الاختبار الظاهر دون حفظ الإجراء.' },
  {
    id: 'student.open-course-by-name', commandIntent: 'open-course-by-name', label: 'فتح مقرر بالاسم',
    description: 'فتح مقرر ظاهر اسمه بوضوح في قائمة مقررات الطالب.',
    isAvailable: (_context, payload) => Boolean((typeof payload?.query === 'string' && payload.query.trim()) || (typeof payload?.matchedPhrase === 'string' && payload.matchedPhrase.trim())),
  },
  {
    id: 'student.open-lesson-by-name', commandIntent: 'open-lesson-by-name', label: 'فتح درس بالاسم',
    description: 'فتح درس ظاهر اسمه بوضوح في محتوى المقرر الحالي.',
    isAvailable: (_context, payload) => Boolean((typeof payload?.query === 'string' && payload.query.trim()) || (typeof payload?.matchedPhrase === 'string' && payload.matchedPhrase.trim())),
  },
  { id: 'student.back-section', commandIntent: 'back', label: 'العودة إلى القسم السابق', description: 'العودة خطوة واحدة في تنقل مساحة الطالب إذا توفر سجل صالح.' },
])

export const TEACHER_ASSISTIVE_ACTIONS = defineWorkspaceActions('teacher', [
  { id: 'teacher.open-courses', commandIntent: 'teacher-courses', label: 'فتح المقررات', description: 'الانتقال إلى قائمة مقررات المعلم.' },
  { id: 'teacher.open-content', commandIntent: 'teacher-content', label: 'فتح محتوى المقرر', description: 'الانتقال إلى محتوى المقرر المحدد إذا كان ظاهرًا.', isAvailable: () => typeof document !== 'undefined' && Boolean(document.getElementById('teacher-content')) },
  { id: 'teacher.open-assessments', commandIntent: 'teacher-assessments', label: 'فتح التقييمات', description: 'الانتقال إلى التقييمات المتاحة للمقرر المحدد.', isAvailable: () => typeof document !== 'undefined' && Boolean(document.getElementById('teacher-assessments')) },
  { id: 'teacher.open-classes', commandIntent: 'teacher-classes', label: 'فتح الفصول', description: 'الانتقال إلى قسم الفصول.' },
  { id: 'teacher.back-section', commandIntent: 'back', label: 'العودة إلى القسم السابق', description: 'العودة خطوة واحدة في تنقل مساحة المعلم إذا توفر سجل صالح.' },
])

export const ADMIN_ASSISTIVE_ACTIONS = defineWorkspaceActions('administrator', [
  { id: 'administrator.open-user-management', commandIntent: 'admin-user-management', label: 'فتح إدارة الحسابات', description: 'الانتقال إلى قائمة الحسابات وصلاحيات المنصة.' },
  { id: 'administrator.open-teacher-applications', commandIntent: 'admin-teacher-applications', label: 'فتح طلبات المعلمين', description: 'الانتقال إلى قائمة طلبات المعلمين للمراجعة.' },
  { id: 'administrator.open-course-reviews', commandIntent: 'admin-course-reviews', label: 'فتح مراجعة المقررات', description: 'الانتقال إلى قائمة إصدارات المقررات المقدمة للمراجعة.' },
  { id: 'administrator.back-section', commandIntent: 'back', label: 'العودة إلى القسم السابق', description: 'العودة خطوة واحدة في تنقل لوحة الإدارة إذا توفر سجل صالح.' },
])
