import { useEffect, useRef, useState } from 'react'
import { AdminReviewError, changeAdminUserRole, loadAdminUsers, type AdminUser, type AdminUserRole } from '../data/adminReviewProvider'

const pageSize = 25
const roles: Array<{ value: AdminUserRole; label: string }> = [
  { value: 'student', label: 'طالب' },
  { value: 'teacher', label: 'معلم' },
  { value: 'administrator', label: 'مسؤول' },
]
const roleLabels: Record<AdminUserRole, string> = { student: 'طالب', teacher: 'معلم', administrator: 'مسؤول' }

type LoadState = 'loading' | 'ready' | 'empty' | 'error' | 'denied' | 'aal2'
type RoleChange = { user: AdminUser; role: AdminUserRole; grant: boolean }

function errorText(error: unknown) {
  if (error instanceof AdminReviewError && error.kind === 'aal2-required') return 'انتهت صلاحية مستوى AAL2. أعد التحقق بخطوتين ثم حاول مجددًا.'
  if (error instanceof AdminReviewError && error.kind === 'access-denied') return 'لا تملك صلاحية إدارة الحسابات أو لم يعد الوصول متاحًا.'
  if (error instanceof AdminReviewError && error.kind === 'invalid') return 'تعذر تنفيذ التغيير؛ قد يكون الدور أو حالة الحساب قد تغيرت. حدّث القائمة.'
  return 'تعذر تحميل الحسابات أو حفظ التغيير. تحقق من الاتصال ثم أعد المحاولة.'
}

