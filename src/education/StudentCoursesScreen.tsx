import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { m } from 'motion/react'
import { dsStaggerContainerProps, dsStaggerItemVariants } from '../components/ui/motionPresets'
import { StudentCoursesError, joinClassByCode, loadStudentCourseProgress, loadStudentCourses, loadStudentInvitations, respondToClassInvitation, type StudentClassInvitation, type StudentCourse, type StudentCourseProgress } from '../data/studentCoursesProvider'
import StudentCourseLessonsScreen from './StudentCourseLessonsScreen'
import StudentAssessmentsScreen from './StudentAssessmentsScreen'
import { useAssistiveControl } from '../assistive/AssistiveControlProvider'
import type { AssistiveInputSource } from '../assistive/assistiveControl'
import { extractNamedVoiceTarget, matchUniqueTitle } from '../assistive/voiceTargetMatching'
import { itemAtPosition } from './studentVoiceActions'
import './StudentExperience.css'

type LoadState =
  | { status: 'loading' }
  | { status: 'success'; courses: StudentCourse[] }
  | { status: 'empty'; courses: [] }
  | { status: 'error' }
  | { status: 'access-denied' }

export default function StudentCoursesScreen() {
  const [hasAnimatedCourseList, setHasAnimatedCourseList] = useState(false)
  const assistive = useAssistiveControl()
  const registerAssistiveHandler = assistive.registerHandler
  const dispatchAssistiveAction = assistive.dispatch
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [retry, setRetry] = useState(0)
  const [progressRetry, setProgressRetry] = useState(0)
  const [search, setSearch] = useState('')
  const [selectedCourse, setSelectedCourse] = useState<StudentCourse | null>(null)
  const [initialLessonId, setInitialLessonId] = useState<string | null>(null)
  const [destination, setDestination] = useState<'courses' | 'assessments' | 'classes'>('courses')
  const [courseProgress, setCourseProgress] = useState<Record<string, StudentCourseProgress>>({})
  const [progressStatus, setProgressStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [progressFocusRequest, setProgressFocusRequest] = useState(0)
  const [invitations, setInvitations] = useState<StudentClassInvitation[]>([])
  const [joinCode, setJoinCode] = useState('')
  const [classMessage, setClassMessage] = useState('')
  const [classError, setClassError] = useState('')
  const [classBusy, setClassBusy] = useState(false)
  const [invitationsReady, setInvitationsReady] = useState(false)
  const [invitationsFailed, setInvitationsFailed] = useState(false)
  const displayedCoursesRef = useRef<StudentCourse[]>([])
  const backNavigationSequence = useRef(0)
  const selectedCourseRef = useRef(selectedCourse)
  const destinationRef = useRef(destination)
  const activeView = selectedCourse ? `course:${selectedCourse.id}` : destination
  const previousView = useRef(activeView)

  useEffect(() => {
    selectedCourseRef.current = selectedCourse
    destinationRef.current = destination
  }, [destination, selectedCourse])

  useEffect(() => {
    const unregisterCourses = registerAssistiveHandler('student.open-courses', () => {
      setSelectedCourse(null)
      setInitialLessonId(null)
      setDestination('courses')
      return 'تم فتح مقرراتي.'
    })
    const unregisterClasses = registerAssistiveHandler('student.open-invitations', () => {
      setSelectedCourse(null)
      setInitialLessonId(null)
      setDestination('classes')
      return 'تم فتح صفوفي.'
    })
    const unregisterAssessments = registerAssistiveHandler('student.open-assessments', () => {
      setSelectedCourse(null)
      setInitialLessonId(null)
      setDestination('assessments')
      return 'تم فتح قائمة التقييمات المنشورة.'
    })
    const unregisterBackToCourses = registerAssistiveHandler('student.back-to-courses', () => {
      setSelectedCourse(null)
      setInitialLessonId(null)
      setDestination('courses')
      return 'تمت العودة إلى قائمة المقررات.'
    })
    const unregisterBack = registerAssistiveHandler('student.back-section', () => {
      if (selectedCourseRef.current) {
        setSelectedCourse(null)
        setInitialLessonId(null)
        return 'تمت العودة إلى قائمة المقررات.'
      }
      if (destinationRef.current !== 'courses') {
        setDestination('courses')
        return 'تمت العودة إلى مقرراتي.'
      }
      return 'أنت في صفحة مقرراتي.'
    })
    return () => { unregisterBack(); unregisterBackToCourses(); unregisterAssessments(); unregisterClasses(); unregisterCourses() }
  }, [registerAssistiveHandler])

  useEffect(() => {
    if (destination !== 'courses' || selectedCourse) return
    return registerAssistiveHandler('student.open-course-by-name', (payload) => {
      const query = extractNamedVoiceTarget(String(payload?.matchedPhrase ?? ''), 'course')
      if (!query) return 'اذكر اسم المقرر كاملًا بعد أمر الفتح.'
      const match = matchUniqueTitle(displayedCoursesRef.current, query)
      if (match.status !== 'matched') return match.status === 'ambiguous' ? 'اسم المقرر يطابق أكثر من نتيجة؛ لم أفتح أي مقرر.' : 'لم أجد مقررًا ظاهرًا بهذا الاسم ضمن النتائج الحالية.'
      setInitialLessonId(null)
      setSelectedCourse(match.item)
      return `تم فتح مقرر ${match.item.title}.`
    })
  }, [destination, registerAssistiveHandler, selectedCourse])

  useEffect(() => {
    let current = true
    Promise.resolve().then(() => loadStudentCourses())
      .then((result) => { if (current) setState(result) })
      .catch((error: unknown) => {
        if (!current) return
        setState({ status: error instanceof StudentCoursesError && error.kind === 'access-denied' ? 'access-denied' : 'error' })
      })
    return () => { current = false }
  }, [retry])

  useEffect(() => {
    if (state.status !== 'success') return
    let current = true
    Promise.resolve().then(() => loadStudentCourseProgress(state.courses)).then((rows) => {
      if (current) { setCourseProgress(rows); setProgressStatus('ready') }
    }).catch(() => {
      if (current) setProgressStatus('error')
    })
    return () => { current = false }
  }, [progressRetry, state])

  useEffect(() => {
    let current = true
    loadStudentInvitations().then((rows) => { if (current) { setInvitations(rows); setInvitationsFailed(false); setInvitationsReady(true) } }).catch(() => { if (current) { setClassError('تعذر تحميل دعوات الصفوف.'); setInvitationsFailed(true); setInvitationsReady(true) } })
    return () => { current = false }
  }, [retry])

  useEffect(() => {
    if (previousView.current === activeView) return
    previousView.current = activeView
    const heading = document.querySelector<HTMLElement>('.student-courses-main .education-page h1')
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }) }
  }, [activeView])

  const retryLoad = () => {
    setState({ status: 'loading' })
    setInvitationsReady(false)
    setInvitationsFailed(false)
    setRetry((value) => value + 1)
  }

  const handleStudentBack = useCallback((source: AssistiveInputSource = 'pointer') => {
    dispatchAssistiveAction({ actionId: 'student.open-courses', source, eventId: `student-back:${++backNavigationSequence.current}` })
    setInitialLessonId(null)
    setProgressRetry((value) => value + 1)
  }, [dispatchAssistiveAction])
  const handleAssessmentsBack = useCallback((source: AssistiveInputSource = 'pointer') => {
    dispatchAssistiveAction({ actionId: 'student.open-courses', source, eventId: `student-back:${++backNavigationSequence.current}` })
  }, [dispatchAssistiveAction])

  async function joinWithCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setClassBusy(true); setClassError(''); setClassMessage('')
    try { await joinClassByCode(joinCode); setJoinCode(''); setClassMessage('أُرسل طلب الانضمام. سيظهر الصف بعد موافقة المعلم.'); }
    catch (error) { setClassError(error instanceof StudentCoursesError && error.kind === 'access-denied' ? 'لا يملك الحساب صلاحية طلب الانضمام.' : 'تعذر قبول الرمز أو إرسال الطلب. تحقق من الرمز وحاول مجددًا.') }
    finally { setClassBusy(false) }
  }

  async function answerInvitation(invitation: StudentClassInvitation, accept: boolean) {
    setClassBusy(true); setClassError(''); setClassMessage('')
    try {
      await respondToClassInvitation(invitation.id, accept)
      setClassMessage(accept ? `انضممت إلى صف ${invitation.className}.` : `رُفضت دعوة صف ${invitation.className}.`)
      setInvitations((rows) => rows.filter((row) => row.id !== invitation.id))
      if (accept) retryLoad()
    } catch (error) { setClassError(error instanceof StudentCoursesError && error.kind === 'access-denied' ? 'انتهت الجلسة أو لا تملك صلاحية الرد على هذه الدعوة.' : 'تعذر تسجيل الرد. حدّث الصفحة قبل إعادة المحاولة.') }
    finally { setClassBusy(false) }
  }

  const displayedCourses = useMemo(() => state.status === 'success'
    ? state.courses
      .filter((course) => `${course.title} ${course.description}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))
      .sort((left, right) => Number(Boolean(courseProgress[right.id]?.nextLessonId)) - Number(Boolean(courseProgress[left.id]?.nextLessonId)) || left.title.localeCompare(right.title, 'ar'))
    : [], [courseProgress, search, state])
  useEffect(() => { displayedCoursesRef.current = displayedCourses }, [displayedCourses])

  useEffect(() => {
    if (destination !== 'courses' || selectedCourse || state.status !== 'success') return
    const registrations: Array<() => void> = []
    ;([1, 2, 3] as const).forEach((position) => {
      if (displayedCourses.length < position) return
      const actionId = `student.open-${['first', 'second', 'third'][position - 1]}-course`
      registrations.push(registerAssistiveHandler(actionId, () => {
        const course = itemAtPosition(displayedCoursesRef.current, position)
        if (!course) return 'لا توجد مقررات كافية ظاهرة لهذا الأمر.'
        setInitialLessonId(null)
        setSelectedCourse(course)
        return `تم فتح المقرر ${course.title}.`
      }))
    })
    return () => registrations.reverse().forEach((unregister) => unregister())
  }, [destination, displayedCourses.length, registerAssistiveHandler, selectedCourse, state.status])

  useEffect(() => {
    if (state.status !== 'success' || state.courses.length === 0) return
    return registerAssistiveHandler('student.open-progress', () => {
      setSelectedCourse(null)
      setDestination('courses')
      setSearch('')
      setProgressFocusRequest((request) => request + 1)
      return 'تم فتح ملخص تقدم المقررات المتاحة.'
    })
  }, [registerAssistiveHandler, state])

  useEffect(() => {
    if (progressFocusRequest === 0 || destination !== 'courses' || selectedCourse || state.status !== 'success') return
    const summary = document.querySelector<HTMLElement>('[data-student-progress-summary]')
    if (summary) {
      summary.focus({ preventScroll: true })
      summary.scrollIntoView({ block: 'center' })
    }
  }, [destination, progressFocusRequest, selectedCourse, state])

  if (selectedCourse) return <StudentCourseLessonsScreen key={selectedCourse.id} course={selectedCourse} initialLessonId={initialLessonId} onBack={handleStudentBack} />
  if (destination === 'assessments') return <StudentAssessmentsScreen onBack={handleAssessmentsBack} />

  if (destination === 'classes') return <section className="destination-page education-page" aria-labelledby="student-classes-title" aria-busy={classBusy || !invitationsReady}>
    <p className="section-kicker">مساحة الطالب</p>
    <h1 id="student-classes-title">صفوفي</h1>
    <p className="destination-description">انضم إلى صف باستخدام رمز الدعوة، وتابع دعوات المعلمين المعلّقة.</p>
    <section className="management-panel management-dashboard" aria-labelledby="student-class-join-title">
      <h2 id="student-class-join-title">الانضمام إلى صف</h2>
      <form className="education-form" onSubmit={(event) => void joinWithCode(event)}>
        <label htmlFor="class-join-code">رمز الانضمام إلى صف</label>
        <input id="class-join-code" dir="ltr" value={joinCode} onChange={(event) => setJoinCode(event.target.value)} required minLength={8} maxLength={48} autoComplete="off" />
        <button className="destination-action" type="submit" disabled={classBusy}>{classBusy ? 'جارٍ الإرسال…' : 'طلب الانضمام'}</button>
      </form>
      <section className="student-invitations" aria-labelledby="student-invitations-title" aria-busy={!invitationsReady}>
        <h2 id="student-invitations-title">دعوات الصفوف</h2>
        {!invitationsReady && <p className="education-empty" role="status" aria-live="polite">جارٍ تحميل الدعوات…</p>}
        {invitationsReady && invitationsFailed && <div className="education-load-error" role="alert"><p>{classError || 'تعذر تحميل دعوات الصفوف.'}</p><button type="button" className="destination-action" onClick={retryLoad}>إعادة المحاولة</button></div>}
        {invitationsReady && !invitationsFailed && invitations.length === 0 && <p className="education-empty" role="status">لا توجد دعوات صفوف معلّقة حاليًا.</p>}
        {invitations.map((invitation) => <article className="student-invitation" key={invitation.id}>
          <div><h3>دعوة إلى {invitation.className}</h3><p>تنتهي {new Date(invitation.expiresAt).toLocaleDateString('ar-EG')}</p></div>
          <div className="student-assessment-controls"><button className="destination-action" type="button" disabled={classBusy} onClick={() => void answerInvitation(invitation, true)}>قبول</button><button className="destination-action secondary" type="button" disabled={classBusy} onClick={() => void answerInvitation(invitation, false)}>رفض</button></div>
        </article>)}
      </section>
      {classError && !invitationsFailed && <p className="education-load-error" role="alert">{classError}</p>}
      {classMessage && <p className="student-progress-status" role="status" aria-live="polite">{classMessage}</p>}
    </section>
  </section>

  return <section className="destination-page education-page" aria-labelledby="student-courses-title" aria-busy={state.status === 'loading'}>
    <p className="section-kicker">مساحة الطالب</p>
    <h1 id="student-courses-title">مقرراتي</h1>
    <p className="destination-description">تعرض هذه القائمة المقررات المنشورة المتاحة لحسابك وفق تسجيلك وصلاحيات قاعدة البيانات.</p>

    {state.status === 'loading' && <p className="education-empty" role="status" aria-live="polite">جارٍ تحميل المقررات…</p>}
    {state.status === 'access-denied' && <div role="alert" className="education-load-error"><p>تعذر التحقق من صلاحية الوصول إلى المقررات. سجّل الدخول مجددًا أو تواصل مع مسؤول المنصة.</p><button type="button" className="destination-action" onClick={retryLoad}>إعادة المحاولة</button></div>}
    {state.status === 'error' && <div role="alert" className="education-load-error"><p>تعذر تحميل المقررات الآن. تحقق من الاتصال ثم أعد المحاولة.</p><button type="button" className="destination-action" onClick={retryLoad}>إعادة المحاولة</button></div>}
    {state.status === 'empty' && <p className="education-empty" role="status">لا توجد مقررات منشورة متاحة لهذا الحساب حاليًا.</p>}

    {state.status === 'success' && <>
      <label className="student-course-search">البحث في مقرراتك<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="اسم المقرر أو وصفه" /></label>
      {progressStatus === 'loading' && <p role="status">جارٍ تحميل تقدم المقررات…</p>}
      {progressStatus === 'error' && <div className="education-load-error" role="alert"><p>تعذر تحميل تقدم المقررات.</p><button type="button" className="destination-action" onClick={() => setProgressRetry((value) => value + 1)}>إعادة المحاولة</button></div>}
      {displayedCourses.length ? <m.div {...dsStaggerContainerProps} initial={hasAnimatedCourseList ? false : 'hidden'} onAnimationStart={() => setHasAnimatedCourseList(true)} className="destination-course-grid" aria-live="polite">
        {displayedCourses.map((course, index) => <m.article custom={index} variants={dsStaggerItemVariants} className="destination-course" key={course.id}>
          <div className="destination-course-heading">
            <span className="course-subject-icon" aria-hidden="true">{course.iconKey ?? '◇'}</span>
            <div><h2>{course.title}</h2><p>{course.description}</p></div>
            <span className="destination-course-status">منشور</span>
          </div>
          {(() => {
            const progress = courseProgress[course.id]
            const percent = progress?.percent ?? 0
            return <div className="student-course-progress" aria-label={`تقدم ${course.title}`} data-student-progress-summary tabIndex={-1}>
              <span>{progressStatus === 'ready' ? `${progress?.completedLessons ?? 0} من ${progress?.totalLessons ?? 0} دروس مكتملة · ${percent}٪` : 'ملخص تقدم المقرر'}</span>
              <progress max={100} value={percent} aria-label={`نسبة التقدم في ${course.title}: ${percent} بالمئة`} />
              {progress?.nextLessonTitle && <span>الدرس غير المكتمل التالي: {progress.nextLessonTitle}</span>}
            </div>
          })()}
          <button type="button" className="destination-action" onClick={() => {
            const nextLessonId = courseProgress[course.id]?.nextLessonId ?? null
            setInitialLessonId(nextLessonId)
            setSelectedCourse(course)
          }}>{courseProgress[course.id]?.nextLessonId ? 'متابعة الدرس' : 'فتح المقرر'}</button>
        </m.article>)}
      </m.div> : <p className="education-empty" role="status">لا توجد مقررات تطابق البحث.</p>}
    </>}
  </section>
}

