import { lazy, Suspense, useCallback, useEffect, useReducer, useRef, useState, type ReactNode } from 'react'
import './App.css'
import VoiceControl from './VoiceControl'
import NavigationPage from './NavigationPage'
import HelpGuide from './HelpGuide'
import { navigationReducer, pageForRoute, PAGE_LABELS, VOICE_INTENT_PAGES, type AppPage } from './navigation'
import type { HeadDirection } from './headTracking/headTracking'
import { DEMO_COURSES, DEMO_EXAMS } from './data/educationProvider'
import { adjacentLesson, completeLesson, findLesson, getEducationMetrics, loadLearningProgress, recordExamAttempt, saveLearningProgress } from './education/progressStore'
import type { LearningProgress } from './education/types'
import type { CommandIntent } from './voice/commandRegistry'
import { DEMO_ASSISTIVE_ACTIONS, DEMO_VOICE_INTENTS } from './assistive/demoActions'
import { useAssistiveControl } from './assistive/AssistiveControlProvider'

const HeadTrackingTester = lazy(() => import('./HeadTrackingTester'))

type IconName = 'home' | 'book' | 'calendar' | 'chart' | 'settings' | 'help' | 'bell' | 'search' | 'chevron' | 'play' | 'arrow' | 'clock' | 'check' | 'mic' | 'camera' | 'focus' | 'volume' | 'stop' | 'sparkles' | 'menu'

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true as const }
  const paths: Record<IconName, ReactNode> = {
    home: <><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9M9 20v-6h6v6"/></>,
    book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21z"/><path d="M4 5.5v13A2.5 2.5 0 0 1 6.5 16H20M8 7h8"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 14h2m4 0h2m-8 3h2"/></>,
    chart: <><path d="M4 19V5m0 14h17"/><path d="m7 15 4-4 3 2 6-7"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.8 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.8-1l-1.7.7-1.4-2.4L7.1 15a8 8 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.8-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.8 1l1.7-.7 1.4 2.4-1.4 1.1a8 8 0 0 1-.1 2Z"/></>,
    help: <><circle cx="12" cy="12" r="9"/><path d="M9.6 9a2.5 2.5 0 1 1 4.7 1.2c-.8 1.1-2.3 1.3-2.3 3M12 17h.01"/></>,
    bell: <><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></>,
    chevron: <path d="m9 18 6-6-6-6"/>,
    play: <><circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4z"/></>,
    arrow: <><path d="M5 12h14m-6-6 6 6-6 6"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
    mic: <><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v3m-4 0h8"/></>,
    camera: <><path d="M4 7h3l2-2h6l2 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="3.5"/></>,
    focus: <><path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3"/><circle cx="12" cy="12" r="3"/></>,
    volume: <><path d="M4 10v4h4l5 4V6l-5 4z"/><path d="M17 9a5 5 0 0 1 0 6m2-9a9 9 0 0 1 0 12"/></>,
    stop: <><circle cx="12" cy="12" r="9"/><rect x="9" y="9" width="6" height="6" rx="1"/></>,
    sparkles: <><path d="m12 3 1.3 5.7L19 10l-5.7 1.3L12 17l-1.3-5.7L5 10l5.7-1.3zM19 15l.7 2.3L22 18l-2.3.7L19 21l-.7-2.3L16 18l2.3-.7z"/></>,
    menu: <><path d="M4 6h16M4 12h16M4 18h16"/></>,
  }
  return <svg {...common}>{paths[name]}</svg>
}

