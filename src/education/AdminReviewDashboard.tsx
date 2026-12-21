import { useEffect, useRef, useState } from 'react'
import { m } from 'motion/react'
import { dsPageEntranceProps, dsStaggerContainerProps, dsStaggerItemVariants } from '../components/ui/motionPresets'
import {
  AdminReviewError, assertAdministratorAal2, decideCourseReview, loadAdminReviewQueue,
  loadReviewDetails, publishApprovedCourse, type ReviewDetails, type ReviewQueueItem,
} from '../data/adminReviewProvider'
import TeacherApplicationsPanel from './TeacherApplicationsPanel'
import AdminUserManagementPanel from './AdminUserManagementPanel'
import { useAssistiveControl } from '../assistive/AssistiveControlProvider'
import './AdminReviewWorkspace.css'

type State = 'loading' | 'ready' | 'empty' | 'error' | 'access-denied' | 'aal2-required'
function message(error: unknown) {
  if (!(error instanceof AdminReviewError)) return 'تعذر إكمال الطلب. تحقق من الاتصال ثم أعد المحاولة.'
  if (error.kind === 'aal2-required') return 'انخفض مستوى الجلسة. أعد التحقق بخطوتين قبل متابعة الإدارة.'
  if (error.kind === 'access-denied') return 'لا تملك الصلاحية أو لم يعد الوصول متاحًا.'
  if (error.kind === 'invalid') return 'تعذر تنفيذ القرار؛ راجع حالة الإصدار والسبب المطلوب.'
  return 'تعذر الاتصال بالخدمة. لم يتم تأكيد العملية.'
}

function courseStatusLabel(status: string) {
  const labels: Record<string, string> = { pending: 'بانتظار المراجعة', approved: 'معتمد', rejected: 'مرفوض', submitted: 'مُرسل للمراجعة', published: 'منشور', retired: 'مستبدل بإصدار أحدث', draft: 'مسودة' }
  return labels[status] ?? status
}

