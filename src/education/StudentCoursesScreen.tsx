import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { StudentCoursesError, joinClassByCode, loadStudentCourses, loadStudentInvitations, respondToClassInvitation, type StudentClassInvitation, type StudentCourse } from '../data/studentCoursesProvider'
import StudentCourseLessonsScreen from './StudentCourseLessonsScreen'
import StudentAssessmentsScreen from './StudentAssessmentsScreen'
import { useAssistiveControl } from '../assistive/AssistiveControlProvider'
import { extractNamedVoiceTarget, matchUniqueTitle } from '../assistive/voiceTargetMatching'
import '../App.css'
import './StudentExperience.css'

type LoadState =
  | { status: 'loading' }
  | { status: 'success'; courses: StudentCourse[] }
  | { status: 'empty'; courses: [] }
  | { status: 'error' }
  | { status: 'access-denied' }

export default function StudentCoursesScreen() {
  const assistive = useAssistiveControl()
  const registerAssistiveHandler = assistive.registerHandler
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [retry, setRetry] = useState(0)
  const [search, setSearch] = useState('')
  const [selectedCourse, setSelectedCourse] = useState<StudentCourse | null>(null)
  const [showAssessments, setShowAssessments] = useState(false)
  const [invitations, setInvitations] = useState<StudentClassInvitation[]>([])
  const [joinCode, setJoinCode] = useState('')
  const [classMessage, setClassMessage] = useState('')
  const [classError, setClassError] = useState('')
  const [classBusy, setClassBusy] = useState(false)
  const [invitationsReady, setInvitationsReady] = useState(false)
  const [invitationsFailed, setInvitationsFailed] = useState(false)
  const displayedCoursesRef = useRef<StudentCourse[]>([])
  const activeView = selectedCourse ? `course:${selectedCourse.id}` : showAssessments ? 'assessments' : 'courses'
  const previousView = useRef(activeView)
  const activeViewRef = useRef(activeView)
  const sectionHistoryRef = useRef<string[]>([])
  const focusedSectionRef = useRef<string | null>(null)

  useEffect(() => { activeViewRef.current = activeView }, [activeView])

  useEffect(() => {
    const cleanups: Array<() => void> = []
    const allowedSections = ['student-courses-title', 'student-class-title', 'student-invitations-title']
    const focusSection = (sectionId: string, remember = true) => {
      if (!allowedSections.includes(sectionId)) return false
      const heading = document.getElementById(sectionId)
      if (!heading || !heading.closest('.student-courses-main')) return false
      if (remember && focusedSectionRef.current && focusedSectionRef.current !== sectionId) {
        sectionHistoryRef.current.push(focusedSectionRef.current)
        if (sectionHistoryRef.current.length > 20) sectionHistoryRef.current.shift()
      }
      focusedSectionRef.current = sectionId
      heading.setAttribute('tabindex', '-1')
      heading.scrollIntoView({ block: 'start', behavior: 'auto' })
      heading.focus({ preventScroll: true })
      return true
    }
    const register = (id: string, handler: (payload?: Record<string, unknown>) => string | void) => {
      cleanups.push(registerAssistiveHandler(id, handler))
    }
    register('student.focus-workspace-section', (payload) => {
      const sectionId = payload?.sectionId
      if (typeof sectionId !== 'string' || !focusSection(sectionId)) return 'القسم المطلوب غير متاح في العرض الحالي.'
      return 'تم التركيز على قسم الطالب المطلوب.'
    })
    register('student.open-courses', () => {
      setSelectedCourse(null)
      setShowAssessments(false)
      window.requestAnimationFrame(() => { focusSection('student-courses-title') })
      return 'تم فتح مقرراتي.'
    })
    register('student.open-invitations', () => {
      setSelectedCourse(null)
      setShowAssessments(false)
      window.requestAnimationFrame(() => {
        if (!focusSection('student-invitations-title')) return
      })
      return 'تم فتح قسم دعوات الصفوف.'
    })
    register('student.open-assessments', () => {
      setSelectedCourse(null)
      setShowAssessments(true)
      return 'تم فتح قائمة التقييمات المنشورة.'
    })
    register('student.back-section', () => {
      if (activeViewRef.current === 'assessments') {
        setShowAssessments(false)
        return 'تمت العودة إلى مقرراتي.'
      }
      if (activeViewRef.current.startsWith('course:')) {
        setSelectedCourse(null)
        return 'تمت العودة إلى قائمة المقررات.'
      }
      const previousSection = sectionHistoryRef.current.pop()
      if (!previousSection || !focusSection(previousSection, false)) return 'لا يوجد قسم سابق متاح للعودة إليه.'
      return 'تمت العودة إلى القسم السابق.'
    })
    return () => cleanups.reverse().forEach((cleanup) => cleanup())
  }, [registerAssistiveHandler])

  useEffect(() => registerAssistiveHandler('student.open-course-by-name', (payload) => {
    const query = extractNamedVoiceTarget(String(payload?.matchedPhrase ?? ''), 'course')
    if (!query) return 'اذكر اسم المقرر كاملًا بعد أمر الفتح.'
    const match = matchUniqueTitle(displayedCoursesRef.current, query)
    if (match.status !== 'matched') return match.status === 'ambiguous' ? 'اسم المقرر يطابق أكثر من نتيجة؛ لم أفتح أي مقرر.' : 'لم أجد مقررًا ظاهرًا بهذا الاسم ضمن النتائج الحالية.'
    setShowAssessments(false)
    setSelectedCourse(match.item)
    return `تم فتح مقرر ${match.item.title}.`
  }), [registerAssistiveHandler])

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

  const handleStudentBack = useCallback(() => setSelectedCourse(null), [])
  const handleAssessmentsBack = useCallback(() => setShowAssessments(false), [])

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
    ? state.courses.filter((course) => `${course.title} ${course.description}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))
    : [], [search, state])
  useEffect(() => { displayedCoursesRef.current = displayedCourses }, [displayedCourses])

  if (selectedCourse) return <StudentCourseLessonsScreen key={selectedCourse.id} course={selectedCourse} onBack={handleStudentBack} />
  if (showAssessments) return <StudentAssessmentsScreen onBack={handleAssessmentsBack} />

  return <section className="destination-page education-page" aria-labelledby="student-courses-title" aria-busy={state.status === 'loading'}>
    <p className="section-kicker">مساحة الطالب</p>
    <h1 id="student-courses-title">مقرراتي</h1>
    <p className="destination-description">تعرض هذه القائمة المقررات المنشورة المتاحة لحسابك وفق تسجيلك وصلاحيات قاعدة البيانات.</p>
    <button type="button" className="destination-action secondary" onClick={() => setShowAssessments(true)}>فتح اختباراتي</button>
    <section className="management-panel management-dashboard" aria-labelledby="student-class-title">
      <h2 id="student-class-title">صفوفي</h2>
      <form className="education-form" onSubmit={(event) => void joinWithCode(event)}><label htmlFor="class-join-code">رمز الانضمام إلى صف</label><input id="class-join-code" dir="ltr" value={joinCode} onChange={(event) => setJoinCode(event.target.value)} required minLength={8} maxLength={48} autoComplete="off" /><button className="destination-action" type="submit" disabled={classBusy}>{classBusy ? 'جارٍ الإرسال…' : 'طلب الانضمام'}</button></form>
      <section className="student-invitations" aria-labelledby="student-invitations-title" aria-busy={!invitationsReady}>
        <h3 id="student-invitations-title">دعوات الصفوف</h3>
        {!invitationsReady && <p className="education-empty" role="status" aria-live="polite">جارٍ تحميل الدعوات…</p>}
        {invitationsReady && !invitationsFailed && invitations.length === 0 && <p className="education-empty" role="status">لا توجد دعوات صفوف معلّقة حاليًا.</p>}
        {invitations.map((invitation) => <article className="student-invitation" key={invitation.id}><div><h4>دعوة إلى {invitation.className}</h4><p>تنتهي {new Date(invitation.expiresAt).toLocaleDateString('ar-EG')}</p></div><div className="student-assessment-controls"><button className="destination-action" type="button" disabled={classBusy} onClick={() => void answerInvitation(invitation, true)}>قبول الدعوة</button><button className="destination-action secondary" type="button" disabled={classBusy} onClick={() => void answerInvitation(invitation, false)}>رفض الدعوة</button></div></article>)}
      </section>
      {classError && <p className="education-load-error" role="alert">{classError}</p>}{classMessage && <p className="student-progress-status" role="status">{classMessage}</p>}
    </section>

    {state.status === 'loading' && <p className="education-empty" role="status" aria-live="polite">جارٍ تحميل المقررات…</p>}
    {state.status === 'access-denied' && <div role="alert" className="education-load-error"><p>تعذر التحقق من صلاحية الوصول إلى المقررات. سجّل الدخول مجددًا أو تواصل مع مسؤول المنصة.</p><button type="button" className="destination-action" onClick={retryLoad}>إعادة المحاولة</button></div>}
    {state.status === 'error' && <div role="alert" className="education-load-error"><p>تعذر تحميل المقررات الآن. تحقق من الاتصال ثم أعد المحاولة.</p><button type="button" className="destination-action" onClick={retryLoad}>إعادة المحاولة</button></div>}
    {state.status === 'empty' && <p className="education-empty" role="status">لا توجد مقررات منشورة متاحة لهذا الحساب حاليًا.</p>}

    {state.status === 'success' && <>
      <label className="student-course-search">البحث في مقرراتك<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="اسم المقرر أو وصفه" /></label>
      {displayedCourses.length ? <div className="destination-course-grid" aria-live="polite">
        {displayedCourses.map((course) => <article className="destination-course" key={course.id}>
          <div className="destination-course-heading">
            <span className="course-subject-icon" aria-hidden="true">{course.iconKey ?? '◇'}</span>
            <div><h2>{course.title}</h2><p>{course.description}</p></div>
            <span className="destination-course-status">منشور</span>
          </div>
          <button type="button" className="destination-action" onClick={() => setSelectedCourse(course)}>فتح الوحدات والدروس</button>
        </article>)}
      </div> : <p className="education-empty" role="status">لا توجد مقررات تطابق البحث.</p>}
    </>}
  </section>
}