const navItems: { page: AppPage; icon: IconName }[] = [
  { page: 'home', icon: 'home' }, { page: 'courses', icon: 'book' }, { page: 'schedule', icon: 'calendar' }, { page: 'progress', icon: 'chart' }, { page: 'exams', icon: 'check' },
]
function App() {
  const mobileNavigation = '(max-width: 680px)'
  const [navigation, dispatchNavigation] = useReducer(navigationReducer, { route: { kind: 'page', page: 'home' }, history: [] })
  const activePage = pageForRoute(navigation.route)
  const assistivePage = `demo.${navigation.route.kind === 'page' ? navigation.route.page : navigation.route.kind}`
  const assistive = useAssistiveControl()
  const registerAssistiveHandler = assistive.registerHandler
  const [menuOpen, setMenuOpen] = useState(false)
  const [isMobileNavigation, setIsMobileNavigation] = useState(() => window.matchMedia(mobileNavigation).matches)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const sidebarRef = useRef<HTMLElement>(null)
  const voiceOpenerRef = useRef<HTMLElement | null>(null)
  const headTrackingOpenerRef = useRef<HTMLElement | null>(null)
  const wasMenuOpen = useRef(false)
  const assistiveEventCounter = useRef(0)
  const [notice, setNotice] = useState('')
  const [voiceTesterOpen, setVoiceTesterOpen] = useState(false)
  const [headTrackingTesterOpen, setHeadTrackingTesterOpen] = useState(false)
  const [helpGuideOpen, setHelpGuideOpen] = useState(false)
  const [emergencyStopVersion, setEmergencyStopVersion] = useState(0)
  const [cancelRequest, setCancelRequest] = useState(0)
  const [voiceStatus, setVoiceStatus] = useState('غير مفعّل')
  const [lastVoiceCommand, setLastVoiceCommand] = useState('لا يوجد')
  const [lastVoiceAction, setLastVoiceAction] = useState('لا يوجد')
  const [headStatus, setHeadStatus] = useState({ cameraStatus: 'الكاميرا متوقفة', faceStatus: 'غير متصل', calibrated: false, direction: 'neutral' as HeadDirection, focusedItem: PAGE_LABELS.home, selectionPending: false })
  const [learningProgress, setLearningProgress] = useState<LearningProgress>(loadLearningProgress)
  const [examAnswers, setExamAnswers] = useState<Record<string, string>>({})
  const [examQuestionIndex, setExamQuestionIndex] = useState(0)
  const [examSubmitPending, setExamSubmitPending] = useState(false)
  const [lessonFinishPending, setLessonFinishPending] = useState(false)
  const [activeExamAttemptId, setActiveExamAttemptId] = useState<string | null>(null)
  const educationMetrics = getEducationMetrics(learningProgress)
  const courses = educationMetrics.courses.map(({ course, completedLessons, totalLessons, percent }, index) => ({
    ...course,
    category: ['مهارات رقمية', 'الرياضيات', 'مهارات الحاسب'][index],
    progress: percent,
    lessons: `${completedLessons} من ${totalLessons} دروس`,
    tone: ['teal', 'blue', 'amber'][index],
    initials: [course.icon, course.icon, course.icon][index],
    next: course.units.flatMap((unit) => unit.lessons).find((lesson) => !learningProgress.completedLessonIds.includes(lesson.id))?.title ?? 'اكتمل المقرر',
  }))
  const continueTarget = DEMO_COURSES.map((course) => ({ course, lesson: course.units.flatMap((unit) => unit.lessons).find((lesson) => !learningProgress.completedLessonIds.includes(lesson.id)) })).find((item) => item.lesson)

  useEffect(() => { saveLearningProgress(learningProgress) }, [learningProgress])

  useEffect(() => {
    const mediaQuery = window.matchMedia(mobileNavigation)
    const updateMobileNavigation = () => {
      setIsMobileNavigation(mediaQuery.matches)
      if (!mediaQuery.matches) setMenuOpen(false)
    }
    mediaQuery.addEventListener('change', updateMobileNavigation)
    return () => mediaQuery.removeEventListener('change', updateMobileNavigation)
  }, [])

  useEffect(() => {
    if (!isMobileNavigation) {
      wasMenuOpen.current = false
      return
    }
    if (menuOpen) {
      sidebarRef.current?.querySelector<HTMLElement>('a[href], button:not(:disabled)')?.focus({ preventScroll: true })
    } else if (wasMenuOpen.current) {
      menuButtonRef.current?.focus({ preventScroll: true })
    }
    wasMenuOpen.current = menuOpen
  }, [isMobileNavigation, menuOpen])

  useEffect(() => {
    if (!isMobileNavigation || !menuOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setMenuOpen(false)
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [isMobileNavigation, menuOpen])

  const navigateToPage = useCallback((page: AppPage) => {
    dispatchNavigation({ type: 'navigate', page })
    setMenuOpen(false)
    setNotice('')
  }, [dispatchNavigation])

  const openCourse = useCallback((courseId: string) => dispatchNavigation({ type: 'open-course', courseId }), [dispatchNavigation])
  const openLesson = useCallback((courseId: string, lessonId: string) => {
    setLessonFinishPending(false)
    dispatchNavigation({ type: 'open-lesson', courseId, lessonId })
  }, [dispatchNavigation])
  const continueCourse = (courseId: string) => {
    const course = DEMO_COURSES.find((item) => item.id === courseId)
    const lesson = course?.units.flatMap((unit) => unit.lessons).find((item) => !learningProgress.completedLessonIds.includes(item.id))
    if (course && lesson) openLesson(course.id, lesson.id)
    else setNotice('أكملتِ جميع دروس هذا المقرر.')
  }
  const openExam = (examId: string) => {
    setExamAnswers({})
    setExamQuestionIndex(0)
    setExamSubmitPending(false)
    setActiveExamAttemptId(null)
    dispatchNavigation({ type: 'open-exam', examId })
  }
  const confirmFinishLesson = useCallback(() => {
    if (navigation.route.kind !== 'lesson') return
    const found = findLesson(navigation.route.courseId, navigation.route.lessonId)
    if (!found || learningProgress.completedLessonIds.includes(found.lesson.id)) return
    setLearningProgress((current) => completeLesson(current, found.course.id, found.lesson.id))
    setLessonFinishPending(false)
    setNotice(`أحسنتِ! اكتمل درس «${found.lesson.title}» وحُفظ تقدمك على هذا الجهاز.`)
  }, [learningProgress, navigation.route])
  const confirmSubmitExam = useCallback(() => {
    if (navigation.route.kind !== 'exam') return
    const result = recordExamAttempt(learningProgress, navigation.route.examId, examAnswers)
    if (!result.attempt) return
    setLearningProgress(result.progress)
    setActiveExamAttemptId(result.attempt.id)
    setExamSubmitPending(false)
    setNotice(`تم تسليم الاختبار. نتيجتك ${result.attempt.percent}٪.`)
  }, [examAnswers, learningProgress, navigation.route])

  const runEducationCommand = useCallback((intent: CommandIntent): string => {
    const route = navigation.route
    const courseIds = DEMO_COURSES.map((course) => course.id)
    const courseIntentIds = { 'open-first-course': 0, 'open-second-course': 1, 'open-third-course': 2 } as const
    if (intent in courseIntentIds) {
      if (route.kind !== 'page' || route.page !== 'courses') return 'افتح صفحة «مقرراتي» أولًا، ثم اختر رقم المقرر.'
      const index = courseIntentIds[intent as keyof typeof courseIntentIds]
      openCourse(courseIds[index])
      return `تم فتح ${DEMO_COURSES[index].title}.`
    }
    if (intent === 'open-exams') { navigateToPage('exams'); return 'تم فتح صفحة الاختبارات.' }
    if (intent === 'back-to-courses') {
      if (route.kind !== 'course-detail' && route.kind !== 'lesson' && route.kind !== 'exam') return 'أمر العودة للمقررات متاح من تفاصيل مقرر أو درس أو اختبار.'
      navigateToPage('courses')
      return 'تمت العودة إلى قائمة المقررات.'
    }
    if (intent === 'open-first-lesson') {
      if (route.kind !== 'course-detail') return 'افتح تفاصيل مقرر أولًا لبدء درسه الأول.'
      const course = DEMO_COURSES.find((item) => item.id === route.courseId)
      const lesson = course?.units[0]?.lessons[0]
      if (!course || !lesson) return 'لا يوجد درس أول متاح لهذا المقرر.'
      openLesson(course.id, lesson.id)
      return `تم فتح الدرس الأول: ${lesson.title}.`
    }
    if (intent === 'next-lesson' || intent === 'previous-lesson') {
      if (route.kind !== 'lesson') return 'افتح درسًا أولًا لاستخدام أمر الانتقال بين الدروس.'
      const lesson = adjacentLesson(route.courseId, route.lessonId, intent === 'next-lesson' ? 1 : -1)
      if (!lesson) return intent === 'next-lesson' ? 'هذا آخر درس في المقرر.' : 'هذا أول درس في المقرر.'
      openLesson(route.courseId, lesson.id)
      return `تم فتح ${intent === 'next-lesson' ? 'الدرس التالي' : 'الدرس السابق'}: ${lesson.title}.`
    }
    if (intent === 'request-finish-lesson') {
      if (route.kind !== 'lesson') return 'أمر إنهاء الدرس متاح أثناء فتح درس.'
      const found = findLesson(route.courseId, route.lessonId)
      if (!found) return 'تعذر العثور على الدرس الحالي.'
      if (learningProgress.completedLessonIds.includes(found.lesson.id)) return 'هذا الدرس مكتمل بالفعل.'
      setLessonFinishPending(true)
      return 'للتأكيد، قل «أكد إنهاء الدرس» أو استخدم زر التأكيد الظاهر. لم يُحفظ الإكمال بعد.'
    }
    if (intent === 'confirm-finish-lesson') {
      if (!lessonFinishPending || route.kind !== 'lesson') return 'لا يوجد إنهاء درس بانتظار التأكيد.'
      confirmFinishLesson()
      return 'تم تأكيد إنهاء الدرس وتحديث تقدمك.'
    }
    if (intent === 'next-question' || intent === 'previous-question' || intent === 'answer-first' || intent === 'answer-second' || intent === 'answer-third' || intent === 'request-submit-exam' || intent === 'confirm-submit-exam') {
      if (route.kind !== 'exam') return 'افتح اختبارًا أولًا لاستخدام أوامر الأسئلة والإجابات.'
      const exam = DEMO_EXAMS.find((item) => item.id === route.examId)
      if (!exam) return 'تعذر العثور على الاختبار الحالي.'
      if (activeExamAttemptId) return 'تم تسليم هذا الاختبار. افتح اختبارًا آخر لبدء محاولة جديدة.'
      const currentQuestion = exam.questions[examQuestionIndex]
      if (intent === 'next-question') { setExamQuestionIndex((index) => Math.min(index + 1, exam.questions.length - 1)); return `السؤال ${Math.min(examQuestionIndex + 2, exam.questions.length)} من ${exam.questions.length}.` }
      if (intent === 'previous-question') { setExamQuestionIndex((index) => Math.max(index - 1, 0)); return `السؤال ${Math.max(examQuestionIndex, 0) + 1} من ${exam.questions.length}.` }
      if (intent === 'answer-first' || intent === 'answer-second' || intent === 'answer-third') {
        if (currentQuestion.type === 'short-answer' || !currentQuestion.options) return 'السؤال الحالي يتطلب إجابة نصية؛ اكتبها في الحقل الظاهر.'
        const answerIndex = intent === 'answer-first' ? 0 : intent === 'answer-second' ? 1 : 2
        if (answerIndex >= currentQuestion.options.length) return 'لا توجد إجابة بهذا الترتيب في السؤال الحالي.'
        const answerValue = currentQuestion.type === 'true-false' ? (answerIndex === 0 ? 'true' : 'false') : String.fromCharCode(97 + answerIndex)
        setExamAnswers((answers) => ({ ...answers, [currentQuestion.id]: answerValue }))
        return `تم تحديد الإجابة ${answerIndex + 1} للسؤال الحالي. لم تُسلّم المحاولة.`
      }
      if (intent === 'request-submit-exam') {
        setExamSubmitPending(true)
        return 'راجع إجاباتك. قل «أكد تسليم الاختبار» أو اضغط زر التأكيد لإرسال المحاولة.'
      }
      if (!examSubmitPending) return 'اطلب تسليم الاختبار أولًا، ثم أكد التسليم صراحة.'
      confirmSubmitExam()
      return 'تم تسليم الاختبار وحفظ النتيجة على هذا الجهاز.'
    }
    return 'هذا الأمر غير متاح في السياق الحالي.'
  }, [activeExamAttemptId, confirmFinishLesson, confirmSubmitExam, examQuestionIndex, examSubmitPending, learningProgress, lessonFinishPending, navigateToPage, navigation.route, openCourse, openLesson])

  const backNavigation = useCallback(() => {
    if (!navigation.history.length) return 'لا توجد صفحة سابقة للعودة إليها.'
    dispatchNavigation({ type: 'back' })
    setNotice('تم الرجوع إلى الصفحة السابقة.')
    return 'تم الرجوع إلى الصفحة السابقة.'
  }, [navigation.history.length])
  const showHelp = useCallback(() => setHelpGuideOpen(true), [])
  const openVoiceTester = useCallback(() => {
    voiceOpenerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setVoiceTesterOpen(true)
    setMenuOpen(false)
    setNotice('')
  }, [])
  const openHeadTrackingTester = useCallback(() => {
    headTrackingOpenerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setHeadTrackingTesterOpen(true)
    setMenuOpen(false)
    setNotice('')
  }, [])
  const reportVoiceStatus = useCallback((status: string, command: string, action: string) => {
    const statusLabels: Record<string, string> = { unsupported: 'غير مدعوم', disabled: 'متوقف', listening: 'جاري الاستماع', reconnecting: 'جارٍ إعادة الاتصال', 'enabled-ready': 'مفعّل وجاهز', 'permission-needed': 'الميكروفون يحتاج إذنًا', 'fatal-error': 'تعذّر التشغيل' }
    setVoiceStatus(statusLabels[status] ?? status)
    if (command) setLastVoiceCommand(command)
    if (action) setLastVoiceAction(action)
  }, [])
  const reportHeadStatus = useCallback((status: { cameraStatus: string; faceStatus: string; calibrated: boolean; direction: HeadDirection; focusedItem: string; selectionPending: boolean }) => {
    setHeadStatus((current) => Object.keys(status).every((key) => current[key as keyof typeof current] === status[key as keyof typeof status]) ? current : status)
  }, [])
  const cancelPendingAction = useCallback(() => {
    if (examSubmitPending) { setExamSubmitPending(false); return 'تم إلغاء تأكيد تسليم الاختبار.' }
    if (lessonFinishPending) { setLessonFinishPending(false); return 'تم إلغاء تأكيد إنهاء الدرس.' }
    if (!headTrackingTesterOpen || !headStatus.selectionPending) return 'لا يوجد اختيار معلّق لإلغائه.'
    setCancelRequest((version) => version + 1)
    return 'تم إلغاء الاختيار المعلّق. بقيت الوجهة المركّزة كما هي.'
  }, [examSubmitPending, headStatus.selectionPending, headTrackingTesterOpen, lessonFinishPending])

  const setAssistivePage = assistive.setPage
  const assistiveHandlersRef = useRef({ navigateToPage, runEducationCommand, showHelp, backNavigation, cancelPendingAction })
  // Refresh the dispatch delegates when render-scoped callbacks change; registration below stays stable.
  useEffect(() => {
    assistiveHandlersRef.current = { navigateToPage, runEducationCommand, showHelp, backNavigation, cancelPendingAction }
  }, [navigateToPage, runEducationCommand, showHelp, backNavigation, cancelPendingAction])
  useEffect(() => { setAssistivePage(assistivePage) }, [setAssistivePage, assistivePage])

  useEffect(() => {
    const handlers = new Map<string, (payload?: Record<string, unknown>) => string | void>()
    handlers.set('demo.navigate', (payload) => {
      const page = payload?.page
      if (typeof page !== 'string' || !Object.hasOwn(VOICE_INTENT_PAGES, page) && !['home', 'courses', 'schedule', 'progress', 'control-center', 'settings', 'exams'].includes(page)) return 'الوجهة غير متاحة.'
      assistiveHandlersRef.current.navigateToPage(page as AppPage)
      return `تم الانتقال إلى ${PAGE_LABELS[page as AppPage]}.`
    })
    handlers.set('demo.activate-visible-target', (payload) => {
      const target = payload?.target
      if (!(target instanceof HTMLElement) || !target.isConnected) return 'لم يعد العنصر المحدد ظاهرًا.'
      target.click()
      return 'تم تفعيل العنصر المحدد.'
    })
    for (const action of DEMO_ASSISTIVE_ACTIONS.list()) {
      if (!action.id.startsWith('demo.command.')) continue
      const intent = action.id.slice('demo.command.'.length) as CommandIntent
      handlers.set(action.id, () => {
        if (intent === 'help') { assistiveHandlersRef.current.showHelp(); return 'تم فتح دليل التحكم.' }
        if (intent === 'available-commands') { assistiveHandlersRef.current.showHelp(); return 'تم فتح دليل الأوامر المتاحة.' }
        if (intent === 'back') return assistiveHandlersRef.current.backNavigation()
        if (intent === 'cancel') return assistiveHandlersRef.current.cancelPendingAction()
        return assistiveHandlersRef.current.runEducationCommand(intent)
      })
    }
    return [...handlers].map(([id, handler]) => registerAssistiveHandler(id, handler)).reduce((cleanup, unregister) => () => { cleanup(); unregister() }, () => {})
  }, [registerAssistiveHandler])

  const runAssistiveIntent = (intent: CommandIntent, matchedPhrase: string) => {
    const navigationPage = (VOICE_INTENT_PAGES as Partial<Record<CommandIntent, AppPage>>)[intent]
    const actionId = navigationPage ? 'demo.navigate' : `demo.command.${intent}`
    const result = assistive.input('voice').invoke(actionId, `voice:${intent}:${matchedPhrase}`, navigationPage ? { page: navigationPage } : { intent }, intent.startsWith('confirm-'))
    return result
  }
  const emergencyStop = useCallback(() => {
    setEmergencyStopVersion((version) => version + 1)
    setVoiceStatus('متوقف')
    setHeadStatus((current) => ({ ...current, cameraStatus: 'الكاميرا متوقفة', faceStatus: 'غير متصل', calibrated: false, selectionPending: false }))
    setNotice('تم إرسال أمر الإيقاف إلى الميكروفون والكاميرا.')
  }, [])
  const closeVoiceTester = useCallback(() => {
    setVoiceStatus('متوقف')
    setVoiceTesterOpen(false)
    const opener = voiceOpenerRef.current
    const target = isMobileNavigation && opener && sidebarRef.current?.contains(opener) ? menuButtonRef.current : opener
    window.requestAnimationFrame(() => { if (target?.isConnected) target.focus({ preventScroll: true }) })
  }, [isMobileNavigation])
  const closeHeadTrackingTester = useCallback(() => {
    setHeadStatus({ cameraStatus: 'الكاميرا متوقفة', faceStatus: 'غير متصل', calibrated: false, direction: 'neutral', focusedItem: PAGE_LABELS[activePage], selectionPending: false })
    setHeadTrackingTesterOpen(false)
    const opener = headTrackingOpenerRef.current
    const target = isMobileNavigation && opener && sidebarRef.current?.contains(opener) ? menuButtonRef.current : opener
    window.requestAnimationFrame(() => { if (target?.isConnected) target.focus({ preventScroll: true }) })
  }, [activePage, isMobileNavigation])

  return (
    <div className="app-shell">
      <aside id="demo-sidebar" ref={sidebarRef} className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`} aria-label="التنقل الرئيسي" aria-hidden={isMobileNavigation && !menuOpen} inert={isMobileNavigation && !menuOpen}>
        <a className="brand" href="#main" aria-label="مساحة تعلّم، الصفحة الرئيسية" onClick={() => navigateToPage('home')}>
          <span className="brand-mark"><Icon name="book" size={23} /></span>
          <span className="brand-copy"><strong>مساحة تعلّم</strong><small>منصتك، بطريقتك</small></span>
        </a>
        <div className="nav-label">القائمة الرئيسية</div>
        <nav className="primary-nav" aria-label="القائمة الرئيسية">
          {navItems.map((item) => <button key={item.page} data-assistive-page={item.page} className={`nav-item ${activePage === item.page ? 'active' : ''}`} onClick={(event) => { const source = event.detail === 0 ? 'keyboard' : 'pointer'; assistive.input(source).invoke('demo.navigate', `${source}:${item.page}:${++assistiveEventCounter.current}`, { page: item.page }) }} aria-current={activePage === item.page ? 'page' : undefined}><Icon name={item.icon} /><span>{PAGE_LABELS[item.page]}</span>{item.page === 'courses' && <span className="nav-count">٣</span>}</button>)}
        </nav>
        <div className="nav-label tools-label">أدوات التعلّم</div>
        <nav className="primary-nav" aria-label="أدوات التعلّم">
          <button data-assistive-page="control-center" className={`nav-item ${activePage === 'control-center' ? 'active' : ''}`} aria-current={activePage === 'control-center' ? 'page' : undefined} onClick={(event) => { const source = event.detail === 0 ? 'keyboard' : 'pointer'; assistive.input(source).invoke('demo.navigate', `${source}:control-center:${++assistiveEventCounter.current}`, { page: 'control-center' }) }}><Icon name="focus" /><span>{PAGE_LABELS['control-center']}</span></button>
          <button className={`nav-item ${voiceTesterOpen ? 'active' : ''}`} aria-pressed={voiceTesterOpen} onClick={openVoiceTester}><Icon name="mic" /><span>اختبار التحكم الصوتي</span></button>
          <button className={`nav-item ${headTrackingTesterOpen ? 'active' : ''}`} aria-pressed={headTrackingTesterOpen} onClick={openHeadTrackingTester}><Icon name="camera" /><span>اختبار تتبّع الرأس</span></button>
          <button data-assistive-page="settings" className={`nav-item ${activePage === 'settings' ? 'active' : ''}`} aria-current={activePage === 'settings' ? 'page' : undefined} onClick={(event) => { const source = event.detail === 0 ? 'keyboard' : 'pointer'; assistive.input(source).invoke('demo.navigate', `${source}:settings:${++assistiveEventCounter.current}`, { page: 'settings' }) }}><Icon name="settings" /><span>{PAGE_LABELS.settings}</span></button>
        </nav>
        <div className="sidebar-spacer" />
        <div className="accessibility-card"><span className="access-icon"><Icon name="sparkles" size={18} /></span><div><strong>تعلّم بطريقتك</strong><p>إعدادات وصول تناسبك</p></div><button className="icon-button small" aria-label="فتح إعدادات الوصول" onClick={() => navigateToPage('settings')}><Icon name="chevron" size={17} /></button></div>
        <button className="nav-item help-link" onClick={showHelp}><Icon name="help" /><span>دليل التحكم بدون استخدام اليدين</span></button>
        <button className="profile"><span className="avatar">م</span><span className="profile-copy"><strong>مريم أحمد</strong><small>الصف الثاني الثانوي</small></span><span className="profile-more">•••</span></button>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="topbar-start"><button ref={menuButtonRef} type="button" className="icon-button mobile-menu" aria-label={menuOpen ? 'إغلاق القائمة' : 'فتح القائمة'} aria-expanded={menuOpen} aria-controls="demo-sidebar" onClick={() => setMenuOpen((open) => !open)}><Icon name="menu" /></button><div className="breadcrumbs"><span>مساحة تعلّم</span><Icon name="chevron" size={15} /><strong>{PAGE_LABELS[activePage]}</strong></div></div>
          <div className="topbar-actions"><span className="date-label">الأحد، ٨ نوفمبر ٢٠٢٦</span><button className="icon-button search-button" aria-label="البحث"><Icon name="search" /></button><button className="icon-button notification-button" aria-label="الإشعارات، إشعاران غير مقروءين" onClick={() => setNotice('لديك إشعاران جديدان.') }><Icon name="bell" /><span className="notification-dot" /></button><span className="top-avatar" aria-hidden="true">م</span></div>
        </header>

        <main id="main" className="main-content">
          {helpGuideOpen && <HelpGuide onClose={() => setHelpGuideOpen(false)} />}
          <VoiceControl visible={voiceTesterOpen} availableIntents={DEMO_VOICE_INTENTS} onBack={closeVoiceTester} onNavigate={(intent) => navigateToPage(VOICE_INTENT_PAGES[intent])} onHelp={() => showHelp()} onBackNavigation={backNavigation} onCancel={cancelPendingAction} onEducationCommand={runEducationCommand} onAssistiveIntent={runAssistiveIntent} onNavigationSuccess={() => setVoiceTesterOpen(false)} onInputActiveChange={assistive.input('voice').setActive} emergencyStopVersion={emergencyStopVersion} onEmergencyStop={emergencyStop} onStatusChange={reportVoiceStatus} />
          {headTrackingTesterOpen && <Suspense fallback={<p role="status">جارٍ تحميل اختبار تتبّع الرأس…</p>}><HeadTrackingTester onClose={closeHeadTrackingTester} emergencyStopVersion={emergencyStopVersion} cancelRequest={cancelRequest} routeKey={JSON.stringify(navigation.route)} onStatusChange={reportHeadStatus} onInputActiveChange={assistive.input('head').setActive} onActivateTarget={(target, eventId) => target.dataset.assistivePage ? assistive.input('head').invoke('demo.navigate', eventId, { page: target.dataset.assistivePage }) : assistive.input('head').invoke('demo.activate-visible-target', eventId, { target })} /></Suspense>}
          {notice && <div className="notice-banner" role="status"><span>{notice}</span><button onClick={() => setNotice('')} aria-label="إغلاق التنبيه">×</button></div>}
          <NavigationPage page={activePage} route={navigation.route} progress={learningProgress} examAnswers={examAnswers} examQuestionIndex={examQuestionIndex} examSubmitPending={examSubmitPending} lessonFinishPending={lessonFinishPending} activeExamAttempt={learningProgress.attempts.find((attempt) => attempt.id === activeExamAttemptId) ?? null} voiceStatus={voiceStatus} cameraStatus={headStatus.cameraStatus} faceStatus={headStatus.faceStatus} calibrationStatus={headStatus.calibrated ? 'تمت المعايرة' : 'لم تتم المعايرة'} lastCommand={lastVoiceCommand} lastAction={lastVoiceAction} focusedItem={headStatus.focusedItem} onHelp={showHelp} onEmergencyStop={emergencyStop} onOpenVoice={openVoiceTester} onOpenHeadTracking={openHeadTrackingTester} onDemoAction={setNotice} onOpenCourse={openCourse} onBackToCourseList={() => navigateToPage('courses')} onContinueCourse={continueCourse} onOpenLesson={openLesson} onOpenExams={() => navigateToPage('exams')} onOpenExam={openExam} onSetAnswer={(questionId, answer) => setExamAnswers((answers) => ({ ...answers, [questionId]: answer }))} onQuestionIndex={setExamQuestionIndex} onRequestExamSubmit={() => setExamSubmitPending(true)} onConfirmExamSubmit={confirmSubmitExam} onCancelExamSubmit={() => setExamSubmitPending(false)} onRequestLessonFinish={() => setLessonFinishPending(true)} onConfirmLessonFinish={confirmFinishLesson} onCancelLessonFinish={() => setLessonFinishPending(false)}>
          <section className="welcome-row" aria-labelledby="welcome-title">
            <div><p className="eyebrow">الأحد، ٨ نوفمبر ٢٠٢٦ <span className="eyebrow-dot">•</span> الأسبوع الدراسي السادس</p><h1 id="welcome-title">صباح الخير يا مريم <span className="wave" aria-hidden="true">✦</span></h1><p className="welcome-subtitle">خطوة جديدة نحو هدفك، أنتِ تقومين بعمل رائع. 🌱</p></div>
            <button className="date-pill" onClick={() => setNotice('عرض خطة الأسبوع الدراسي السادس')}><Icon name="calendar" size={18} /><span>خطة هذا الأسبوع</span><Icon name="chevron" size={16} /></button>
          </section>

          <div className="dashboard-grid">
            <div className="dashboard-main">
              <section className="continue-card" aria-labelledby="continue-title">
                <div className="continue-content"><span className="continue-kicker"><Icon name="play" size={16} /> تابعي من حيث وصلتِ</span><h2 id="continue-title">{continueTarget?.course.title ?? 'أكملتِ جميع الدروس'}</h2><p>{continueTarget?.lesson?.title ?? 'يمكنك مراجعة مقرراتك'}</p><div className="continue-progress"><div className="progress-track"><span style={{ width: `${continueTarget ? educationMetrics.courses.find((item) => item.course.id === continueTarget.course.id)?.percent ?? 0 : 100}%` }} /></div><span>{continueTarget ? `${educationMetrics.courses.find((item) => item.course.id === continueTarget.course.id)?.percent ?? 0}٪` : '١٠٠٪'}</span></div><button className="button-primary" onClick={() => continueTarget?.lesson ? openLesson(continueTarget.course.id, continueTarget.lesson.id) : navigateToPage('courses')}><Icon name="play" size={18} /> متابعة التعلّم</button></div>
                <div className="continue-illustration" aria-hidden="true"><div className="illustration-orbit orbit-one"/><div className="illustration-orbit orbit-two"/><div className="code-window"><span className="window-dots">● ● ●</span><code><i>for</i> درس <b>in</b> رحلتك:<br/><span className="code-indent">تقدّم = تقدّم + ١</span><br/><em>اطبع</em>(&quot;أحسنتِ!&quot;)</code></div><div className="float-star">✳</div><div className="float-check"><Icon name="check" size={19} /></div></div>
              </section>

              <section className="section-block courses-section" aria-labelledby="courses-title"><div className="section-heading"><div><p className="section-kicker">رحلتك التعليمية</p><h2 id="courses-title">مقرراتك الدراسية</h2></div><button className="text-link" onClick={() => navigateToPage('courses')}>عرض الكل <Icon name="chevron" size={16} /></button></div>
                <div className="course-list">{courses.map((course) => <article className="course-card" key={course.id} onClick={() => openCourse(course.id)}><div className={`course-icon ${course.tone}`}>{course.initials}</div><div className="course-info"><div className="course-meta"><span>{course.category}</span><span className="meta-separator">·</span><span>{course.lessons}</span></div><h3>{course.title}</h3><div className="course-progress"><div className="progress-track"><span style={{ width: `${course.progress}%` }} /></div><span>{course.progress}٪</span></div></div><button className="course-open" aria-label={`فتح مقرر ${course.title}`} onClick={(event) => { event.stopPropagation(); openCourse(course.id) }}><Icon name="chevron" /></button></article>)}</div>
              </section>

              <section className="section-block bottom-grid"><div className="panel progress-panel"><div className="section-heading compact"><div><p className="section-kicker">إنجازاتك</p><h2>تقدّمك هذا الأسبوع</h2></div><span className="trend-badge">↑ ١٢٪</span></div><div className="weekly-summary"><div><strong>٧٫٥ <small>ساعات</small></strong><span>وقت التعلّم</span></div><div className="summary-divider"/><div><strong>٨ <small>دروس</small></strong><span>دروس مكتملة</span></div><div className="summary-divider"/><div><strong>٤ <small>أيام</small></strong><span>سلسلة التعلّم</span></div></div><div className="chart" role="img" aria-label="مخطط وقت التعلّم اليومي: من السبت إلى الجمعة"><div className="chart-grid"><i/><i/><i/></div>{[{d:'س',h:35},{d:'ح',h:62},{d:'ن',h:44},{d:'ث',h:82},{d:'ر',h:54},{d:'خ',h:70},{d:'ج',h:25}].map((bar,i)=><div className="chart-column" key={i}><span className={i===3?'bar active-bar':'bar'} style={{height:`${bar.h}%`}}/><small>{bar.d}</small></div>)}</div></div>
                <div className="panel quiz-panel"><div className="section-heading compact"><div><p className="section-kicker">تدريب تفاعلي</p><h2>الاختبارات التجريبية</h2></div><button className="bare-arrow" aria-label="عرض جميع الاختبارات" onClick={() => navigateToPage('exams')}><Icon name="chevron" /></button></div>{DEMO_EXAMS.slice(0, 2).map((exam) => <article className="quiz-item" key={exam.id}><div className="quiz-date"><strong>{exam.questions.length}</strong><span>أسئلة</span></div><div className="quiz-info"><h3>{exam.title}</h3><p>{DEMO_COURSES.find((course) => course.id === exam.courseId)?.title}</p></div><button type="button" className="course-open" aria-label={`بدء ${exam.title}`} onClick={() => openExam(exam.id)}><Icon name="chevron" /></button></article>)}<button type="button" className="all-notifications" onClick={() => navigateToPage('exams')}>فتح صفحة الاختبارات</button></div></section>
            </div>

            <aside className="dashboard-rail" aria-label="معلومات وأدوات مساعدة">
              <section className="control-card" aria-labelledby="control-title"><div className="control-heading"><div className="control-heading-icon"><Icon name="focus" size={20}/></div><div><span className="control-label">إمكانية الوصول</span><h2 id="control-title">التحكم بدون استخدام اليدين</h2></div><span className="live-dot" aria-label="الحالة الحالية" /></div><p className="control-description">تابعي حالة أدوات التحكم. لا يبدأ الميكروفون أو الكاميرا إلا بعد تفعيلهما يدويًا.</p><div className="status-list"><div className="status-row"><span className="status-icon mic-status"><Icon name="mic" size={17}/></span><span className="status-name">التحكم الصوتي</span><span className="status-value">{voiceStatus}</span></div><div className="status-row"><span className="status-icon camera-status"><Icon name="camera" size={17}/></span><span className="status-name">تتبّع الرأس</span><span className="status-value">{headStatus.cameraStatus}</span></div></div><div className="mode-box"><span>وضع التحكم الحالي</span><strong><span className="mode-icon"><Icon name="focus" size={16}/></span>{voiceStatus === 'جاري الاستماع' ? 'الأوامر الصوتية' : headStatus.cameraStatus === 'active' ? 'تتبّع الرأس' : 'غير مفعّل'}</strong></div><div className="focused-box"><span>العنصر المركّز حاليًا</span><strong>{headStatus.focusedItem}</strong></div><div className="voice-setting"><div><span className="setting-icon"><Icon name="volume" size={17}/></span><span>التغذية الراجعة الصوتية</span><small>غير متاحة حاليًا</small></div><button type="button" role="switch" aria-checked="false" aria-label="التغذية الراجعة الصوتية، غير متاحة حاليًا" className="switch" disabled><span /></button></div><button className="control-open" onClick={() => navigateToPage('control-center')}><span>فتح مركز التحكم</span><Icon name="arrow" size={17}/></button><div className="control-footer"><button onClick={emergencyStop} className="emergency-button"><Icon name="stop" size={17}/> إيقاف طارئ</button><button className="help-button" aria-label="فتح دليل التحكم" onClick={showHelp}><Icon name="help" size={18}/></button></div></section>

              <section className="panel notification-panel" aria-labelledby="notifications-title"><div className="section-heading compact"><div><p className="section-kicker">ابقَي على اطلاع</p><h2 id="notifications-title">آخر الإشعارات</h2></div><button className="notification-count" aria-label="إشعاران جديدان">٢</button></div><article className="notification-item"><span className="notification-icon assignment"><Icon name="book" size={17}/></span><div><h3>درس جديد متاح</h3><p>أُضيف درس «الحلقات التكرارية» إلى مقرر بايثون.</p><time>منذ ٣٠ دقيقة</time></div></article><article className="notification-item"><span className="notification-icon reminder"><Icon name="calendar" size={17}/></span><div><h3>تذكير بموعد اختبار</h3><p>اختبار الرياضيات بعد ٤ أيام. استعدّي!</p><time>أمس، ٤:١٥ م</time></div></article><button className="all-notifications" onClick={() => setNotice('هذه أحدث الإشعارات لديك.')}>عرض كل الإشعارات <Icon name="chevron" size={15}/></button></section>

              <section className="teacher-note"><span className="note-quote">“</span><p>كل خطوة صغيرة تقرّبك من هدف كبير. استمري، أنتِ قادرة!</p><div><span className="teacher-avatar">ن</span><span><strong>أ. نورة</strong><small>معلمتك</small></span><span className="note-leaf">✳</span></div></section>
            </aside>
          </div>
          <footer className="page-footer"><span>© ٢٠٢٦ مساحة تعلّم</span><span>مصمّمة لتعلّم يناسبك <span className="footer-heart">♥</span></span></footer>
          </NavigationPage>
        </main>
      </div>
    </div>
  )
}

export default App
