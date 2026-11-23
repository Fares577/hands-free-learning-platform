import { useEffect, useRef, useState } from 'react'
import {
  loadStudentAssessmentDetail, loadStudentAssessmentReview, loadStudentAssessments, saveStudentAssessmentAnswer,
  startOrResumeAssessmentAttempt, submitStudentAssessmentAttempt, StudentAssessmentsError,
  type ActiveAssessmentAttempt, type AssessmentQuestion, type AssessmentResponse,
  type AssessmentReview, type AssessmentResult, type StudentAssessment,
} from '../data/studentAssessmentsProvider'
import '../App.css'
import { useAssistiveControl } from '../assistive/AssistiveControlProvider'

type ListState = { status: 'loading' } | { status: 'success'; assessments: StudentAssessment[] } | { status: 'empty' } | { status: 'error' | 'access-denied' }
type DetailState = { status: 'loading' } | { status: 'ready'; questions: AssessmentQuestion[] } | { status: 'error' | 'access-denied' }
type Outcome = { result: AssessmentResult; review: AssessmentReview[] }

function failureKind(error: unknown): 'access-denied' | 'error' {
  return error instanceof StudentAssessmentsError && error.kind === 'access-denied' ? 'access-denied' : 'error'
}

export default function StudentAssessmentsScreen({ onBack }: { onBack: () => void }) {
  const assistive = useAssistiveControl()
  const registerAssistiveHandler = assistive.registerHandler
  const [list, setList] = useState<ListState>({ status: 'loading' })
  const [listRetry, setListRetry] = useState(0)
  const [selected, setSelected] = useState<StudentAssessment | null>(null)
  const [detail, setDetail] = useState<DetailState>({ status: 'loading' })
  const [attempt, setAttempt] = useState<ActiveAssessmentAttempt | null>(null)
  const [currentIndex, setCurrentIndex] = useState(0)
  const [draft, setDraft] = useState<AssessmentResponse | null>(null)
  const [saving, setSaving] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [savedQuestionIds, setSavedQuestionIds] = useState<string[]>([])
  const [error, setError] = useState('')
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const activeView = !selected ? 'list' : outcome ? 'result' : attempt ? 'attempt' : 'detail'
  const previousView = useRef(activeView)

  useEffect(() => {
    if (previousView.current === activeView) return
    previousView.current = activeView
    const target = activeView === 'attempt'
      ? document.querySelector<HTMLElement>('.student-courses-main .student-assessment-attempt input[type="radio"], .student-courses-main #assessment-response')
      : document.querySelector<HTMLElement>(activeView === 'result' ? '#assessment-result-title' : '.student-courses-main .education-page h1')
    if (!target) return
    if (target.tagName === 'H1' || target.tagName === 'H2') target.tabIndex = -1
    target.focus({ preventScroll: true })
  }, [activeView])

  useEffect(() => {
    let active = true
    loadStudentAssessments().then((result) => {
      if (active) setList(result.status === 'empty' ? { status: 'empty' } : { status: 'success', assessments: result.assessments })
    }).catch((reason: unknown) => { if (active) setList({ status: failureKind(reason) }) })
    return () => { active = false }
  }, [listRetry])

  useEffect(() => {
    if (!selected) return
    let active = true
    loadStudentAssessmentDetail(selected).then(async (result) => {
      if (!active) return
      setDetail({ status: 'ready', questions: result.questions })
      if (selected.latestAttempt?.status === 'submitted') {
        const review = await loadStudentAssessmentReview(selected.latestAttempt.id, selected.latestAttempt)
        if (active) setOutcome({ result: { score: selected.latestAttempt.score ?? 0, maxScore: selected.latestAttempt.maxScore ?? 0, submittedAt: selected.latestAttempt.submittedAt ?? '' }, review })
      }
    })
      .catch((reason: unknown) => { if (active) setDetail({ status: failureKind(reason) }) })
    return () => { active = false }
  }, [selected])

  const question = detail.status === 'ready' ? detail.questions[currentIndex] : undefined
  const savedResponse = question ? attempt?.responses.find((response) => response.questionId === question.id) : undefined
  const currentResponse = draft?.questionId === question?.id ? draft : savedResponse
  const isSaved = Boolean(question && savedQuestionIds.includes(question.id) && draft?.questionId !== question.id)

  async function begin() {
    if (!selected) return
    setError(''); setSaving(true)
    try {
      const active = await startOrResumeAssessmentAttempt(selected)
      setAttempt(active); setSavedQuestionIds(active.responses.map((response) => response.questionId))
      setCurrentIndex(0)
    } catch (reason) { setError(messageFor(reason)) }
    finally { setSaving(false) }
  }

  function setResponse(next: AssessmentResponse) { setDraft(next); setError('') }

  async function saveAnswer() {
    if (!attempt || !question || !currentResponse || saving) return
    setSaving(true); setError('')
    try {
      await saveStudentAssessmentAnswer(attempt.attempt.id, question, currentResponse)
      setAttempt((previous) => previous ? { ...previous, responses: [...previous.responses.filter((row) => row.questionId !== question.id), currentResponse] } : previous)
      setSavedQuestionIds((previous) => previous.includes(question.id) ? previous : [...previous, question.id])
      setDraft(null)
    } catch (reason) { setError(messageFor(reason)) }
    finally { setSaving(false) }
  }

  async function submit() {
    if (!attempt || submitting || !window.confirm('هل تريد تسليم الاختبار الآن؟ لن تتمكن من تعديل الإجابات بعد التسليم.')) return
    setSubmitting(true); setError('')
    try {
      const submitted = await submitStudentAssessmentAttempt(attempt.attempt.id)
      setOutcome(submitted); setAttempt(null)
      setListRetry((value) => value + 1)
    } catch (reason) {
      if (reason instanceof StudentAssessmentsError && reason.kind === 'already-submitted') {
        setError('يبدو أن المحاولة سُلّمت بالفعل. ارجع إلى قائمة الاختبارات لتحديث النتيجة.')
        setListRetry((value) => value + 1)
      } else setError(messageFor(reason))
    } finally { setSubmitting(false) }
  }

  function returnToList() {
    setSelected(null); setAttempt(null); setOutcome(null); setError('')
    setListRetry((value) => value + 1)
  }

  useEffect(() => registerAssistiveHandler('student.back-section', () => {
    if (selected) {
      returnToList()
      return 'تمت العودة إلى قائمة التقييمات.'
    }
    onBack()
    return 'تمت العودة إلى مقرراتي.'
  }), [onBack, registerAssistiveHandler, selected])

  function openAssessment(assessment: StudentAssessment) {
    setDetail({ status: 'loading' }); setError(''); setAttempt(null); setOutcome(null); setCurrentIndex(0); setDraft(null); setSavedQuestionIds([])
    setSelected(assessment)
  }

  function reloadList() {
    setList({ status: 'loading' })
    setListRetry((value) => value + 1)
  }

  if (selected) return <section className="destination-page education-page" aria-labelledby="student-assessment-title" aria-busy={detail.status === 'loading'}>
    <button className="destination-action secondary" type="button" onClick={returnToList}>العودة إلى الاختبارات</button>
    <p className="section-kicker">اختبارات الطالب</p>
    <h1 id="student-assessment-title">{selected.title}</h1>
    <p className="destination-description">{selected.description || 'اختبار منشور متاح لحسابك.'} · المدة المحددة: {selected.durationMinutes} دقيقة</p>
    {detail.status === 'loading' && <p role="status" className="education-empty">جارٍ تحميل تفاصيل الاختبار…</p>}
    {detail.status === 'access-denied' && <div role="alert" className="education-load-error">لا تملك صلاحية الوصول إلى هذا الاختبار.</div>}
    {detail.status === 'error' && <div role="alert" className="education-load-error">تعذر تحميل الاختبار. <button type="button" onClick={() => setSelected({ ...selected })}>إعادة المحاولة</button></div>}
    {detail.status === 'ready' && selected.latestAttempt?.status !== 'submitted' && !outcome && !attempt && <>
      <p>عدد الأسئلة: {detail.questions.length}. لن تظهر الإجابات الصحيحة إلا بعد التسليم.</p>
      <button className="destination-action" type="button" onClick={begin} disabled={saving || detail.questions.length === 0} aria-busy={saving}>
        {saving ? 'جارٍ بدء المحاولة…' : selected.latestAttempt?.status === 'in_progress' ? 'استكمال المحاولة' : 'بدء الاختبار'}
      </button>
      {detail.questions.length === 0 && <p role="status" className="education-empty">لا توجد أسئلة متاحة في هذا الاختبار.</p>}
    </>}
    {detail.status === 'ready' && attempt && question && <div className="student-assessment-attempt">
      <p role="status" aria-live="polite">السؤال {currentIndex + 1} من {detail.questions.length} · {isSaved ? 'تم حفظ الإجابة' : 'الإجابة غير محفوظة'}</p>
      <progress max={detail.questions.length} value={currentIndex + 1} aria-label={`تقدم الاختبار: السؤال ${currentIndex + 1} من ${detail.questions.length}`} />
      {question.type === 'short_answer' ? <label className="student-assessment-text-answer" htmlFor="assessment-response">{question.prompt}
        <textarea id="assessment-response" maxLength={20000} value={currentResponse?.text ?? ''} onChange={(event) => setResponse({ questionId: question.id, optionId: null, text: event.target.value })} />
      </label> : <fieldset className="exam-question"><legend>{question.prompt}</legend>
        {question.options.map((option) => <label className="exam-option" key={option.id}>
          <input type="radio" name={`question-${question.id}`} checked={currentResponse?.optionId === option.id} onChange={() => setResponse({ questionId: question.id, optionId: option.id, text: null })} />
          <span>{option.text}</span>
        </label>)}
      </fieldset>}
      <div className="student-assessment-controls">
        <button className="destination-action" type="button" onClick={saveAnswer} disabled={saving || !currentResponse || isSaved} aria-busy={saving}>{saving ? 'جارٍ الحفظ…' : 'حفظ الإجابة'}</button>
        <button className="destination-action secondary" type="button" onClick={() => { setDraft(null); setCurrentIndex((value) => Math.max(0, value - 1)) }} disabled={currentIndex === 0 || saving || Boolean(draft)}>السابق</button>
        <button className="destination-action secondary" type="button" onClick={() => { setDraft(null); setCurrentIndex((value) => Math.min(detail.questions.length - 1, value + 1)) }} disabled={currentIndex >= detail.questions.length - 1 || saving || Boolean(draft)}>التالي</button>
      </div>
      <p>الإجابات المحفوظة: {attempt.responses.length} من {detail.questions.length}.</p>
      <button className="destination-action" type="button" onClick={submit} disabled={submitting || saving || Boolean(draft)} aria-busy={submitting}>{submitting ? 'جارٍ التسليم…' : 'تسليم الاختبار'}</button>
    </div>}
    {outcome && <div aria-labelledby="assessment-result-title">
      <h2 id="assessment-result-title">نتيجة الاختبار</h2>
      <p className="exam-score">النتيجة: {outcome.result.score} من {outcome.result.maxScore}</p>
      {outcome.review.map((item, index) => <article className="exam-review" key={item.questionId}>
        <h3>السؤال {index + 1}: {item.prompt}</h3>
        <p>{item.correct ? 'إجابة صحيحة' : 'إجابة غير صحيحة'}</p>
        <p>إجابتك: {item.selectedOption ?? item.responseText ?? 'لا توجد إجابة'}</p>
        {item.correctOption && <p>الإجابة الصحيحة: {item.correctOption}</p>}
        {item.explanation && <p>التوضيح: {item.explanation}</p>}
      </article>)}
    </div>}
    {error && <p role="alert" className="education-load-error">{error}</p>}
  </section>

  return <section className="destination-page education-page" aria-labelledby="student-assessments-title" aria-busy={list.status === 'loading'}>
    <button className="destination-action secondary" type="button" onClick={onBack}>العودة إلى مقرراتي</button>
    <p className="section-kicker">مساحة الطالب</p><h1 id="student-assessments-title">اختباراتي</h1>
    <p className="destination-description">الاختبارات المنشورة والمتاحة لهذا الحساب وفق صلاحيات قاعدة البيانات.</p>
    {list.status === 'loading' && <p role="status" className="education-empty">جارٍ تحميل الاختبارات…</p>}
    {list.status === 'empty' && <p role="status" className="education-empty">لا توجد اختبارات منشورة متاحة حاليًا.</p>}
    {(list.status === 'error' || list.status === 'access-denied') && <div role="alert" className="education-load-error"><p>{list.status === 'access-denied' ? 'تعذر التحقق من صلاحية الوصول.' : 'تعذر تحميل الاختبارات الآن.'}</p><button type="button" onClick={reloadList}>إعادة المحاولة</button></div>}
    {list.status === 'success' && <div className="exam-list">{list.assessments.map((assessment) => <article className="exam-card" key={assessment.id}>
      <h2>{assessment.title}</h2><p>{assessment.description || 'اختبار منشور'} · {assessment.durationMinutes} دقيقة</p>
      {assessment.latestAttempt?.status === 'submitted' && <p>لديك نتيجة سابقة: {assessment.latestAttempt.score} من {assessment.latestAttempt.maxScore}</p>}
      {assessment.latestAttempt?.status === 'in_progress' && <p>لديك محاولة قيد التنفيذ.</p>}
      <button type="button" className="destination-action" onClick={() => openAssessment(assessment)}>{assessment.latestAttempt?.status === 'in_progress' ? 'استكمال / فتح' : assessment.latestAttempt?.status === 'submitted' ? 'فتح تفاصيل الاختبار' : 'عرض التعليمات'}</button>
    </article>)}</div>}
  </section>
}

function messageFor(error: unknown): string {
  if (!(error instanceof StudentAssessmentsError)) return 'تعذر إكمال الطلب. تحقق من الاتصال ثم أعد المحاولة.'
  switch (error.kind) {
    case 'access-denied': return 'انتهت الجلسة أو رفضت صلاحيات الوصول هذا الطلب. سجّل الدخول مجددًا.'
    case 'invalid-answer': return 'الإجابة غير مقبولة. راجع الاختيار وحاول الحفظ مجددًا.'
    case 'invalid-attempt': return 'المحاولة غير صالحة أو لم تعد متاحة.'
    case 'already-submitted': return 'تم تسليم هذه المحاولة بالفعل.'
    default: return 'تعذر الاتصال بالخدمة. لم يتم تأكيد حفظ الإجابة؛ أعد المحاولة عند استقرار الاتصال.'
  }
}
