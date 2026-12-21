import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  createDraftAssessment, deleteDraftAssessmentQuestion, loadDraftAssessmentEditor, publishDraftAssessment,
  moveDraftAssessmentQuestion, saveDraftAssessmentQuestion, saveDraftAssessmentSettings, validateAssessmentEditor,
  TeacherManagementError, type AssessmentEditor, type ManagedAssessment, type ManagedCourseVersion,
  type NewAssessmentQuestion,
} from '../data/teacherManagementProvider'

type QuestionDraft = {
  type: NewAssessmentQuestion['type']
  prompt: string
  points: string
  options: string
  correctIndex: string
  acceptedAnswers: string
  explanation: string
}

const blankQuestion: QuestionDraft = {
  type: 'multiple_choice', prompt: '', points: '1', options: '', correctIndex: '', acceptedAnswers: '', explanation: '',
}

function messageFor(error: unknown): string {
  if (!(error instanceof TeacherManagementError)) return 'تعذر إكمال الإجراء. تحقق من الاتصال ثم أعد المحاولة.'
  if (error.kind === 'access-denied') return 'رُفض الوصول. تأكد من أنك تملك صلاحية إدارة هذا المقرر.'
  if (error.kind === 'not-draft') return 'لم تعد هذه المسودة قابلة للتحرير أو النشر.'
  if (error.kind === 'conflict') return 'تغيرت المسودة منذ تحميلها. أعد تحميلها قبل متابعة التحرير لتجنب الكتابة فوق تعديل آخر.'
  if (error.kind === 'invalid') return 'راجع العنوان والمدة والأسئلة والاختيارات ومفتاح الإجابة.'
  return 'تعذر الاتصال بالخدمة. لم يُؤكد حفظ التغييرات؛ أعد تحميل المسودة قبل إعادة المحاولة.'
}

function statusLabel(status: string): string {
  if (status === 'draft') return 'مسودة'
  if (status === 'published') return 'منشور'
  if (status === 'retired') return 'مستبدل بإصدار أحدث'
  return status
}

function toQuestionDraft(question: AssessmentEditor['questions'][number]): QuestionDraft {
  return {
    type: question.type as QuestionDraft['type'],
    prompt: question.prompt,
    points: String(question.points),
    options: question.options.map((option) => option.text).join('\n'),
    correctIndex: question.type === 'short_answer' ? '' : String(question.options.findIndex((option) => option.id === question.correctOptionId) + 1),
    acceptedAnswers: question.acceptedAnswers.join('\n'),
    explanation: question.explanation,
  }
}

