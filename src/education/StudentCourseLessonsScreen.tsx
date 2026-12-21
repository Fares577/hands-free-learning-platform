import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { completeStudentLesson, loadStudentCourseLessons, StudentLessonsError, type StudentCourseLearning, type StudentLesson } from '../data/studentLessonsProvider'
import type { StudentCourse } from '../data/studentCoursesProvider'
import { useAssistiveControl } from '../assistive/AssistiveControlProvider'
import type { AssistiveInputSource } from '../assistive/assistiveControl'
import { extractNamedVoiceTarget, matchUniqueTitle } from '../assistive/voiceTargetMatching'
import { adjacentItem, itemAtPosition } from './studentVoiceActions'

type LoadState = { status: 'loading' } | { status: 'error' } | { status: 'access-denied' } | { status: 'success' | 'empty'; data: StudentCourseLearning }

export default function StudentCourseLessonsScreen({ course, onBack, initialLessonId = null }: { course: StudentCourse; onBack: (source?: AssistiveInputSource) => void; initialLessonId?: string | null }) {
  const assistive = useAssistiveControl()
  const registerAssistiveHandler = assistive.registerHandler
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [retry, setRetry] = useState(0)
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null)
  const [confirmLessonId, setConfirmLessonId] = useState<string | null>(null)
  const [completingLessonId, setCompletingLessonId] = useState<string | null>(null)
  const [completionMessage, setCompletionMessage] = useState('')
  const [completionError, setCompletionError] = useState(false)
  const previousLessonId = useRef(selectedLessonId)
  const initialLessonApplied = useRef(false)

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => loadStudentCourseLessons(course))
      .then((result) => { if (active) setState(result) })
      .catch((error: unknown) => {
        if (active) setState({ status: error instanceof StudentLessonsError && error.kind === 'access-denied' ? 'access-denied' : 'error' })
      })
    return () => { active = false }
  }, [course, retry])

  useEffect(() => {
    if (previousLessonId.current === selectedLessonId) return
    previousLessonId.current = selectedLessonId
    const heading = document.querySelector<HTMLElement>('.student-courses-main .student-learning-page h1')
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }) }
  }, [selectedLessonId])

  const lessons = useMemo(() => state.status === 'success' || state.status === 'empty'
    ? state.data.modules.flatMap((module) => module.lessons)
    : [], [state])
  const selectedLesson = lessons.find((lesson) => lesson.id === selectedLessonId) ?? null

  useEffect(() => {
    if (initialLessonApplied.current || !initialLessonId || !lessons.length) return
    initialLessonApplied.current = true
    if (!lessons.some((lesson) => lesson.id === initialLessonId && !lesson.completed)) return
    const frame = window.requestAnimationFrame(() => setSelectedLessonId(initialLessonId))
    return () => window.cancelAnimationFrame(frame)
  }, [initialLessonId, lessons])

  useEffect(() => registerAssistiveHandler('student.open-lesson-by-name', (payload) => {
    const query = extractNamedVoiceTarget(String(payload?.matchedPhrase ?? ''), 'lesson')
    if (!query) return 'اذكر اسم الدرس كاملًا بعد أمر الفتح.'
    const match = matchUniqueTitle(lessons, query)
    if (match.status !== 'matched') return match.status === 'ambiguous' ? 'اسم الدرس يطابق أكثر من نتيجة في هذا المقرر؛ لم أفتح أي درس.' : 'لم أجد درسًا ظاهرًا بهذا الاسم في المقرر الحالي.'
    setSelectedLessonId(match.item.id)
    setConfirmLessonId(null)
    return `تم فتح درس ${match.item.title}.`
  }), [lessons, registerAssistiveHandler])

  useEffect(() => registerAssistiveHandler('student.back-section', () => {
    if (selectedLessonId) {
      setSelectedLessonId(null)
      setConfirmLessonId(null)
      return 'تمت العودة إلى قائمة دروس المقرر.'
    }
    onBack('voice')
    return 'تمت العودة إلى قائمة المقررات.'
  }), [onBack, registerAssistiveHandler, selectedLessonId])

  const retryLoad = () => {
    setState({ status: 'loading' })
    setRetry((value) => value + 1)
  }

  const confirmCompletion = useCallback(async (lesson: StudentLesson) => {
    if (lesson.completed || completingLessonId) return
    setCompletingLessonId(lesson.id)
    setCompletionMessage('')
    setCompletionError(false)
    try {
      const result = await completeStudentLesson(course.id, lesson.id)
      const refreshed = await loadStudentCourseLessons(course)
      setState(refreshed)
      setConfirmLessonId(null)
      setCompletionMessage(result.status === 'completed'
        ? `تم حفظ إكمال الدرس. تقدمك في المقرر الآن ${refreshed.data.percent}٪.`
        : `هذا الدرس مسجل كمكتمل بالفعل. تقدمك في المقرر ${refreshed.data.percent}٪.`)
    } catch (error) {
      setCompletionError(true)
      setCompletionMessage(error instanceof StudentLessonsError && error.kind === 'access-denied'
        ? 'تعذر حفظ الإكمال لأن صلاحية الوصول لم تعد متاحة. حدّث الصفحة أو ارجع إلى قائمة المقررات.'
        : 'تعذر حفظ الإكمال الآن. تحقق من الاتصال ثم أعد المحاولة.')
    } finally {
      setCompletingLessonId(null)
    }
  }, [course, completingLessonId])

  useEffect(() => {
    if (state.status !== 'success' && state.status !== 'empty') return
    const registrations: Array<() => void> = []
    const register = (actionId: string, handler: () => string) => registrations.push(registerAssistiveHandler(actionId, handler))
    if (!selectedLessonId && lessons.length > 0) register('student.open-first-lesson', () => {
      const lesson = itemAtPosition(lessons, 1)
      if (!lesson) return 'لا توجد دروس منشورة في هذا المقرر.'
      setSelectedLessonId(lesson.id)
      setConfirmLessonId(null)
      setCompletionMessage('')
      return `تم فتح الدرس ${lesson.title}.`
    })
    if (selectedLesson) {
      const previous = adjacentItem(lessons, selectedLesson.id, -1)
      const next = adjacentItem(lessons, selectedLesson.id, 1)
      if (previous) register('student.previous-lesson', () => {
        setSelectedLessonId(previous.id)
        setConfirmLessonId(null)
        setCompletionMessage('')
        return `تم فتح الدرس السابق: ${previous.title}.`
      })
      if (next) register('student.next-lesson', () => {
        setSelectedLessonId(next.id)
        setConfirmLessonId(null)
        setCompletionMessage('')
        return `تم فتح الدرس التالي: ${next.title}.`
      })
      if (!selectedLesson.completed && completingLessonId !== selectedLesson.id && confirmLessonId !== selectedLesson.id) register('student.request-finish-lesson', () => {
        setConfirmLessonId(selectedLesson.id)
        return 'ظهر تأكيد إنهاء الدرس. قل «أكد إنهاء الدرس» للحفظ أو «إلغاء» للإلغاء.'
      })
      if (confirmLessonId === selectedLesson.id && completingLessonId !== selectedLesson.id) {
        register('student.confirm-finish-lesson', () => {
          void confirmCompletion(selectedLesson)
          return 'جارٍ حفظ إكمال الدرس.'
        })
        register('student.cancel-submit-exam', () => {
          setConfirmLessonId(null)
          return 'أُلغي تأكيد إنهاء الدرس.'
        })
      }
    }
    return () => registrations.reverse().forEach((unregister) => unregister())
  }, [completingLessonId, confirmCompletion, confirmLessonId, lessons, registerAssistiveHandler, selectedLesson, selectedLessonId, state.status])

  return <section className="destination-page education-page student-learning-page" aria-labelledby="student-learning-title" aria-busy={state.status === 'loading'}>
    <button type="button" className="education-back" onClick={selectedLesson ? () => { setSelectedLessonId(null); setConfirmLessonId(null) } : (event) => onBack(event.detail === 0 ? 'keyboard' : 'pointer')}>
      {selectedLesson ? 'العودة إلى دروس المقرر' : 'العودة إلى مقرراتي'}
    </button>
    <p className="section-kicker">{course.title}</p>
    <h1 id="student-learning-title">{selectedLesson?.title ?? 'الوحدات والدروس'}</h1>
    <p className="destination-description">{selectedLesson?.description ?? course.description}</p>

    {state.status === 'loading' && <p className="education-empty" role="status" aria-live="polite">جارٍ تحميل محتوى المقرر وتقدمك…</p>}
    {state.status === 'access-denied' && <div className="education-load-error" role="alert"><p>لم يعد هذا المقرر أو محتواه متاحًا لهذا الحساب.</p><button type="button" className="destination-action" onClick={retryLoad}>إعادة المحاولة</button></div>}
    {state.status === 'error' && <div className="education-load-error" role="alert"><p>تعذر تحميل الدروس الآن. تحقق من الاتصال ثم أعد المحاولة.</p><button type="button" className="destination-action" onClick={retryLoad}>إعادة المحاولة</button></div>}
    {state.status === 'empty' && <p className="education-empty" role="status">هذا المقرر متاح، لكن لا توجد به دروس منشورة حاليًا.</p>}

    {(state.status === 'success' || state.status === 'empty') && <>
      <div className="student-course-progress" aria-label={`تقدم المقرر ${state.data.percent} بالمئة`}>
        <span>{state.data.completedLessons} من {state.data.totalLessons} دروس مكتملة · {state.data.percent}٪</span>
        <progress max={100} value={state.data.percent} aria-label={`نسبة التقدم في ${course.title}`} />
      </div>
      {completionMessage && <p className={completionError ? 'education-load-error' : 'student-progress-status'} role={completionError ? 'alert' : 'status'} aria-live="polite">{completionMessage}</p>}

      {selectedLesson ? <StudentLessonContent
        lesson={selectedLesson}
        lessonIndex={lessons.findIndex((lesson) => lesson.id === selectedLesson.id) + 1}
        totalLessons={lessons.length}
        completedCount={state.data.completedLessons}
        percent={state.data.percent}
        confirmPending={confirmLessonId === selectedLesson.id}
        busy={completingLessonId === selectedLesson.id}
        onRequestComplete={() => { setCompletionMessage(''); setConfirmLessonId(selectedLesson.id) }}
        onConfirmComplete={() => { void confirmCompletion(selectedLesson) }}
        onCancelComplete={() => setConfirmLessonId(null)}
        onPrevious={() => { const index = lessons.findIndex((lesson) => lesson.id === selectedLesson.id); setSelectedLessonId(lessons[index - 1]?.id ?? selectedLesson.id); setConfirmLessonId(null) }}
        onNext={() => { const index = lessons.findIndex((lesson) => lesson.id === selectedLesson.id); setSelectedLessonId(lessons[index + 1]?.id ?? selectedLesson.id); setConfirmLessonId(null) }}
        hasPrevious={lessons.findIndex((lesson) => lesson.id === selectedLesson.id) > 0}
        hasNext={lessons.findIndex((lesson) => lesson.id === selectedLesson.id) < lessons.length - 1}
      /> : <div className="student-module-list">
        {state.data.modules.map((module) => <section className="unit-card" key={module.id} aria-labelledby={`module-${module.id}`}>
          <h2 id={`module-${module.id}`}>{module.title}</h2>
          {module.description && <p>{module.description}</p>}
          {module.lessons.length ? <ol className="student-lesson-list">{module.lessons.map((lesson) => <li className={lesson.completed ? 'student-lesson-row is-complete' : 'student-lesson-row'} key={lesson.id}>
            <div><h3>{lesson.title}</h3><p>{lesson.description} · {lesson.durationMinutes} دقائق</p></div>
            <span>{lesson.completed ? 'مكتمل' : 'متاح'}</span>
            <button type="button" className="destination-action secondary" onClick={() => { setSelectedLessonId(lesson.id); setCompletionMessage('') }}>{lesson.completed ? 'مراجعة الدرس' : 'فتح الدرس'}</button>
          </li>)}</ol> : <p className="education-empty">لا توجد دروس منشورة في هذه الوحدة.</p>}
        </section>)}
      </div>}
    </>}
  </section>
}