export default function AdminUserManagementPanel() {
  const [users, setUsers] = useState<AdminUser[]>([])
  const [total, setTotal] = useState(0)
  const [currentUserId, setCurrentUserId] = useState('')
  const [offset, setOffset] = useState(0)
  const [state, setState] = useState<LoadState>('loading')
  const [reload, setReload] = useState(0)
  const [selectedRoles, setSelectedRoles] = useState<Record<string, AdminUserRole>>({})
  const [pendingChange, setPendingChange] = useState<RoleChange | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [feedbackIsError, setFeedbackIsError] = useState(false)
  const returnFocusRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    let active = true
    loadAdminUsers(offset, pageSize).then((result) => {
      if (!active) return
      setUsers(result.users)
      setTotal(result.total)
      setCurrentUserId(result.currentUserId)
      setState(result.users.length ? 'ready' : 'empty')
    }).catch((error: unknown) => {
      if (!active) return
      setState(error instanceof AdminReviewError && error.kind === 'aal2-required' ? 'aal2' : error instanceof AdminReviewError && error.kind === 'access-denied' ? 'denied' : 'error')
    })
    return () => { active = false }
  }, [offset, reload])

  useEffect(() => {
    if (pendingChange) document.getElementById('admin-user-confirm-title')?.focus()
  }, [pendingChange])

  function requestChange(change: RoleChange, trigger: HTMLButtonElement) {
    returnFocusRef.current = trigger
    setPendingChange(change)
    setNote('')
    setFeedback('')
  }

  function cancelChange() {
    setPendingChange(null)
    window.requestAnimationFrame(() => returnFocusRef.current?.focus({ preventScroll: true }))
  }

  async function confirmChange() {
    if (!pendingChange || !note.trim()) return
    setBusy(true)
    setFeedback('')
    try {
      await changeAdminUserRole(pendingChange.user.id, pendingChange.role, pendingChange.grant, note)
      setFeedback(`تم تحديث صلاحية ${pendingChange.user.displayName}.`)
      setFeedbackIsError(false)
      setPendingChange(null)
      setNote('')
      setState('loading')
      setReload((value) => value + 1)
      window.requestAnimationFrame(() => document.getElementById('admin-user-management-title')?.focus({ preventScroll: true }))
    } catch (error) {
      setFeedback(errorText(error))
      setFeedbackIsError(true)
      if (error instanceof AdminReviewError && error.kind === 'aal2-required') setState('aal2')
      if (error instanceof AdminReviewError && error.kind === 'access-denied') setState('denied')
    } finally {
      setBusy(false)
    }
  }

  function refresh() {
    setPendingChange(null)
    setFeedback('')
    setState('loading')
    setReload((value) => value + 1)
  }

  return <section id="admin-user-management" className="management-panel admin-section" aria-labelledby="admin-user-management-title" aria-busy={state === 'loading' || busy}>
    <div className="admin-section-heading">
      <div><p className="admin-section-kicker">الحسابات والصلاحيات</p><h2 id="admin-user-management-title" tabIndex={-1}>إدارة أدوار المستخدمين</h2></div>
      <button className="destination-action secondary admin-refresh" type="button" onClick={refresh} disabled={state === 'loading' || busy}>تحديث القائمة</button>
    </div>
    <p>تعرض القائمة الاسم وتاريخ إنشاء الملف الشخصي والدور النشط في المنصة. حالة تعطيل حساب المصادقة غير متاحة ضمن صلاحيات القراءة الحالية.</p>
    <p className="admin-user-count" role="status">{state === 'loading' ? 'جارٍ تحميل الحسابات…' : `عدد الحسابات الظاهرة: ${total}`}</p>
    {state === 'aal2' && <div role="alert" className="education-load-error">تتطلب إدارة الصلاحيات جلسة AAL2. أعد التحقق بخطوتين ثم حدّث القائمة.</div>}
    {state === 'denied' && <div role="alert" className="education-load-error">لا تتوفر صلاحية قراءة الحسابات. لن تُعرض بيانات غير مصرح بها.</div>}
    {state === 'error' && <div role="alert" className="education-load-error">{errorText(null)} <button type="button" onClick={refresh}>إعادة المحاولة</button></div>}
    {state === 'empty' && <p role="status">لا توجد حسابات في هذه الصفحة.</p>}
    {state === 'ready' && <div className="admin-user-list">{users.map((user) => {
      const selfAdministrator = user.id === currentUserId && user.activeRole === 'administrator'
      const roleSelection = selectedRoles[user.id] ?? user.activeRole ?? 'student'
      return <article className="exam-card admin-user-card" key={user.id}>
        <div className="admin-queue-card-heading">
          <div><h3>{user.displayName}</h3><p>معرّف الحساب: <bdi>{user.id}</bdi></p></div>
          <span className={`admin-status-pill ${user.activeRole ? 'is-approved' : 'is-rejected'}`}>{user.activeRole ? `دور نشط: ${roleLabels[user.activeRole]}` : 'لا يوجد دور نشط'}</span>
        </div>
        <dl className="admin-status-list"><div><dt>تاريخ إنشاء الملف</dt><dd><time dateTime={user.createdAt}>{new Date(user.createdAt).toLocaleDateString('ar-EG')}</time></dd></div><div><dt>حالة صلاحية المنصة</dt><dd>{user.activeRole ? 'نشطة' : 'غير نشطة'}</dd></div></dl>
        {selfAdministrator ? <p className="admin-action-hint">لا يمكن تغيير صلاحية المسؤول الحالي من هذه الجلسة.</p> : <div className="admin-user-role-actions">
          <label htmlFor={`admin-user-role-${user.id}`}>الدور المراد تعيينه<select id={`admin-user-role-${user.id}`} value={roleSelection} onChange={(event) => setSelectedRoles((current) => ({ ...current, [user.id]: event.target.value as AdminUserRole }))} disabled={busy || Boolean(pendingChange)}>{roles.map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}</select></label>
          <button className="destination-action" type="button" disabled={busy || Boolean(pendingChange) || user.activeRole === roleSelection} onClick={(event) => requestChange({ user, role: roleSelection, grant: true }, event.currentTarget)}>{user.activeRole ? 'تغيير الدور' : 'تعيين الدور'}</button>
          {user.activeRole && <button className="destination-action danger" type="button" disabled={busy || Boolean(pendingChange)} onClick={(event) => requestChange({ user, role: user.activeRole!, grant: false }, event.currentTarget)}>إلغاء الدور النشط</button>}
        </div>}
        {pendingChange?.user.id === user.id && <section className="admin-decision-panel" aria-labelledby="admin-user-confirm-title">
          <h4 id="admin-user-confirm-title" tabIndex={-1}>تأكيد {pendingChange.grant ? 'تعيين' : 'إلغاء'} دور {roleLabels[pendingChange.role]} للحساب</h4>
          <label htmlFor="admin-user-change-note">سبب التغيير <span>(مطلوب للتسجيل في سجل التدقيق)</span><textarea id="admin-user-change-note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={1000} rows={3} /></label>
          <div className="admin-decision-actions"><button type="button" className="destination-action" disabled={busy || !note.trim()} onClick={() => void confirmChange()}>{busy ? 'جارٍ الحفظ…' : 'تأكيد التغيير'}</button><button type="button" className="destination-action secondary" disabled={busy} onClick={cancelChange}>إلغاء</button></div>
        </section>}
      </article>
    })}</div>}
    {total > 0 && <nav className="admin-user-pagination" aria-label="صفحات الحسابات">
      <button className="destination-action secondary" type="button" disabled={offset === 0 || state === 'loading'} onClick={() => { setPendingChange(null); setState('loading'); setOffset(Math.max(0, offset - pageSize)) }}>السابق</button>
      <span>الحسابات {offset + 1}–{Math.min(offset + users.length, total)} من {total}</span>
      <button className="destination-action secondary" type="button" disabled={offset + pageSize >= total || state === 'loading'} onClick={() => { setPendingChange(null); setState('loading'); setOffset(offset + pageSize) }}>التالي</button>
    </nav>}
    {feedback && <p role={feedbackIsError ? 'alert' : 'status'} className={`admin-feedback ${feedbackIsError ? 'is-error' : 'is-success'}`}>{feedback}</p>}
  </section>
}
