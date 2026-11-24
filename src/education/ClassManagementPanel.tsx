import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  ClassManagementError, assignCourseToClass, createManagedClass, decideClassMembership, editManagedClass, inviteStudent,
  loadAssignableCourseVersions, loadClassCourseAssignments, loadClassInvitations, loadClassMembers, loadManagedClasses,
  removeClassMembership, setClassJoinCode, unassignCourseFromClass,
  type AssignableCourseVersion, type ClassCourseAssignment, type ClassInvitation, type ClassMember, type ManagedClass,
} from '../data/classManagementProvider'

function explain(error: unknown) {
  if (!(error instanceof ClassManagementError)) return 'تعذر تأكيد العملية. تحقق من الاتصال ثم حدّث القائمة.'
  if (error.kind === 'not-authenticated') return 'انتهت الجلسة. سجّل الدخول مجددًا.'
  if (error.kind === 'access-denied') return 'لا تملك صلاحية إدارة هذا الصف. يتحقق الخادم من ملكية الصف واعتماد المعلم.'
  if (error.kind === 'invalid') return 'البيانات غير صالحة أو تغيّرت حالة العضوية. حدّث القائمة.'
  return 'تعذر الاتصال بالخدمة. لم يتم تأكيد العملية.'
}

export default function ClassManagementPanel() {
  const [classes, setClasses] = useState<ManagedClass[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [members, setMembers] = useState<ClassMember[]>([])
  const [invitations, setInvitations] = useState<ClassInvitation[]>([])
  const [assignments, setAssignments] = useState<ClassCourseAssignment[]>([])
  const [assignableCourses, setAssignableCourses] = useState<AssignableCourseVersion[]>([])
  const [courseOptionsStatus, setCourseOptionsStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [selectedVersionId, setSelectedVersionId] = useState('')
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [detailsStatus, setDetailsStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [joinCode, setJoinCode] = useState('')
  const [pendingAction, setPendingAction] = useState<{ kind: 'remove-student' | 'unassign-course'; id: string; label: string } | null>(null)
  const selected = classes.find((item) => item.id === selectedId) ?? null
  const refresh = useCallback(async () => {
    setStatus('loading'); setError('')
    try {
      const rows = await loadManagedClasses()
      setClasses(rows); setStatus('ready')
    } catch (reason) { setStatus('error'); setError(explain(reason)) }
  }, [])
  useEffect(() => {
    let active = true
    loadAssignableCourseVersions().then((rows) => {
      if (active) { setAssignableCourses(rows); setCourseOptionsStatus('ready') }
    }).catch((reason: unknown) => {
      if (active) { setCourseOptionsStatus('error'); setError(explain(reason)) }
    })
    return () => { active = false }
  }, [])
  async function loadDetails(id: string) {
    setDetailsStatus('loading')
    try {
      const [nextMembers, nextInvitations, nextAssignments] = await Promise.all([
        loadClassMembers(id), loadClassInvitations(id), loadClassCourseAssignments(id),
      ])
      setMembers(nextMembers); setInvitations(nextInvitations); setAssignments(nextAssignments); setDetailsStatus('ready')
    } catch (reason) { setDetailsStatus('error'); throw reason }
  }
  useEffect(() => { void Promise.resolve().then(refresh) }, [refresh])
  useEffect(() => {
    if (!pendingAction) return
    const frame = window.requestAnimationFrame(() => {
      const heading = document.getElementById('teacher-class-confirmation-title')
      if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }) }
    })
    return () => window.cancelAnimationFrame(frame)
  }, [pendingAction])
  async function run(action: () => Promise<void>, message: string): Promise<boolean> {
    setBusy(true); setError(''); setNotice('')
    try {
      await action(); setNotice(message); await refresh()
      if (selectedId) await loadDetails(selectedId)
      return true
    }
    catch (reason) { setError(explain(reason)); return false }
    finally { setBusy(false) }
  }
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const values = new FormData(form)
    setBusy(true); setError(''); setNotice('')
    try {
      const created = await createManagedClass(String(values.get('name') ?? ''), String(values.get('description') ?? ''))
      setJoinCode(created.joinCode); setNotice('أُنشئ الصف. شارك رمز الانضمام الظاهر الآن مع الطلاب؛ لا يُخزن الرمز كنص واضح.')
      form.reset(); await refresh(); setSelectedId(created.id); await loadDetails(created.id)
    } catch (reason) { setError(explain(reason)) }
    finally { setBusy(false) }
  }
  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected) return
    const values = new FormData(event.currentTarget)
    await run(() => editManagedClass(selected.id, String(values.get('name') ?? ''), String(values.get('description') ?? '')), 'حُفظت بيانات الصف.')
  }
  async function submitInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected) return
    const form = event.currentTarget; const values = new FormData(form)
    const succeeded = await run(() => inviteStudent(selected.id, String(values.get('studentId') ?? '')), 'أُرسلت الدعوة. يتحقق الخادم من أن المستلم طالب موثق.')
    if (succeeded) form.reset()
  }
  async function submitCourseAssignment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected) return
    const version = assignableCourses.find((item) => item.id === selectedVersionId)
    if (!version) { setError('اختر إصدار مقرر منشورًا أولًا.'); return }
    await run(() => assignCourseToClass(selected.id, version.courseId, version.id), 'أُسند إصدار المقرر إلى الصف.')
  }
  async function setNewCode() {
    if (!selected) return
    const code = crypto.randomUUID().replaceAll('-', '')
    const succeeded = await run(() => setClassJoinCode(selected.id, code), 'تم تحديث الرمز. شاركه الآن مع الطلاب؛ لن يمكن قراءته مجددًا من قاعدة البيانات.')
    if (succeeded) setJoinCode(code)
  }
  async function chooseClass(id: string) {
    setSelectedId(id); setMembers([]); setInvitations([]); setAssignments([]); setJoinCode(''); setError(''); setPendingAction(null); setDetailsStatus('idle')
    if (!id) return
    try { await loadDetails(id) } catch (reason) { setError(explain(reason)) }
  }
  async function confirmPendingAction() {
    if (!pendingAction) return
    const action = pendingAction
    setPendingAction(null)
    if (action.kind === 'remove-student') await run(() => removeClassMembership(action.id), 'أزيلت عضوية الطالب.')
    else await run(() => unassignCourseFromClass(action.id), 'أُلغي إسناد المقرر إلى الصف.')
  }
  return <section id="teacher-classes" className="management-panel teacher-section teacher-classes" aria-labelledby="class-management-title" aria-busy={status === 'loading' || detailsStatus === 'loading' || busy}>
    <div className="teacher-section-heading"><div><p className="teacher-section-kicker">إدارة الفصول</p><h2 id="class-management-title" tabIndex={-1}>الفصول والعضويات</h2></div><p>أنشئ فصلًا، ثم اختره لإدارة أعضائه ودعواته ورمز الانضمام.</p></div>
    <p>تُحمّل الصفوف التي يسمح بها RLS، وكل تعديل أو دعوة يتحقق منه الخادم باستخدام هوية الجلسة وملكية الصف.</p>
    <form className="education-form" onSubmit={(event) => void create(event)}>
      <h3>إنشاء صف</h3>
      <label htmlFor="new-class-name">اسم الصف</label><input id="new-class-name" name="name" required maxLength={160} />
      <label htmlFor="new-class-description">الوصف</label><textarea id="new-class-description" name="description" maxLength={4000} rows={3} />
      <button className="destination-action" type="submit" disabled={busy}>إنشاء الصف</button>
    </form>
    {status === 'loading' && <p role="status">جارٍ تحميل الصفوف…</p>}
    {status === 'error' && <p role="alert">{error} <button type="button" onClick={() => void refresh()}>إعادة المحاولة</button></p>}
    {status === 'ready' && classes.length === 0 && <p role="status">لا توجد صفوف نشطة لهذا الحساب.</p>}
    {classes.length > 0 && <label htmlFor="managed-class-select">الصف
      <select id="managed-class-select" value={selectedId} onChange={(event) => void chooseClass(event.target.value)}><option value="">اختر صفًا</option>{classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
    </label>}
    {selected && <>
      <section className="teacher-class-overview" aria-labelledby="teacher-class-overview-title">
        <h3 id="teacher-class-overview-title">ملخص الصف</h3><p><strong>{selected.name}</strong></p><p>{selected.description || 'لا يوجد وصف لهذا الصف.'}</p>
        <dl><div><dt>الطلاب والطلبات</dt><dd>{members.length}</dd></div><div><dt>دعوات معلّقة</dt><dd>{invitations.length}</dd></div><div><dt>المقررات المسندة</dt><dd>{assignments.length}</dd></div></dl>
      </section>
      {detailsStatus === 'loading' && <p role="status" aria-live="polite">جارٍ تحميل الطلاب والدعوات ومقررات الصف…</p>}
      {detailsStatus === 'error' && <div role="alert"><p>{error || 'تعذر تحميل تفاصيل الصف.'}</p><button className="destination-action" type="button" onClick={() => { setError(''); void loadDetails(selected.id).catch((reason: unknown) => setError(explain(reason))) }}>إعادة تحميل تفاصيل الصف</button></div>}
      {pendingAction && <div className="teacher-inline-confirmation" role="alert" aria-labelledby="teacher-class-confirmation-title">
        <h3 id="teacher-class-confirmation-title">تأكيد الإجراء</h3><p>{pendingAction.kind === 'remove-student' ? `هل تريد إزالة ${pendingAction.label} من هذا الصف؟` : `هل تريد إلغاء إسناد ${pendingAction.label}؟`}</p>
        <button className="destination-action" type="button" disabled={busy} onClick={() => void confirmPendingAction()}>{pendingAction.kind === 'remove-student' ? 'تأكيد إزالة العضوية' : 'تأكيد إلغاء الإسناد'}</button>
        <button className="destination-action secondary" type="button" disabled={busy} onClick={() => setPendingAction(null)}>إلغاء</button>
      </div>}
      <form className="education-form" onSubmit={(event) => void saveEdit(event)}>
        <h3>بيانات الصف</h3><label htmlFor="edit-class-name">الاسم</label><input id="edit-class-name" name="name" key={`${selected.id}-${selected.name}`} defaultValue={selected.name} required maxLength={160} />
        <label htmlFor="edit-class-description">الوصف</label><textarea id="edit-class-description" name="description" key={`${selected.id}-${selected.description}`} defaultValue={selected.description} maxLength={4000} rows={3} />
        <button className="destination-action" type="submit" disabled={busy}>حفظ التعديلات</button>
      </form>
      <section aria-labelledby="class-members-title"><h3 id="class-members-title">الطلاب والطلبات</h3>
        {members.length === 0 && <p role="status">لا توجد عضويات نشطة أو طلبات معلّقة.</p>}
        {members.map((member) => <article className="exam-card" key={member.enrollmentId}>
          <h4>{member.displayName} · {member.status === 'pending' ? 'طلب معلّق' : 'عضو'}</h4>
          {member.displayName === 'طالب' && <small>معرّف الطالب: {member.studentId}</small>}
          {member.status === 'pending' ? <div className="student-assessment-controls"><button type="button" className="destination-action" disabled={busy} onClick={() => void run(() => decideClassMembership(member.enrollmentId, true), 'قُبل طلب الانضمام.')}>قبول الطلب</button><button type="button" className="destination-action secondary" disabled={busy} onClick={() => void run(() => decideClassMembership(member.enrollmentId, false), 'رُفض طلب الانضمام.')}>رفض الطلب</button></div> : <button type="button" className="destination-action secondary" disabled={busy} onClick={() => setPendingAction({ kind: 'remove-student', id: member.enrollmentId, label: member.displayName })}>إزالة العضوية</button>}
        </article>)}
      </section>
      <section aria-labelledby="class-invite-title"><h3 id="class-invite-title">الدعوات</h3>
        <form className="education-form" onSubmit={(event) => void submitInvite(event)}><label htmlFor="invite-student-id">معرّف حساب الطالب</label><input id="invite-student-id" name="studentId" required aria-describedby="invite-student-help" /><small id="invite-student-help">أدخل معرّفًا حصلت عليه من الطالب بموافقته. لا توجد في النظام الحالي قائمة بحث عن جميع الحسابات.</small><button className="destination-action" type="submit" disabled={busy}>إرسال دعوة</button></form>
        {invitations.length === 0 && detailsStatus === 'ready' && <p role="status">لا توجد دعوات معلّقة لهذا الصف.</p>}
        {invitations.map((invite) => <p key={invite.id}>دعوة معلّقة للطالب {invite.studentId} · تنتهي {new Date(invite.expiresAt).toLocaleDateString('ar-EG')}</p>)}
      </section>
      <section aria-labelledby="class-courses-title">
        <h3 id="class-courses-title">مقررات الصف</h3>
        {assignments.length === 0 && <p role="status">لا توجد مقررات مسندة إلى هذا الصف.</p>}
        {assignments.map((assignment) => <article className="exam-card" key={assignment.assignmentId}>
          <h4>{assignment.title} · الإصدار {assignment.versionNumber}</h4>
          <p dir="ltr">{assignment.slug}</p>
          <button type="button" className="destination-action secondary" disabled={busy} onClick={() => setPendingAction({ kind: 'unassign-course', id: assignment.assignmentId, label: assignment.title })}>إلغاء الإسناد</button>
        </article>)}
        <form className="education-form" onSubmit={(event) => void submitCourseAssignment(event)}>
          <label htmlFor="assign-course-version">إسناد إصدار مقرر منشور</label>
          <select id="assign-course-version" value={selectedVersionId} onChange={(event) => setSelectedVersionId(event.target.value)} disabled={busy || courseOptionsStatus !== 'ready'} required>
            <option value="">اختر مقررًا وإصدارًا</option>
            {assignableCourses.map((course) => <option key={course.id} value={course.id}>{course.title} · الإصدار {course.versionNumber}</option>)}
          </select>
          {courseOptionsStatus === 'loading' && <p role="status">جارٍ تحميل المقررات المنشورة…</p>}
          {courseOptionsStatus === 'error' && <p role="alert">تعذر تحميل المقررات المنشورة. أعد تحميل الصفحة أو تحقق من صلاحيات الحساب.</p>}
          {courseOptionsStatus === 'ready' && assignableCourses.length === 0 && <p role="status">لا توجد إصدارات منشورة يمكن إسنادها.</p>}
          <button className="destination-action" type="submit" disabled={busy || courseOptionsStatus !== 'ready' || assignableCourses.length === 0}>إسناد المقرر</button>
        </form>
      </section>
      <section aria-labelledby="class-join-code-title"><h3 id="class-join-code-title">رمز الانضمام</h3><p>يُحفظ الرمز مجزّأً فقط؛ أنشئ رمزًا جديدًا عند الحاجة.</p><button type="button" className="destination-action secondary" disabled={busy} onClick={() => void setNewCode()}>تغيير رمز الانضمام</button>{joinCode && <p role="status">الرمز الجديد: <strong dir="ltr">{joinCode}</strong></p>}</section>
    </>}
    {error && status !== 'error' && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
  </section>
}