function StudentLessonContent({
  lesson, lessonIndex, totalLessons, completedCount, percent, confirmPending, busy,
  onRequestComplete, onConfirmComplete, onCancelComplete, onPrevious, onNext, hasPrevious, hasNext,
}: {
  lesson: StudentLesson; lessonIndex: number; totalLessons: number; completedCount: number; percent: number
  confirmPending: boolean; busy: boolean; onRequestComplete: () => void; onConfirmComplete: () => void; onCancelComplete: () => void
  onPrevious: () => void; onNext: () => void; hasPrevious: boolean; hasNext: boolean
}) {
  return <article className="student-lesson-content" aria-labelledby="student-lesson-heading">
    <h2 id="student-lesson-heading" className="visually-hidden">{lesson.title}</h2>
    <div className="lesson-meta"><span>المدة التقديرية: {lesson.durationMinutes} دقائق</span><span>الدرس {lessonIndex} من {totalLessons}</span><span>{lesson.completed ? 'مكتمل' : 'قيد التعلّم'}</span></div>
    <div className="student-course-progress"><span>{completedCount} من {totalLessons} دروس · تقدم المقرر {percent}٪</span><progress max={100} value={percent} aria-label={`نسبة التقدم في المقرر ${percent} بالمئة`} /></div>
    {lesson.contents.length ? <div className="lesson-content">{lesson.contents.map((block) => <div className="student-content-block" key={block.id}>
      {block.contentType !== 'text' && <h3>{labelForContentType(block.contentType)}</h3>}
      <p>{block.body}</p>
    </div>)}</div> : <p className="education-empty" role="status">لا يتوفر نص إضافي لهذا الدرس.</p>}
    {lesson.attachments.length > 0 && <section className="student-lesson-attachments" aria-labelledby="student-attachments-heading">
      <h3 id="student-attachments-heading">مرفقات الدرس</h3>
      <ul>{lesson.attachments.map((attachment) => <li key={attachment.id}>
        {attachment.mimeType.startsWith('image/') ? <a href={attachment.url} target="_blank" rel="noopener noreferrer"><img src={attachment.url} alt={`مرفق الدرس: ${attachment.displayName}`} loading="lazy" /><span>{attachment.displayName}</span></a>
          : attachment.mimeType.startsWith('audio/') ? <div><span>{attachment.displayName}</span><audio controls preload="none" src={attachment.url} aria-label={`تشغيل ${attachment.displayName}`} /></div>
            : attachment.mimeType.startsWith('video/') ? <div><span>{attachment.displayName}</span><video controls preload="metadata" playsInline src={attachment.url} aria-label={`تشغيل ${attachment.displayName}`} /></div>
              : <a href={attachment.url} target="_blank" rel="noopener noreferrer">فتح {attachment.displayName} ({formatBytes(attachment.sizeBytes)})</a>}
      </li>)}</ul>
    </section>}
    {confirmPending && <div className="action-confirmation" role="alert"><p>هل أكملت الدرس وتريد حفظه كمكتمل؟</p><button type="button" onClick={onConfirmComplete} disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'تأكيد إكمال الدرس'}</button><button type="button" onClick={onCancelComplete} disabled={busy}>إلغاء</button></div>}
    <div className="lesson-actions">
      <button type="button" className="destination-action secondary" onClick={onPrevious} disabled={!hasPrevious}>الدرس السابق</button>
      <button type="button" className="destination-action" onClick={onRequestComplete} disabled={lesson.completed || busy}>{lesson.completed ? 'تم إكمال الدرس' : 'إنهاء الدرس'}</button>
      <button type="button" className="destination-action secondary" onClick={onNext} disabled={!hasNext}>الدرس التالي</button>
    </div>
  </article>
}

function labelForContentType(type: StudentLesson['contentType']) {
  return ({ text: 'محتوى الدرس', pdf: 'مستند', image: 'صورة', video: 'فيديو', presentation: 'عرض تقديمي', audio: 'تسجيل صوتي' })[type]
}

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes < 1) return ''
  return bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} كيلوبايت` : `${(bytes / (1024 * 1024)).toFixed(1)} ميغابايت`
}