export default function AdminReviewDashboard() {
  const [hasAnimatedReviewQueue, setHasAnimatedReviewQueue] = useState(false)
  const assistive = useAssistiveControl()
  const registerAssistiveHandler = assistive.registerHandler
  const [items, setItems] = useState<ReviewQueueItem[]>([])
  const [status, setStatus] = useState<State>('loading')
  const [reload, setReload] = useState(0)
  const [selected, setSelected] = useState<ReviewQueueItem | null>(null)
  const [details, setDetails] = useState<ReviewDetails | null>(null)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [pendingCourseAction, setPendingCourseAction] = useState<'approve' | 'reject' | 'publish' | null>(null)
  const returnFocusRef = useRef<HTMLButtonElement | null>(null)
  const sectionHistoryRef = useRef<string[]>([])
  const focusedSectionRef = useRef<string | null>(null)

  useEffect(() => {
    const cleanups: Array<() => void> = []
    const allowedSections = ['admin-user-management', 'admin-teacher-applications', 'admin-course-reviews']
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
    register('administrator.focus-workspace-section', (payload) => {
      const sectionId = payload?.sectionId
      return typeof sectionId === 'string' && focusSection(sectionId) ? 'تم التركيز على قسم الإدارة المطلوب.' : 'القسم غير موجود في لوحة الإدارة الحالية.'
    })
    register('administrator.open-user-management', () => focusSection('admin-user-management') ? 'تم فتح إدارة الحسابات.' : 'قسم إدارة الحسابات غير متاح الآن.')
    register('administrator.open-teacher-applications', () => focusSection('admin-teacher-applications') ? 'تم فتح طلبات المعلمين.' : 'قسم طلبات المعلمين غير متاح الآن.')
    register('administrator.open-course-reviews', () => focusSection('admin-course-reviews') ? 'تم فتح مراجعة المقررات.' : 'قسم مراجعة المقررات غير متاح الآن.')
    register('administrator.back-section', () => {
      const previousSection = sectionHistoryRef.current.pop()
      return previousSection && focusSection(previousSection, false) ? 'تمت العودة إلى القسم السابق.' : 'لا يوجد قسم سابق متاح للعودة إليه.'
    })
    return () => cleanups.reverse().forEach((cleanup) => cleanup())
  }, [registerAssistiveHandler])

  useEffect(() => {
    if (!selected) return
    document.getElementById('admin-review-detail-title')?.focus()
  }, [selected])

  useEffect(() => {
    if (pendingCourseAction) document.getElementById('admin-course-confirm-title')?.focus()
  }, [pendingCourseAction])

  function focusQueueHeading() {
    window.requestAnimationFrame(() => document.getElementById('admin-course-reviews-title')?.focus())
  }

  function hidePrivilegedReviewData(reason: unknown) {
    if (!(reason instanceof AdminReviewError) || !['aal2-required', 'access-denied'].includes(reason.kind)) return
    setStatus(reason.kind === 'aal2-required' ? 'aal2-required' : 'access-denied')
    setSelected(null); setDetails(null); setNote('')
    focusQueueHeading()
  }

  useEffect(() => {
    let active = true
    loadAdminReviewQueue().then((result) => {
      if (!active) return
      setItems(result); setStatus(result.length ? 'ready' : 'empty')
    }).catch((reason: unknown) => {
      if (!active) return
      setStatus(reason instanceof AdminReviewError && reason.kind === 'aal2-required' ? 'aal2-required' : reason instanceof AdminReviewError && reason.kind === 'access-denied' ? 'access-denied' : 'error')
    })
    return () => { active = false }
  }, [reload])

  function refreshQueue() { setSelected(null); setDetails(null); setNote(''); setError(''); setNotice(''); setPendingCourseAction(null); setStatus('loading'); setReload((value) => value + 1) }

  async function openItem(item: ReviewQueueItem, trigger: HTMLButtonElement) {
    returnFocusRef.current = trigger
    setSelected(item); setDetails(null); setNote(''); setError(''); setNotice(''); setPendingCourseAction(null)
    try { await assertAdministratorAal2(); setDetails(await loadReviewDetails(item)) }
    catch (reason) { setError(message(reason)); hidePrivilegedReviewData(reason) }
  }
  function closeDetails() {
    setSelected(null); setDetails(null); setError('')
    window.requestAnimationFrame(() => returnFocusRef.current?.focus())
  }
  async function decide(approve: boolean) {
    if (!selected) return
    if (!approve && !note.trim()) { setError('اكتب سبب الرفض قبل تسجيل القرار.'); return }
    setBusy(true); setError(''); setNotice('')
    try {
      await assertAdministratorAal2()
      await decideCourseReview(selected.versionId, approve, note)
      setNotice(approve ? 'تم اعتماد الإصدار للمراجعة. لم يُنشر تلقائيًا.' : 'تم رفض الإصدار وتسجيل السبب.')
      setSelected(null); setDetails(null); refreshQueue(); focusQueueHeading(); returnFocusRef.current = null; setPendingCourseAction(null)
    } catch (reason) { setError(message(reason)); hidePrivilegedReviewData(reason) }
    finally { setBusy(false) }
  }
  async function publish() {
    if (!selected || selected.reviewStatus !== 'approved' || selected.versionStatus !== 'approved' || selected.scope !== 'public') return
    setBusy(true); setError(''); setNotice('')
    try {
      await assertAdministratorAal2()
      await publishApprovedCourse(selected)
      setNotice('تم إرسال طلب النشر وتأكيد استجابة الخادم.')
      setSelected(null); setDetails(null); refreshQueue(); focusQueueHeading(); returnFocusRef.current = null; setPendingCourseAction(null)
    } catch (reason) { setError(message(reason)); hidePrivilegedReviewData(reason) }
    finally { setBusy(false) }
  }

  return <m.main {...dsPageEntranceProps} className="role-scaffold management-dashboard admin-workspace" aria-labelledby="admin-dashboard-title" aria-busy={status === 'loading'}>
    <header className="admin-workspace-header"><p className="account-eyebrow">مساحة الإدارة · تتطلب AAL2</p><h1 id="admin-dashboard-title">مراجعة المحتوى والطلبات</h1>
    <p>تُراجع طلبات المعلمين وإصدارات الكورسات من هنا. يُعاد التحقق من الدور ومستوى AAL2 قبل تحميل التفاصيل وقبل كل قرار.</p></header>
    <AdminUserManagementPanel />
    <TeacherApplicationsPanel />
    <section id="admin-course-reviews" className="management-panel admin-section" aria-labelledby="admin-course-reviews-title" aria-busy={status === 'loading'}>
    <div className="admin-section-heading"><div><p className="admin-section-kicker">مراجعة الكورسات</p><h2 id="admin-course-reviews-title" tabIndex={-1}>إصدارات بانتظار الإجراء</h2></div><button className="destination-action secondary admin-refresh" type="button" onClick={refreshQueue} disabled={status === 'loading'}>تحديث القائمة</button></div>
    {status === 'ready' && <div className="admin-dashboard-metrics" aria-label="ملخص مراجعة المقررات">
      <article><strong>{items.filter((item) => item.reviewStatus === 'pending').length}</strong><span>إصدارات تحتاج قرارًا</span></article>
      <article><strong>{items.filter((item) => item.reviewStatus === 'approved' && item.versionStatus === 'approved' && item.scope === 'public').length}</strong><span>موافقات تنتظر النشر</span></article>
    </div>}
    {status === 'loading' && <p role="status">جارٍ التحقق من الجلسة وتحميل قائمة المراجعة…</p>}
    {status === 'aal2-required' && <div role="alert" className="education-load-error">الجلسة الحالية ليست AAL2. أعد إكمال تحقق المصادقة الإضافية ثم أعد المحاولة. <button type="button" onClick={refreshQueue}>إعادة التحقق</button></div>}
    {status === 'access-denied' && <div role="alert" className="education-load-error">رُفض الوصول إلى قائمة الإدارة. <button type="button" onClick={refreshQueue}>إعادة التحقق</button></div>}
    {status === 'error' && <div role="alert" className="education-load-error">تعذر تحميل قائمة المراجعة. <button type="button" onClick={refreshQueue}>إعادة المحاولة</button></div>}
    {status === 'empty' && <p role="status">لا توجد إصدارات عامة بانتظار المراجعة أو النشر.</p>}
    {status === 'ready' && items.length > 0 && <m.div {...dsStaggerContainerProps} initial={hasAnimatedReviewQueue ? false : 'hidden'} onAnimationStart={() => setHasAnimatedReviewQueue(true)} className="exam-list admin-review-queue">{items.map((item, index) => <m.article custom={index} variants={dsStaggerItemVariants} className="exam-card admin-queue-card" key={item.reviewId}>
      <div className="admin-queue-card-heading"><div><h3>{item.title}</h3><p>{item.slug} · الإصدار {item.versionNumber} · {item.scope === 'public' ? 'مقرر عام' : 'مقرر صفي'}</p></div><span className={`admin-status-pill ${item.reviewStatus === 'pending' ? 'is-pending' : item.reviewStatus === 'approved' ? 'is-approved' : 'is-rejected'}`}>{courseStatusLabel(item.reviewStatus)}</span></div>
      <dl className="admin-status-list"><div><dt>حالة المراجعة</dt><dd>{courseStatusLabel(item.reviewStatus)}</dd></div><div><dt>حالة الإصدار</dt><dd>{courseStatusLabel(item.versionStatus)}</dd></div></dl>
      <button className="destination-action" type="button" onClick={(event) => void openItem(item, event.currentTarget)}>فحص تفاصيل الإصدار</button>
    </m.article>)}</m.div>}
    </section>
    {selected && <section className="management-panel admin-section admin-review-detail" aria-labelledby="admin-review-detail-title">
      <div className="admin-detail-header"><div><p className="admin-section-kicker">تفاصيل المراجعة</p><h2 id="admin-review-detail-title" tabIndex={-1}>{selected.title} · الإصدار {selected.versionNumber}</h2><p>{selected.description}</p></div><div className="admin-status-group"><span className="admin-status-pill">الإصدار: {courseStatusLabel(selected.versionStatus)}</span><span className={`admin-status-pill ${selected.reviewStatus === 'pending' ? 'is-pending' : selected.reviewStatus === 'approved' ? 'is-approved' : 'is-rejected'}`}>المراجعة: {courseStatusLabel(selected.reviewStatus)}</span></div></div>
      {!details && !error && <p role="status">جارٍ تحميل تفاصيل الإصدار…</p>}
      {details && <>
        <section className="admin-detail-group" aria-labelledby="admin-curriculum-title"><h3 id="admin-curriculum-title">محتوى الكورس</h3>
        {details.modules.length === 0 && <p>لا توجد وحدات في هذا الإصدار.</p>}
        {details.modules.map((module) => <article className="exam-card admin-module-card" key={module.id}><h4><span>{module.position}</span>{module.title}</h4><p>{module.description}</p>
          {details.lessons.filter((lesson) => lesson.moduleId === module.id).map((lesson) => <section className="exam-review" key={lesson.id}>
            <h5>{lesson.position}. {lesson.title}</h5><p>{lesson.description}</p>
            {lesson.contents.map((content) => <p key={`${lesson.id}-${content.position}`}>{content.body}</p>)}
            {lesson.attachments.map((attachment) => <p key={`${lesson.id}-${attachment.name}`}>مرفق: {attachment.name} · {attachment.type} · {(attachment.size / 1024).toFixed(0)} كيلوبايت</p>)}
          </section>)}
        </article>)}</section>
        <section className="admin-detail-group" aria-labelledby="admin-assessments-title"><h3 id="admin-assessments-title">الاختبارات المرتبطة بهذا الإصدار</h3><p>تُعرض الأسئلة والاختيارات للمراجعة، ولا يظهر مفتاح الإجابة.</p>
        {details.assessments.length ? details.assessments.map((assessment, index) => <article className="exam-card" key={`${assessment.title}-${index}`}><h4>{assessment.title} · {assessment.status}</h4>
          {assessment.questions.map((question, questionIndex) => <section className="exam-review" key={`${question.prompt}-${questionIndex}`}><h5>{questionIndex + 1}. {question.prompt}</h5><p>النوع: {question.type}</p>{question.options.map((option, optionIndex) => <p key={optionIndex}>الخيار {optionIndex + 1}: {option}</p>)}</section>)}
        </article>) : <p>لا توجد اختبارات مرتبطة بهذا الإصدار.</p>}
        </section>
        <section className="admin-detail-group" aria-labelledby="admin-assignments-title"><h3 id="admin-assignments-title">التعيينات الصفية الحالية</h3>
        {details.assignments.length ? <ul>{details.assignments.map((assignment) => <li key={assignment.classId}>{assignment.className} · أُسند في {new Date(assignment.assignedAt).toLocaleDateString('ar-EG')}</li>)}</ul> : <p>لا توجد تعيينات صفية نشطة لهذا الإصدار.</p>}
        </section>
        {selected.reviewStatus === 'pending' && <>
          <section className="admin-decision-panel" aria-labelledby="admin-decision-title"><div><p className="admin-section-kicker">اتخاذ القرار</p><h3 id="admin-decision-title">الموافقة أو الرفض</h3><p>الموافقة لا تنشر الإصدار تلقائيًا. يتطلب الرفض كتابة سبب للمراجعة.</p></div>
          <label htmlFor="admin-review-note">ملاحظة المراجعة <span>(سبب الرفض إلزامي)</span><textarea id="admin-review-note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={2000} rows={4} aria-describedby="admin-review-note-hint" /></label><small id="admin-review-note-hint">تُسجل الملاحظة مع القرار وفق مسار المراجعة الحالي.</small>
          <div className="admin-decision-actions"><button type="button" className="destination-action" disabled={busy || Boolean(pendingCourseAction)} onClick={() => setPendingCourseAction('approve')}>الموافقة على الإصدار</button><button type="button" className="destination-action danger" disabled={busy || Boolean(pendingCourseAction) || !note.trim()} onClick={() => setPendingCourseAction('reject')}>رفض الإصدار مع السبب</button></div></section>
        </>}
        {selected.reviewStatus === 'approved' && selected.versionStatus === 'approved' && selected.scope === 'public' && <section className="admin-decision-panel admin-publish-panel" aria-labelledby="admin-publish-title"><div><p className="admin-section-kicker">الإجراء التالي</p><h3 id="admin-publish-title">نشر الإصدار المعتمد</h3><p>النشر إجراء منفصل عن الموافقة، ومتاح هنا للإصدار العام المعتمد فقط.</p></div><button type="button" className="destination-action" disabled={busy || Boolean(pendingCourseAction)} onClick={() => setPendingCourseAction('publish')}>نشر الإصدار العام</button></section>}
      </>}
      {pendingCourseAction && <section className="admin-decision-panel admin-confirmation-panel" aria-labelledby="admin-course-confirm-title">
        <h3 id="admin-course-confirm-title" tabIndex={-1}>تأكيد {pendingCourseAction === 'approve' ? 'الموافقة' : pendingCourseAction === 'reject' ? 'الرفض' : 'النشر'}: {selected.title} · الإصدار {selected.versionNumber}</h3>
        <p>{pendingCourseAction === 'approve' ? 'سيُعتمد الإصدار للمراجعة دون نشره تلقائيًا.' : pendingCourseAction === 'reject' ? 'سيُرفض الإصدار ويُسجّل سبب المراجعة المدخل.' : 'سيُنشر الإصدار العام المعتمد وفق سياسات الوصول.'}</p>
        <div className="admin-decision-actions"><button type="button" className="destination-action" disabled={busy || (pendingCourseAction === 'reject' && !note.trim())} onClick={() => pendingCourseAction === 'publish' ? void publish() : void decide(pendingCourseAction === 'approve')}>{busy ? 'جارٍ التنفيذ…' : 'تأكيد الإجراء'}</button><button type="button" className="destination-action secondary" disabled={busy} onClick={() => setPendingCourseAction(null)}>إلغاء</button></div>
      </section>}
      <button type="button" className="destination-action secondary admin-close-detail" onClick={closeDetails}>إغلاق التفاصيل</button>
    </section>}
    {(error || notice) && <p role={error ? 'alert' : 'status'} className={error ? 'education-load-error' : 'account-notice is-success'}>{error || notice}</p>}
  </m.main>
}
