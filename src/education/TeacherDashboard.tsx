import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  addDraftAssessmentQuestion, createDraftAssessment, createDraftCourse, createDraftLesson, createDraftModule,
  loadManagedCourses, loadTeacherWorkspace, saveDraftLessonContent, submitTeacherCourseForReview,
  TeacherManagementError, uploadDraftLessonAttachment, type ManagedCourse, type ManagedCourseVersion,
  type TeacherWorkspace,
} from '../data/teacherManagementProvider'
import '../App.css'
import ClassManagementPanel from './ClassManagementPanel'
import { useAssistiveControl } from '../assistive/AssistiveControlProvider'
import './TeacherWorkspace.css'

type LoadStatus = 'loading' | 'success' | 'empty' | 'error' | 'access-denied'
function errorText(error: unknown): string {
  if (!(error instanceof TeacherManagementError)) return 'تعذر إكمال الطلب. تحقق من الاتصال ثم أعد المحاولة.'
  if (error.kind === 'access-denied') return 'رفضت صلاحيات الحساب هذا الإجراء. تأكد من اعتماد حساب المعلم.'
  if (error.kind === 'not-draft') return 'هذا الإصدار ليس مسودة قابلة للتحرير.'
  if (error.kind === 'invalid') return 'راجع الحقول؛ قد يكون الاسم أو الموضع أو المحتوى غير صالح.'
  if (error.kind === 'unsupported-content') return 'بنية محتوى هذا الدرس متعددة الكتل أو غير نصية؛ لم يُعدّل المحتوى.'
  if (error.kind === 'partial-upload') return 'تم رفع الملف إلى Storage لكن تعذرت كتابة بيانات المرفق. لا تكرر الرفع قبل التحقق من الملفات المخزنة.'
  return 'تعذر الاتصال بالخدمة. لم يتم تأكيد حفظ التغييرات.'
}

function courseVersionStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    draft: 'مسودة', submitted: 'قيد المراجعة', approved: 'معتمد',
    published: 'منشور', retired: 'مستبدل بإصدار أحدث', rejected: 'مرفوض',
  }
  return labels[status] ?? status
}

function courseVersionStatusClass(status: string): string {
  const classes: Record<string, string> = {
    draft: 'is-draft', submitted: 'is-review', approved: 'is-approved',
    published: 'is-published', retired: 'is-retired', rejected: 'is-rejected',
  }
  return classes[status] ?? 'is-other'
}

