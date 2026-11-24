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
  const definitions: AssistiveActionDefinition[] = [
    {
      id: `${role}.focus-workspace-section`, label: 'الانتقال إلى قسم مساحة العمل',
      description: 'نقل التركيز إلى قسم موجود ومتاح في مساحة الدور الحالية.',
      roles: [role], pages: [`${role}.workspace`], sources: workspaceInputs, requiresConfirmation: false,
      isAvailable: (_context, payload) => typeof payload?.sectionId === 'string' && /^[a-z][a-z0-9-]+$/.test(payload.sectionId),
    },
    {
      id: `${role}.scroll-top`, commandIntent: 'scroll-top', label: 'الانتقال إلى أعلى الصفحة',
      description: 'تمرير الصفحة الحالية إلى أعلاها.', roles: [role], pages: [`${role}.workspace`], sources: workspaceInputs,
      requiresConfirmation: false,
    },
    {
      id: `${role}.scroll-bottom`, commandIntent: 'scroll-bottom', label: 'الانتقال إلى أسفل الصفحة',
      description: 'تمرير الصفحة الحالية إلى أسفلها.', roles: [role], pages: [`${role}.workspace`], sources: workspaceInputs,
      requiresConfirmation: false,
    },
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
  { id: 'student.open-invitations', commandIntent: 'open-invitations', label: 'فتح الدعوات', description: 'الانتقال إلى دعوات الصفوف الظاهرة للطالب.' },
  { id: 'student.open-assessments', commandIntent: 'open-exams', label: 'فتح التقييمات', description: 'عرض التقييمات المنشورة المتاحة للطالب.' },
  { id: 'student.next-question', commandIntent: 'next-question', label: 'السؤال التالي', description: 'الانتقال إلى السؤال التالي الظاهر في المحاولة الحالية.' },
  { id: 'student.previous-question', commandIntent: 'previous-question', label: 'السؤال السابق', description: 'العودة إلى السؤال السابق الظاهر في المحاولة الحالية.' },
  { id: 'student.answer-first', commandIntent: 'answer-first', label: 'اختيار الإجابة الأولى', description: 'اختيار أول إجابة ظاهرة للسؤال الحالي.' },
  { id: 'student.answer-second', commandIntent: 'answer-second', label: 'اختيار الإجابة الثانية', description: 'اختيار ثاني إجابة ظاهرة للسؤال الحالي.' },
  { id: 'student.answer-third', commandIntent: 'answer-third', label: 'اختيار الإجابة الثالثة', description: 'اختيار ثالث إجابة ظاهرة للسؤال الحالي.' },
  { id: 'student.request-submit-exam', commandIntent: 'request-submit-exam', label: 'طلب تسليم الاختبار', description: 'فتح تأكيد التسليم داخل صفحة المحاولة.' },
  { id: 'student.confirm-submit-exam', commandIntent: 'confirm-submit-exam', label: 'تأكيد تسليم الاختبار', description: 'تأكيد التسليم بعد ظهور رسالة التأكيد داخل الصفحة.' },
  { id: 'student.cancel-submit-exam', commandIntent: 'cancel', label: 'إلغاء تأكيد التسليم', description: 'إغلاق تأكيد التسليم الظاهر دون إرسال المحاولة.' },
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