export default function TeacherAssessmentManagement({
  version,
  assessments,
  loading,
  readOnly,
  onRefresh,
  onStateChange,
}: {
  version: ManagedCourseVersion
  assessments: ManagedAssessment[]
  loading: boolean
  readOnly: boolean
  onRefresh: () => Promise<void>
  onStateChange: (state: { id: string; setupDirty: boolean; questionDirty: boolean }) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [createDirty, setCreateDirty] = useState(false)
  const [editor, setEditor] = useState<AssessmentEditor | null>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [duration, setDuration] = useState('20')
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null)
  const [questionDraft, setQuestionDraft] = useState<QuestionDraft>(blankQuestion)
  const [questionDirty, setQuestionDirty] = useState(false)
  const [pendingSelection, setPendingSelection] = useState<ManagedAssessment | null>(null)
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)
  const [publishPreview, setPublishPreview] = useState<{ editor: AssessmentEditor; issues: string[] } | null>(null)
  const [previewOpen, setPreviewOpen] = useState(false)

  const settingsDirty = Boolean(editor && (
    title !== editor.title || description !== editor.description || Number(duration) !== editor.durationMinutes
  ))
  const isDirty = settingsDirty || questionDirty || createDirty
  const eligibleParent = version.status === 'draft' || version.status === 'published'
  const pointsTotal = useMemo(() => editor?.questions.reduce((sum, question) => sum + question.points, 0) ?? 0, [editor])

  useEffect(() => {
    onStateChange({ id: editor?.id ?? '', setupDirty: createDirty || settingsDirty, questionDirty })
  }, [createDirty, editor?.id, onStateChange, questionDirty, settingsDirty])

  useEffect(() => {
    if (!isDirty) return
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnBeforeUnload)
    return () => window.removeEventListener('beforeunload', warnBeforeUnload)
  }, [isDirty])

  function applyEditor(next: AssessmentEditor) {
    setEditor(next)
    setTitle(next.title)
    setDescription(next.description)
    setDuration(String(next.durationMinutes))
    setEditingQuestionId(null)
    setQuestionDraft(blankQuestion)
    setQuestionDirty(false)
    setPendingDelete(null)
  }

  async function openEditor(item: ManagedAssessment) {
    if (editor?.id === item.id) return
    if (isDirty) { setPendingSelection(item); return }
    setBusy(true); setError(''); setNotice(''); setPublishPreview(null)
    try { applyEditor(await loadDraftAssessmentEditor(item.id)) }
    catch (reason) { setError(messageFor(reason)) }
    finally { setBusy(false) }
  }

  async function confirmSelection() {
    if (!pendingSelection) return
    const target = pendingSelection
    setPendingSelection(null)
    setBusy(true); setError(''); setNotice('')
    try { applyEditor(await loadDraftAssessmentEditor(target.id)) }
    catch (reason) { setError(messageFor(reason)) }
    finally { setBusy(false) }
  }

  async function createAssessment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (settingsDirty || questionDirty) { setError('احفظ التغييرات الحالية أو ألغِها قبل إنشاء اختبار آخر.'); return }
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    setBusy(true); setError(''); setNotice('')
    try {
      const id = await createDraftAssessment(version, String(form.get('title') ?? ''), String(form.get('description') ?? ''), Number(form.get('duration')))
      await onRefresh()
      applyEditor(await loadDraftAssessmentEditor(id))
      setCreateDirty(false)
      formElement.reset()
      setNotice('أُنشئت المسودة وحُفظت. يمكنك متابعة تحريرها بعد العودة إلى هذا الإصدار.')
    } catch (reason) { setError(messageFor(reason)) }
    finally { setBusy(false) }
  }

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor || !settingsDirty || questionDirty) return
    setBusy(true); setError(''); setNotice('')
    try {
      await saveDraftAssessmentSettings(editor, { title, description, durationMinutes: Number(duration) })
      applyEditor(await loadDraftAssessmentEditor(editor.id))
      await onRefresh()
      setNotice('حُفظت إعدادات المسودة.')
    } catch (reason) { setError(messageFor(reason)) }
    finally { setBusy(false) }
  }

  function editQuestion(questionId: string) {
    const question = editor?.questions.find((item) => item.id === questionId)
    if (!question) return
    setEditingQuestionId(question.id)
    setQuestionDraft(toQuestionDraft(question))
    setQuestionDirty(false)
    setError('')
  }

  function cancelQuestionEdit() {
    setEditingQuestionId(null)
    setQuestionDraft(blankQuestion)
    setQuestionDirty(false)
  }

  async function saveQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor) return
    const options = questionDraft.options.split('\n').map((value) => value.trim()).filter(Boolean)
    const acceptedAnswers = questionDraft.acceptedAnswers.split('\n').map((value) => value.trim()).filter(Boolean)
    const candidate: NewAssessmentQuestion = {
      type: questionDraft.type,
      prompt: questionDraft.prompt,
      points: Number(questionDraft.points),
      options: questionDraft.type === 'short_answer' ? [] : options,
      correctOptionIndex: questionDraft.correctIndex ? Number(questionDraft.correctIndex) - 1 : undefined,
      acceptedAnswers,
      explanation: questionDraft.explanation,
    }
    const parsedOptions = candidate.options ?? []
    if (!candidate.prompt.trim()) { setError('أدخل نص السؤال قبل الحفظ.'); return }
    if (!Number.isFinite(candidate.points) || candidate.points <= 0 || candidate.points > 1000) { setError('حدد درجة أكبر من صفر ولا تتجاوز 1000.'); return }
    if (candidate.type === 'multiple_choice' && (parsedOptions.filter(Boolean).length < 2 || !Number.isInteger(candidate.correctOptionIndex) || candidate.correctOptionIndex! < 0 || candidate.correctOptionIndex! >= parsedOptions.filter(Boolean).length)) { setError('أضف خيارين على الأقل وحدد رقم إجابة صحيحًا موجودًا.'); return }
    if (candidate.type === 'true_false' && (parsedOptions.filter(Boolean).length !== 2 || !Number.isInteger(candidate.correctOptionIndex) || candidate.correctOptionIndex! < 0 || candidate.correctOptionIndex! > 1)) { setError('أضف خيارين فقط وحدد الإجابة الصحيحة.'); return }
    if (candidate.type === 'short_answer' && !candidate.acceptedAnswers?.some((answer) => answer.trim())) { setError('أضف إجابة مقبولة واحدة على الأقل.'); return }
    setBusy(true); setError(''); setNotice('')
    try {
      await saveDraftAssessmentQuestion(editor.id, editor.updatedAt, candidate, editingQuestionId)
      applyEditor(await loadDraftAssessmentEditor(editor.id))
      await onRefresh()
      setNotice(editingQuestionId ? 'حُفظ تعديل السؤال ومفتاح إجابته.' : 'حُفظ السؤال ومفتاح إجابته في المسودة.')
    } catch (reason) { setError(messageFor(reason)) }
    finally { setBusy(false) }
  }

  async function deleteQuestion() {
    if (!editor || !pendingDelete || settingsDirty || questionDirty) return
    setBusy(true); setError(''); setNotice('')
    try {
      await deleteDraftAssessmentQuestion(editor.id, pendingDelete, editor.updatedAt)
      applyEditor(await loadDraftAssessmentEditor(editor.id))
      await onRefresh()
      setNotice('حُذف السؤال من المسودة.')
    } catch (reason) { setError(messageFor(reason)) }
    finally { setBusy(false) }
  }

  async function moveQuestion(questionId: string, direction: 'up' | 'down') {
    if (!editor || settingsDirty || questionDirty) return
    setBusy(true); setError(''); setNotice('')
    try {
      await moveDraftAssessmentQuestion(editor.id, questionId, direction, editor.updatedAt)
      applyEditor(await loadDraftAssessmentEditor(editor.id))
      await onRefresh()
      setNotice('تم تحديث ترتيب الأسئلة في المسودة.')
    } catch (reason) { setError(messageFor(reason)) }
    finally { setBusy(false) }
  }

  async function requestPublish(item: ManagedAssessment) {
    if (isDirty) { setError('احفظ التغييرات الحالية أو ألغِها قبل معاينة النشر.'); return }
    setBusy(true); setError(''); setNotice(''); setPublishPreview(null)
    try {
      const saved = await loadDraftAssessmentEditor(item.id)
      setPublishPreview({ editor: saved, issues: validateAssessmentEditor(saved) })
    } catch (reason) { setError(messageFor(reason)) }
    finally { setBusy(false) }
  }

  async function confirmPublish() {
    if (!publishPreview || publishPreview.issues.length || busy) return
    const target = publishPreview.editor
    setBusy(true); setError('')
    try {
      await publishDraftAssessment(target.id)
      setPublishPreview(null)
      if (editor?.id === target.id) setEditor(null)
      await onRefresh()
      setNotice(`نُشر الاختبار «${target.title}» بنجاح.`)
    } catch (reason) { setError(messageFor(reason)) }
    finally { setBusy(false) }
  }

  return <section id="teacher-assessments" className="management-panel teacher-section teacher-assessments-section" aria-labelledby="assessment-draft-title" aria-busy={busy || loading}>
    <div className="teacher-section-heading"><div><p className="teacher-section-kicker">إدارة التقييم</p><h2 id="assessment-draft-title" tabIndex={-1}>الاختبارات</h2></div><p>تُحفظ الاختبارات كمسودات. لا تصبح متاحة للطلاب إلا بعد التحقق منها ونشرها.</p></div>
    {loading && <p role="status">جارٍ تحميل اختبارات الإصدار…</p>}
    {!loading && assessments.length === 0 && <p role="status">لا توجد اختبارات لهذا الإصدار حتى الآن.</p>}
    {!loading && assessments.length > 0 && <div className="teacher-module-list" aria-label="الاختبارات المحفوظة في هذا الإصدار">
      {assessments.map((item) => <article className="exam-card teacher-module-card" key={item.id}>
        <h3><span>{item.versionNumber}</span>{item.title}</h3>
        <span className={`teacher-status-pill ${item.status === 'draft' ? 'is-draft' : item.status === 'published' ? 'is-published' : 'is-retired'}`}>{statusLabel(item.status)}</span>
        <p>{item.description || 'بدون تعليمات إضافية.'} · {item.durationMinutes} دقيقة · {item.questions.length} سؤال · مجموع الدرجات {item.questions.reduce((sum, question) => sum + question.points, 0)}</p>
        {item.questions.length > 0 && <ol>{item.questions.map((question) => <li key={question.id}>{question.prompt}</li>)}</ol>}
        {item.status === 'draft' && !readOnly && <div className="student-assessment-controls">
          <button type="button" className="destination-action secondary" disabled={busy} onClick={() => void openEditor(item)}>{editor?.id === item.id ? 'المسودة مفتوحة للتحرير' : 'فتح المسودة وتحريرها'}</button>
          <button type="button" className="destination-action" disabled={busy} onClick={() => void requestPublish(item)}>معاينة والتحقق قبل النشر</button>
        </div>}
      </article>)}
    </div>}

    {!readOnly && eligibleParent && <form className="account-form teacher-assessment-create" onSubmit={createAssessment} onInput={() => setCreateDirty(true)} onChange={() => setCreateDirty(true)}>
      <h3>إنشاء اختبار كمسودة</h3>
      <label>العنوان<input name="title" required maxLength={240} /></label>
      <label>التعليمات<textarea name="description" maxLength={4000} /></label>
      <label>المدة بالدقائق<input name="duration" type="number" min={1} max={1440} defaultValue={20} required /></label>
      <button className="destination-action" type="submit" disabled={busy}>{busy ? 'جارٍ إنشاء المسودة…' : 'إنشاء اختبار'}</button>
    </form>}

    {editor && !readOnly && <div className="teacher-assessment-editor" aria-labelledby="teacher-assessment-editor-title">
      <div className="teacher-section-heading"><div><p className="teacher-section-kicker">تحرير محفوظ</p><h3 id="teacher-assessment-editor-title">{editor.title}</h3></div><span className="teacher-status-pill is-draft">مسودة · إصدار {editor.versionNumber}</span></div>
      <form className="account-form" onSubmit={saveSettings}>
        <label>العنوان<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={240} required /></label>
        <label>التعليمات<textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={4000} /></label>
        <label>المدة بالدقائق<input type="number" min={1} max={1440} value={duration} onChange={(event) => setDuration(event.target.value)} required /></label>
        <button className="destination-action" disabled={busy || !settingsDirty || questionDirty}>حفظ إعدادات الاختبار</button>
      </form>
      <div className="teacher-section-heading"><div><p className="teacher-section-kicker">الأسئلة المحفوظة</p><h4>الأسئلة والدرجات</h4></div><p>المجموع الحالي: {pointsTotal} درجة</p></div>
      {editor.questions.length === 0 && <p role="status">لا توجد أسئلة في هذه المسودة.</p>}
      <ol className="teacher-assessment-question-list">{editor.questions.map((question, index) => <li className="exam-review" key={question.id}>
        <h5>{index + 1}. {question.prompt}</h5><p>{question.type} · {question.points} درجة</p>
        {question.options.length > 0 && <ul>{question.options.map((option) => <li key={option.id}>{option.text}{option.id === question.correctOptionId ? ' · الإجابة الصحيحة' : ''}</li>)}</ul>}
        {question.acceptedAnswers.length > 0 && <p>الإجابات المقبولة: {question.acceptedAnswers.join('، ')}</p>}
        {question.explanation && <p>التوضيح: {question.explanation}</p>}
        <div className="student-assessment-controls">
          <button type="button" className="destination-action secondary" disabled={busy || questionDirty || settingsDirty || index === 0} onClick={() => void moveQuestion(question.id, 'up')}>تحريك السؤال لأعلى</button>
          <button type="button" className="destination-action secondary" disabled={busy || questionDirty || settingsDirty || index === editor.questions.length - 1} onClick={() => void moveQuestion(question.id, 'down')}>تحريك السؤال لأسفل</button>
          <button type="button" className="destination-action secondary" disabled={busy || questionDirty || settingsDirty} onClick={() => editQuestion(question.id)}>تحرير السؤال</button>
          <button type="button" className="destination-action secondary" disabled={busy || questionDirty || settingsDirty} onClick={() => setPendingDelete(question.id)}>حذف السؤال</button>
        </div>
        {pendingDelete === question.id && <div className="teacher-inline-confirmation" role="alert">
          <p>سيُحذف السؤال وخياراته ومفتاح إجابته من هذه المسودة.</p>
          <button type="button" className="destination-action" disabled={busy} onClick={() => void deleteQuestion()}>تأكيد الحذف</button>
          <button type="button" className="destination-action secondary" disabled={busy} onClick={() => setPendingDelete(null)}>إلغاء</button>
        </div>}
      </li>)}</ol>

      <form className="account-form teacher-question-form" onSubmit={saveQuestion} onInput={() => setQuestionDirty(true)} onChange={() => setQuestionDirty(true)}>
        <h4>{editingQuestionId ? 'تحرير السؤال المحدد' : 'إضافة سؤال'}</h4>
        <label>نوع السؤال<select value={questionDraft.type} onChange={(event) => { setQuestionDraft((draft) => ({ ...draft, type: event.target.value as QuestionDraft['type'] })); setQuestionDirty(true) }}>
          <option value="multiple_choice">اختيار من متعدد</option><option value="true_false">صح أو خطأ</option><option value="short_answer">إجابة قصيرة</option>
        </select></label>
        <label>نص السؤال<textarea value={questionDraft.prompt} onChange={(event) => setQuestionDraft((draft) => ({ ...draft, prompt: event.target.value }))} required maxLength={8000} /></label>
        <label>الدرجة<input type="number" value={questionDraft.points} onChange={(event) => setQuestionDraft((draft) => ({ ...draft, points: event.target.value }))} min="0.01" max="1000" step="0.01" required /></label>
        {questionDraft.type !== 'short_answer' ? <>
          <label>الاختيارات، اختيار في كل سطر<textarea value={questionDraft.options} onChange={(event) => setQuestionDraft((draft) => ({ ...draft, options: event.target.value }))} required /></label>
          <label>رقم الاختيار الصحيح<input type="number" value={questionDraft.correctIndex} onChange={(event) => setQuestionDraft((draft) => ({ ...draft, correctIndex: event.target.value }))} min="1" required /></label>
        </> : <label>الإجابات المقبولة، إجابة في كل سطر<textarea value={questionDraft.acceptedAnswers} onChange={(event) => setQuestionDraft((draft) => ({ ...draft, acceptedAnswers: event.target.value }))} required /></label>}
        <label>توضيح بعد التسليم<textarea value={questionDraft.explanation} onChange={(event) => setQuestionDraft((draft) => ({ ...draft, explanation: event.target.value }))} maxLength={8000} /></label>
        <div className="student-assessment-controls">
          <button className="destination-action" type="submit" disabled={busy || settingsDirty}>{busy ? 'جارٍ الحفظ…' : editingQuestionId ? 'حفظ تعديل السؤال' : 'حفظ السؤال'}</button>
          {(editingQuestionId || questionDirty) && <button type="button" className="destination-action secondary" disabled={busy} onClick={cancelQuestionEdit}>إلغاء تغييرات السؤال</button>}
        </div>
      </form>
      <button type="button" className="destination-action secondary" disabled={busy || isDirty} onClick={() => setPreviewOpen((open) => !open)}>{previewOpen ? 'إغلاق المعاينة' : 'معاينة المسودة'}</button>
      {previewOpen && <section className="exam-review" aria-labelledby="teacher-assessment-preview-title"><h4 id="teacher-assessment-preview-title">معاينة الاختبار المحفوظ</h4><p>{editor.description || 'لا توجد تعليمات إضافية.'} · {editor.durationMinutes} دقيقة</p><ol>{editor.questions.map((question) => <li key={question.id}><p>{question.prompt} · {question.points} درجة</p>{question.options.map((option) => <p key={option.id}>○ {option.text}</p>)}</li>)}</ol></section>}
    </div>}

    {pendingSelection && <div className="teacher-inline-confirmation" role="alert" aria-labelledby="teacher-assessment-switch-title">
      <h3 id="teacher-assessment-switch-title">تبديل المسودة؟</h3><p>قد يؤدي التبديل إلى فقد تغييرات لم تُحفظ في المحرر الحالي.</p>
      <button type="button" className="destination-action" disabled={busy} onClick={() => void confirmSelection()}>تبديل المسودة وفقد التغييرات</button>
      <button type="button" className="destination-action secondary" onClick={() => setPendingSelection(null)}>متابعة التحرير</button>
    </div>}

    {publishPreview && <section className="teacher-inline-confirmation teacher-assessment-publish-preview" role="alert" aria-labelledby="teacher-assessment-publish-title">
      <h3 id="teacher-assessment-publish-title">معاينة «{publishPreview.editor.title}» قبل النشر</h3>
      <p>{publishPreview.editor.description || 'لا توجد تعليمات إضافية.'} · {publishPreview.editor.durationMinutes} دقيقة · مجموع الدرجات {publishPreview.editor.questions.reduce((sum, question) => sum + question.points, 0)}</p>
      <ol>{publishPreview.editor.questions.map((question) => <li key={question.id}><p>{question.prompt} · {question.points} درجة</p>{question.options.map((option) => <p key={option.id}>○ {option.text}</p>)}</li>)}</ol>
      {publishPreview.issues.length > 0 && <div role="alert"><p>أكمل المتطلبات التالية قبل النشر:</p><ul>{publishPreview.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul></div>}
      <p>سيُرسل الإصدار إلى RPC المحمي. لا يمكن تعديل الإصدار بعد نشره؛ احتفظت قاعدة البيانات بمسودة الإصدار إن رفض النشر.</p>
      <button type="button" className="destination-action" disabled={busy || publishPreview.issues.length > 0} onClick={() => void confirmPublish()}>{busy ? 'جارٍ النشر…' : 'تأكيد نشر الاختبار'}</button>
      <button type="button" className="destination-action secondary" disabled={busy} onClick={() => setPublishPreview(null)}>إلغاء</button>
    </section>}

    {(error || notice) && <p role={error ? 'alert' : 'status'} className={error ? 'education-load-error' : 'account-notice is-success'}>{error || notice}</p>}
  </section>
}