export default function TeacherDashboard() {
  const assistive = useAssistiveControl()
  const registerAssistiveHandler = assistive.registerHandler
  const [courses, setCourses] = useState<ManagedCourse[]>([])
  const [loadStatus, setLoadStatus] = useState<LoadStatus>('loading')
  const [reload, setReload] = useState(0)
  const [courseId, setCourseId] = useState('')
  const [versionId, setVersionId] = useState('')
  const [workspace, setWorkspace] = useState<TeacherWorkspace | null>(null)
  const [workspaceStatus, setWorkspaceStatus] = useState<LoadStatus>('success')
  const [moduleId, setModuleId] = useState('')
  const [lessonId, setLessonId] = useState('')
  const [lessonTitle, setLessonTitle] = useState('')
  const [lessonDescription, setLessonDescription] = useState('')
  const [lessonBody, setLessonBody] = useState('')
  const [assessmentId, setAssessmentId] = useState('')
  const [assessmentSetupDirty, setAssessmentSetupDirty] = useState(false)
  const [assessmentQuestionDirty, setAssessmentQuestionDirty] = useState(false)
  const [assessmentNotice, setAssessmentNotice] = useState('')
  const [pendingVersionSelection, setPendingVersionSelection] = useState<{ courseId: string; versionId: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const sectionHistoryRef = useRef<string[]>([])
  const focusedSectionRef = useRef<string | null>(null)

  useEffect(() => {
    const cleanups: Array<() => void> = []
    const allowedSections = ['teacher-courses', 'teacher-content', 'teacher-assessments', 'teacher-classes']
    const focusSection = (sectionId: string, remember = true) => {
      if (!allowedSections.includes(sectionId)) return false
      const heading = document.getElementById(sectionId)?.querySelector<HTMLElement>('[tabindex="-1"]')
      if (!heading) return false
      if (remember && focusedSectionRef.current && focusedSectionRef.current !== sectionId) {
        sectionHistoryRef.current.push(focusedSectionRef.current)
        if (sectionHistoryRef.current.length > 20) sectionHistoryRef.current.shift()
      }
      focusedSectionRef.current = sectionId
      heading.focus({ preventScroll: true })
      heading.scrollIntoView({ block: 'start', behavior: 'auto' })
      return true
    }
    const register = (id: string, handler: (payload?: Record<string, unknown>) => string | void) => cleanups.push(registerAssistiveHandler(id, handler))
    register('teacher.focus-workspace-section', (payload) => {
      const sectionId = payload?.sectionId
      return typeof sectionId === 'string' && focusSection(sectionId) ? 'تم الانتقال إلى قسم مساحة المعلم.' : 'القسم غير موجود أو غير متاح في المسودة الحالية.'
    })
    register('teacher.open-courses', () => focusSection('teacher-courses') ? 'تم فتح قسم المقررات.' : 'قسم المقررات غير متاح الآن.')
    register('teacher.open-content', () => focusSection('teacher-content') ? 'تم فتح محتوى المقرر المحدد.' : 'اختر مقررًا متاحًا أولًا لفتح محتواه.')
    register('teacher.open-assessments', () => focusSection('teacher-assessments') ? 'تم فتح تقييمات المقرر المحدد.' : 'لا تتوفر تقييمات لهذا المقرر في الحالة الحالية.')
    register('teacher.open-classes', () => focusSection('teacher-classes') ? 'تم فتح قسم الفصول.' : 'قسم الفصول غير متاح الآن.')
    register('teacher.back-section', () => {
      const previousSection = sectionHistoryRef.current.pop()
      return previousSection && focusSection(previousSection, false) ? 'تمت العودة إلى القسم السابق.' : 'لا يوجد قسم سابق متاح للعودة إليه.'
    })
    return () => cleanups.reverse().forEach((cleanup) => cleanup())
  }, [registerAssistiveHandler])

  useEffect(() => {
    if (!pendingVersionSelection) return
    const frame = window.requestAnimationFrame(() => {
      const heading = document.getElementById('teacher-discard-assessment-title')
      if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }) }
    })
    return () => window.cancelAnimationFrame(frame)
  }, [pendingVersionSelection])

  useEffect(() => {
    let active = true
    loadManagedCourses().then((result) => {
      if (!active) return
      setCourses(result)
      setLoadStatus(result.length ? 'success' : 'empty')
    }).catch((reason: unknown) => {
      if (active) setLoadStatus(reason instanceof TeacherManagementError && reason.kind === 'access-denied' ? 'access-denied' : 'error')
    })
    return () => { active = false }
  }, [reload])

  const selectedCourse = courses.find((course) => course.id === courseId) ?? null
  const selectedVersion: ManagedCourseVersion | null = selectedCourse?.versions.find((version) => version.id === versionId) ?? null
  const selectedLesson = workspace?.lessons.find((lesson) => lesson.id === lessonId) ?? null
  const selectedLessonSupportsSimpleEdit = Boolean(selectedLesson && selectedLesson.contents.length <= 1 && selectedLesson.contents.every((content) => content.contentType === 'text' && content.position === 1))

  async function refreshWorkspace(version: ManagedCourseVersion) {
    setWorkspaceStatus('loading')
    try { setWorkspace(await loadTeacherWorkspace(version)); setWorkspaceStatus('success') }
    catch (reason) { setWorkspaceStatus(reason instanceof TeacherManagementError && reason.kind === 'access-denied' ? 'access-denied' : 'error'); setError(errorText(reason)) }
  }
  function applyVersionSelection(nextCourseId: string, nextId: string) {
    setCourseId(nextCourseId); setVersionId(nextId); setWorkspace(null); setLessonId(''); setAssessmentId(''); setError(''); setNotice(''); setAssessmentNotice('')
    setAssessmentSetupDirty(false); setAssessmentQuestionDirty(false)
    const version = courses.flatMap((course) => course.versions).find((candidate) => candidate.id === nextId)
    if (version?.status === 'draft') void refreshWorkspace(version)
    else setWorkspaceStatus('success')
  }
  function chooseVersion(nextId: string, nextCourseId = courseId) {
    if (nextId === versionId && nextCourseId === courseId) return
    if ((assessmentId || assessmentSetupDirty || assessmentQuestionDirty) && (nextId !== versionId || nextCourseId !== courseId)) {
      setPendingVersionSelection({ courseId: nextCourseId, versionId: nextId })
      return
    }
    applyVersionSelection(nextCourseId, nextId)
  }
  function confirmVersionSelection() {
    if (!pendingVersionSelection) return
    const next = pendingVersionSelection
    setPendingVersionSelection(null)
    applyVersionSelection(next.courseId, next.versionId)
  }
  async function run(action: () => Promise<void>, successMessage: string, refresh = false): Promise<boolean> {
    setBusy(true); setError(''); setNotice('')
    try {
      await action()
      setNotice(successMessage)
      if (refresh && selectedVersion) await refreshWorkspace(selectedVersion)
      setReload((value) => value + 1)
      return true
    } catch (reason) { setError(errorText(reason)); return false }
    finally { setBusy(false) }
  }

  async function createCourse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const formElement = event.currentTarget; const form = new FormData(formElement)
    const succeeded = await run(async () => {
      await createDraftCourse(String(form.get('slug') ?? ''), String(form.get('title') ?? ''), String(form.get('description') ?? ''))
    }, 'أُنشئ المقرر كمسودة. لم يُرسل للمراجعة أو يُنشر.')
    if (succeeded) formElement.reset()
  }
  async function createModule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selectedVersion) return
    const formElement = event.currentTarget; const form = new FormData(formElement)
    const succeeded = await run(() => createDraftModule(selectedVersion, String(form.get('title') ?? ''), String(form.get('description') ?? '')), 'أُضيفت الوحدة للمسودة.', true)
    if (succeeded) formElement.reset()
  }
  async function createLesson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selectedVersion) return
    const formElement = event.currentTarget; const form = new FormData(formElement)
    const succeeded = await run(async () => {
      const id = await createDraftLesson(selectedVersion, String(form.get('moduleId') ?? ''), String(form.get('title') ?? ''), String(form.get('description') ?? ''))
      setLessonId(id); setLessonTitle(String(form.get('title') ?? '')); setLessonDescription(String(form.get('description') ?? '')); setLessonBody('')
    }, 'أُنشئ الدرس في المسودة. أضف نص المحتوى واحفظه.', true)
    if (succeeded) formElement.reset()
  }
  async function saveLesson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selectedVersion || !selectedLesson) return
    await run(() => saveDraftLessonContent(selectedVersion, selectedLesson.id, lessonTitle, lessonDescription, lessonBody), 'حُفظ محتوى الدرس في المسودة.', true)
  }
  async function uploadAttachment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selectedVersion || !selectedLesson) return
    const formElement = event.currentTarget; const file = new FormData(formElement).get('attachment')
    if (!(file instanceof File) || !file.size) { setError('اختر ملفًا أولًا.'); return }
    const succeeded = await run(() => uploadDraftLessonAttachment(selectedVersion, selectedLesson.id, file), 'رُفع المرفق وأُضيفت بياناته إلى الدرس.')
    if (succeeded) formElement.reset()
  }
  async function createAssessment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selectedVersion) return
    if (assessmentQuestionDirty) { setError('احفظ السؤال الحالي أو ألغِ تعديلاته قبل إنشاء اختبار آخر.'); return }
    setAssessmentNotice('')
    const formElement = event.currentTarget; const form = new FormData(formElement)
    const succeeded = await run(async () => {
      const id = await createDraftAssessment(selectedVersion, String(form.get('title') ?? ''), String(form.get('description') ?? ''), Number(form.get('duration')))
      setAssessmentId(id)
    }, 'أُنشئ الاختبار كمسودة. أضف الأسئلة والإجابات الصحيحة قبل النشر.')
    if (succeeded) { formElement.reset(); setAssessmentSetupDirty(false); setAssessmentNotice('أُنشئت مسودة الاختبار. أضف السؤال التالي واحفظه لإضافته إليها.') }
  }
  async function addQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!assessmentId) return
    setAssessmentNotice('')
    const formElement = event.currentTarget; const form = new FormData(formElement)
    const type = String(form.get('type')) as 'multiple_choice' | 'true_false' | 'short_answer'
    const options = String(form.get('options') ?? '').split('\n').map((value) => value.trim()).filter(Boolean)
    const acceptedAnswers = String(form.get('acceptedAnswers') ?? '').split('\n').map((value) => value.trim()).filter(Boolean)
    const answer = String(form.get('correctIndex') ?? '')
    const succeeded = await run(() => addDraftAssessmentQuestion(assessmentId, {
      type, prompt: String(form.get('prompt') ?? ''), points: Number(form.get('points') ?? 1),
      options, correctOptionIndex: answer ? Number(answer) - 1 : undefined, acceptedAnswers, explanation: String(form.get('explanation') ?? ''),
    }), 'أُضيف السؤال ومفتاح إجابته إلى المسودة.')
    if (succeeded) { formElement.reset(); setAssessmentQuestionDirty(false); setAssessmentNotice('حُفظ السؤال ومفتاحه في المسودة.') }
  }

  const assessmentReady = useMemo(() => Boolean(assessmentId), [assessmentId])

  return <main className="role-scaffold management-dashboard teacher-workspace" aria-labelledby="teacher-dashboard-title" aria-busy={loadStatus === 'loading'}>
    <header className="teacher-workspace-header">
      <p className="account-eyebrow">حساب المعلم المعتمد</p><h1 id="teacher-dashboard-title">مساحة المعلم</h1>
      <p>تُعرض المقررات المملوكة لهذا الحساب فقط. التحرير متاح للمسودات؛ النشر والاعتماد من مسار المراجعة الإداري.</p>
    </header>
    {loadStatus === 'loading' && <p role="status">جارٍ تحميل مقرراتك…</p>}
    {loadStatus === 'access-denied' && <div role="alert"><p>تعذر التحقق من صلاحية المعلم. تأكد من اعتماد الحساب.</p><button className="destination-action" type="button" onClick={() => setReload((value) => value + 1)}>إعادة المحاولة</button></div>}
    {loadStatus === 'error' && <div role="alert">تعذر تحميل المقررات. <button type="button" onClick={() => setReload((value) => value + 1)}>إعادة المحاولة</button></div>}
    <section id="teacher-courses" className="management-panel teacher-section" aria-labelledby="teacher-course-list-title">
      <div className="teacher-section-heading"><div><p className="teacher-section-kicker">إدارة المحتوى</p><h2 id="teacher-course-list-title" tabIndex={-1}>الكورسات</h2></div><p>اختر الإصدار لإدارة محتواه ومراجعة حالته.</p></div>
      {loadStatus === 'empty' && <p role="status">لا توجد مقررات مملوكة لهذا الحساب.</p>}
      {courses.length > 0 && <div className="teacher-course-list">{courses.map((course) => {
        const currentVersion = course.versions[0]
        return <article className="exam-card teacher-course-card" key={course.id}>
          <h3>{currentVersion?.title ?? course.slug}</h3>
          <p className="teacher-course-slug" dir="ltr">{course.slug}</p>
          {currentVersion && <>
            <span className={`teacher-status-pill ${courseVersionStatusClass(currentVersion.status)}`}>الإصدار {currentVersion.versionNumber} · {courseVersionStatusLabel(currentVersion.status)}</span>
            <button className="destination-action" type="button" disabled={busy} onClick={() => chooseVersion(currentVersion.id, course.id)}>
              {currentVersion.status === 'draft' ? 'متابعة تحرير المسودة' : 'عرض حالة الإصدار'}
            </button>
          </>}
          <label>اختيار إصدار آخر
            <select value={course.id === courseId ? versionId : ''} onChange={(event) => chooseVersion(event.target.value, course.id)}>
              <option value="">اختر إصدارًا</option>{course.versions.map((version) => <option key={version.id} value={version.id}>v{version.versionNumber} · {version.title} · {courseVersionStatusLabel(version.status)}</option>)}
            </select>
          </label>
          {!course.versions.length && <p role="status">لا توجد إصدارات بعد. أنشئ المقرر كمسودة للبدء.</p>}
        </article>
      })}</div>}
      {pendingVersionSelection && <div className="teacher-inline-confirmation" role="alert" aria-labelledby="teacher-discard-assessment-title">
        <h3 id="teacher-discard-assessment-title">تغيير الإصدار قبل حفظ التعديلات؟</h3>
        <p>سيؤدي تغيير الإصدار إلى إخفاء مسودة الاختبار الحالية ومسح بيانات سؤال أو اختبار غير محفوظة من هذه الشاشة. احفظها أو أكّد التغيير للمتابعة.</p>
        <button className="destination-action" type="button" onClick={confirmVersionSelection}>تغيير الإصدار وفقد التعديلات</button>
        <button className="destination-action secondary" type="button" onClick={() => setPendingVersionSelection(null)}>متابعة التعديل</button>
      </div>}
    </section>
    <details className="management-panel teacher-create-course"><summary>إنشاء مقرر جديد كمسودة</summary>
      <p>ينشئ هذا الإجراء سجل المقرر ثم إصدارًا أوليًا. لن ينشره. إذا تعذر إنشاء الإصدار بعد إنشاء السجل، قد يبقى سجل مقرر بلا إصدار؛ لا توجد معاملة ذرية لإنشاء الاثنين.</p>
      <form className="account-form" onSubmit={createCourse}>
        <label>معرّف URL إنجليزي<input name="slug" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={120} required /></label>
        <label>عنوان الإصدار الأول<input name="title" maxLength={240} required /></label>
        <label>الوصف<textarea name="description" maxLength={8000} /></label>
        <button className="destination-action" type="submit" disabled={busy}>{busy ? 'جارٍ الإنشاء…' : 'إنشاء مسودة المقرر'}</button>
      </form>
    </details>
    {selectedVersion?.status === 'draft' && <section id="teacher-content" className="management-panel teacher-section" aria-labelledby="version-workspace-title">
      <div className="teacher-version-heading"><div><p className="teacher-section-kicker">محتوى الإصدار</p><h2 id="version-workspace-title" tabIndex={-1}>{selectedVersion.title}</h2></div><span className={`teacher-status-pill ${courseVersionStatusClass(selectedVersion.status)}`}>حالة الإصدار: {courseVersionStatusLabel(selectedVersion.status)}</span></div>
      {workspaceStatus === 'loading' && <p role="status">جارٍ تحميل الوحدات والدروس…</p>}
      {workspaceStatus === 'access-denied' && <div role="alert"><p>رُفض الوصول إلى تفاصيل هذا الإصدار.</p><button className="destination-action" type="button" onClick={() => void refreshWorkspace(selectedVersion)}>إعادة المحاولة</button></div>}
      {workspaceStatus === 'error' && <div role="alert">تعذر تحميل التفاصيل. <button type="button" onClick={() => void refreshWorkspace(selectedVersion)}>إعادة المحاولة</button></div>}
      {workspace && <>
        <div className="teacher-section-heading teacher-curriculum-heading"><div><p className="teacher-section-kicker">بناء المحتوى</p><h3>الوحدات والدروس</h3></div><p>تظهر الدروس تحت الوحدة التابعة لها.</p></div>
        {workspace.modules.length > 0 && <div className="teacher-module-list">{workspace.modules.map((module) => <article className="exam-card teacher-module-card" key={module.id}><h4><span>{module.position}</span>{module.title}</h4><p>{module.description}</p>
          {workspace.lessons.filter((lesson) => lesson.moduleId === module.id).map((lesson) => <button className="destination-action secondary" type="button" key={lesson.id} onClick={() => { setLessonId(lesson.id); setLessonTitle(lesson.title); setLessonDescription(lesson.description); setLessonBody(lesson.contents.length === 1 && lesson.contents[0].contentType === 'text' && lesson.contents[0].position === 1 ? lesson.contents[0].body : '') }}>{lesson.position}. {lesson.title}</button>)}
        </article>)}</div>}
        {workspace.modules.length === 0 && <p role="status">لا توجد وحدات في هذا الإصدار بعد. ابدأ بإضافة وحدة.</p>}
        {selectedVersion.status === 'draft' && <>
          <div className="teacher-content-tools">
            <form className="account-form" onSubmit={createModule}><h3>إضافة وحدة</h3><label>اسم الوحدة<input name="title" required maxLength={240} /></label><label>الوصف<input name="description" maxLength={4000} /></label><button className="destination-action" disabled={busy}>إضافة وحدة</button></form>
            <form className="account-form" onSubmit={createLesson}><h3>إضافة درس</h3><label>الوحدة<select name="moduleId" required value={moduleId} onChange={(event) => setModuleId(event.target.value)}><option value="">اختر وحدة</option>{workspace.modules.map((module) => <option key={module.id} value={module.id}>{module.title}</option>)}</select></label><label>عنوان الدرس<input name="title" required maxLength={240} /></label><label>الوصف<input name="description" maxLength={4000} /></label><button className="destination-action" disabled={busy || workspace.modules.length === 0}>إضافة درس</button></form>
          </div>
          {workspace.modules.length === 0 && <p className="teacher-workflow-guidance" role="status">إضافة الدرس غير متاحة حتى تضيف وحدةً أولًا.</p>}
          {selectedLesson && <section className="teacher-lesson-editor" aria-labelledby="teacher-lesson-editor-title"><div className="teacher-section-heading"><div><p className="teacher-section-kicker">تحرير المحتوى</p><h3 id="teacher-lesson-editor-title">{selectedLesson.title}</h3></div><p>الوحدة: {workspace.modules.find((module) => module.id === selectedLesson.moduleId)?.title}</p></div>
            <p className="teacher-attachments-summary"><strong>المرفقات الحالية:</strong> {selectedLesson.attachments.length ? selectedLesson.attachments.map((attachment) => `${attachment.name} (${attachment.contentType}, ${(attachment.sizeBytes / 1024).toFixed(0)} كيلوبايت)`).join(' · ') : 'لا توجد مرفقات.'}</p>
            {!selectedLessonSupportsSimpleEdit && <p role="status">هذا الدرس يستخدم عدة كتل محتوى أو نوعًا غير نصي؛ يعرض المحرر هذا النوع للقراءة فقط حتى لا يغيّر ترتيبه أو يكرر محتواه.</p>}
            {selectedLesson.contents.map((content) => <article className="exam-review" key={content.id}><h4>كتلة {content.position} · {content.contentType}</h4><p>{content.body}</p></article>)}
            <div className="teacher-lesson-forms"><form className="account-form" onSubmit={saveLesson}><h4>تحرير الدرس</h4><label>العنوان<input value={lessonTitle} onChange={(event) => setLessonTitle(event.target.value)} maxLength={240} required disabled={!selectedLessonSupportsSimpleEdit} /></label><label>الوصف<input value={lessonDescription} onChange={(event) => setLessonDescription(event.target.value)} maxLength={4000} disabled={!selectedLessonSupportsSimpleEdit} /></label><label>محتوى نصي<textarea value={lessonBody} onChange={(event) => setLessonBody(event.target.value)} maxLength={100000} rows={8} disabled={!selectedLessonSupportsSimpleEdit} /></label><button className="destination-action" disabled={busy || !selectedLessonSupportsSimpleEdit}>حفظ مسودة الدرس</button></form>
            <form className="account-form" onSubmit={uploadAttachment}><h4>إضافة مرفق</h4><label>ملف<input type="file" name="attachment" accept="application/pdf,image/jpeg,image/png,image/webp,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.ms-powerpoint,video/mp4,video/webm,audio/mpeg,audio/mp4,audio/ogg,audio/wav" required /></label><p>يُرفع الملف إلى مساحة خاصة. يحدد Storage الأنواع والأحجام المقبولة، ولا توفر الواجهة حذف المرفقات.</p><button className="destination-action" disabled={busy}>رفع المرفق</button></form></div></section>}
          <section className="teacher-review-panel" aria-labelledby="teacher-review-title"><div><p className="teacher-section-kicker">الخطوة التالية</p><h3 id="teacher-review-title">إرسال للمراجعة</h3><p>أرسل هذا الإصدار بعد استكمال محتواه. سيبقى خاضعًا لمسار المراجعة الإداري.</p></div><button className="destination-action" type="button" disabled={busy || selectedCourse?.scope !== 'public'} onClick={() => void run(() => submitTeacherCourseForReview(selectedVersion), 'أُرسل إصدار المقرر للمراجعة.', true)}>إرسال إصدار المقرر للمراجعة</button></section>
          {selectedCourse?.scope !== 'public' && <p>الإرسال للمراجعة مدعوم حاليًا للمقررات العامة فقط وفق الدالة الخلفية.</p>}
        </>}
        {selectedVersion.status === 'draft' && <section id="teacher-assessments" className="teacher-assessments-section" aria-labelledby="assessment-draft-title">
          <div className="teacher-section-heading"><div><p className="teacher-section-kicker">التقييم</p><h3 id="assessment-draft-title" tabIndex={-1}>الاختبارات</h3></div><p>تُنشأ الاختبارات كمسودات داخل إصدار مقرر بحالة مسودة.</p></div>
          <div className="teacher-assessment-forms"><form className="account-form" onSubmit={createAssessment} onInput={() => setAssessmentSetupDirty(true)} onChange={() => setAssessmentSetupDirty(true)}><h4>إنشاء اختبار كمسودة</h4><p>إنشاء الاختبار وإصداره عمليتان منفصلتان في Backend؛ إذا تعذر إنشاء الإصدار قد يبقى سجل اختبار بلا إصدار.</p><label>العنوان<input name="title" required maxLength={240} /></label><label>التعليمات<textarea name="description" maxLength={4000} /></label><label>المدة بالدقائق<input type="number" name="duration" min={1} max={1440} defaultValue={20} required /></label><button className="destination-action" disabled={busy || assessmentQuestionDirty}>إنشاء اختبار</button>{assessmentQuestionDirty && <p role="status">احفظ السؤال الحالي قبل إنشاء اختبار آخر.</p>}</form>
          {assessmentReady ? <form className="account-form teacher-question-form" onSubmit={addQuestion} onInput={() => setAssessmentQuestionDirty(true)} onChange={() => setAssessmentQuestionDirty(true)}>
            <h4>بناء سؤال جديد</h4><p>اختر نوع السؤال، ثم أكمل الحقول المناسبة فقط. تبقى الإجابات الصحيحة خاصة ويكتبها النظام عبر RPC المحمي.</p>
            <fieldset><legend>نوع السؤال</legend><label><input type="radio" name="type" value="multiple_choice" defaultChecked /> اختيار من متعدد</label><label><input type="radio" name="type" value="true_false" /> صح أو خطأ</label><label><input type="radio" name="type" value="short_answer" /> إجابة قصيرة</label></fieldset>
            <label>نص السؤال<textarea name="prompt" required maxLength={8000} /></label><label>الدرجة<input type="number" name="points" min="0.01" max="1000" step="0.01" defaultValue={1} /></label>
            <section className="teacher-question-options" aria-labelledby="teacher-options-title"><h5 id="teacher-options-title">الاختيارات ومفتاح الإجابة</h5><p>للاختيار من متعدد أو صح/خطأ، اكتب اختيارًا في كل سطر وحدد رقمه الصحيح. للإجابة القصيرة، أدخل إجابة مقبولة في كل سطر.</p>
              <label>الاختيارات<textarea name="options" /></label><label>رقم الاختيار الصحيح<input name="correctIndex" type="number" min={1} /></label><label>الإجابات المقبولة<textarea name="acceptedAnswers" /></label><label>توضيح بعد التسليم<textarea name="explanation" maxLength={8000} /></label>
            </section><button className="destination-action" disabled={busy}>حفظ السؤال والمفتاح</button>
          </form> : <p role="status">أنشئ مسودة اختبار أولًا لإضافة الأسئلة إليها.</p>}</div>
          {assessmentNotice && <p className="teacher-assessment-status" role="status" aria-live="polite">{assessmentNotice}</p>}
        </section>}
      </>}
    </section>}
    {selectedVersion?.status !== 'draft' && <>
      <section id="teacher-content" className="management-panel teacher-section" aria-labelledby="teacher-content-locked-title">
        <div className="teacher-section-heading"><div><p className="teacher-section-kicker">تأليف المحتوى</p><h2 id="teacher-content-locked-title" tabIndex={-1}>المحتوى</h2></div></div>
        <p className="teacher-workflow-guidance" role="status">{selectedVersion ? `محتوى إصدار ${courseVersionStatusLabel(selectedVersion.status)} غير متاح للتحرير. اختر مسودة من قسم الكورسات للبدء.` : 'اختر إصدارًا بحالة مسودة من قسم الكورسات لعرض الوحدات والدروس وتحريرها.'}</p>
        <a className="teacher-section-link" href="#teacher-courses">الانتقال إلى اختيار الإصدار</a>
      </section>
      <section id="teacher-assessments" className="management-panel teacher-section" aria-labelledby="teacher-assessments-locked-title">
        <div className="teacher-section-heading"><div><p className="teacher-section-kicker">تأليف الاختبارات</p><h2 id="teacher-assessments-locked-title" tabIndex={-1}>الاختبارات</h2></div></div>
        <p className="teacher-workflow-guidance" role="status">{selectedVersion ? `إنشاء الاختبارات غير متاح على إصدار ${courseVersionStatusLabel(selectedVersion.status)}. اختر مسودة من قسم الكورسات للبدء.` : 'اختر إصدارًا بحالة مسودة من قسم الكورسات قبل إنشاء اختبار أو إضافة أسئلة.'}</p>
        <a className="teacher-section-link" href="#teacher-courses">الانتقال إلى اختيار الإصدار</a>
      </section>
    </>}
    <ClassManagementPanel />
    {busy && <p role="status" aria-live="polite">جارٍ حفظ التغييرات…</p>}
    {(notice || error) && <p role={error ? 'alert' : 'status'} className={error ? 'education-load-error' : 'account-notice is-success'}>{error || notice}</p>}
  </main>
}
