import { useEffect, useRef, useState } from 'react'
import { AdminReviewError, decideTeacherApplication, loadTeacherApplications, type TeacherApplication } from '../data/adminReviewProvider'

export default function TeacherApplicationsPanel() {
  const [items, setItems] = useState<TeacherApplication[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'empty' | 'error' | 'denied' | 'aal2'>('loading')
  const [busyId, setBusyId] = useState('')
  const [pendingDecision, setPendingDecision] = useState<{ item: TeacherApplication; approve: boolean } | null>(null)
  const [note, setNote] = useState('')
  const returnFocusRef = useRef<HTMLButtonElement | null>(null)
  const [message, setMessage] = useState('')
  const [messageKind, setMessageKind] = useState<'success' | 'error' | ''>('')
  const [reload, setReload] = useState(0)
  useEffect(() => {
    let active = true
    loadTeacherApplications().then((rows) => { if (active) { setItems(rows); setState(rows.length ? 'ready' : 'empty') } })
      .catch((error: unknown) => { if (active) setState(error instanceof AdminReviewError && error.kind === 'aal2-required' ? 'aal2' : error instanceof AdminReviewError && error.kind === 'access-denied' ? 'denied' : 'error') })
    return () => { active = false }
  }, [reload])
  useEffect(() => {
    if (pendingDecision) document.getElementById('teacher-application-confirm-title')?.focus()
  }, [pendingDecision])
  function requestDecision(item: TeacherApplication, approve: boolean, trigger: HTMLButtonElement) {
    returnFocusRef.current = trigger
    setPendingDecision({ item, approve })
    setNote('')
    setMessage('')
    setMessageKind('')
  }
  async function decide() {
    if (!pendingDecision) return
    const { item, approve } = pendingDecision
    if (!approve && !note.trim()) { setMessage('أدخل سببًا للرفض قبل المتابعة.'); setMessageKind('error'); return }
    setBusyId(item.id); setMessage(''); setMessageKind('')
    try {
      await decideTeacherApplication(item.id, approve, note)
      setMessage(approve ? `تم اعتماد طلب ${item.displayName} وتحديث دوره من خلال قاعدة البيانات.` : `تم رفض طلب ${item.displayName}.`)
      setMessageKind('success')
      setPendingDecision(null)
      setState('loading')
      setReload((value) => value + 1)
      returnFocusRef.current = null
      window.requestAnimationFrame(() => document.getElementById('teacher-applications-title')?.focus())
    } catch (error) {
      if (error instanceof AdminReviewError && error.kind === 'aal2-required') { setMessage('انتهت صلاحية مستوى AAL2. أعد التحقق بخطوتين ثم أعد المحاولة.'); setState('aal2') }
      else if (error instanceof AdminReviewError && error.kind === 'access-denied') { setMessage('انتهت الجلسة أو لا تملك صلاحية إدارة الطلبات.'); setState('denied') }
      else if (error instanceof AdminReviewError && error.kind === 'invalid') setMessage('تمت معالجة الطلب مسبقًا أو لم تعد حالته معلّقة. حدّث القائمة.')
      else setMessage('تعذر تأكيد العملية من الخادم. حدّث القائمة قبل إعادة المحاولة.')
      setMessageKind('error')
    } finally { setBusyId('') }
  }
  return <section id="admin-teacher-applications" className="management-panel admin-section admin-teacher-applications" aria-labelledby="teacher-applications-title" aria-busy={state === 'loading' || Boolean(busyId)}>
    <div className="admin-section-heading"><div><p className="admin-section-kicker">طلبات المعلمين</p><h2 id="teacher-applications-title" tabIndex={-1}>اعتماد المعلمين</h2></div><p>راجع المجال والمؤهلات قبل اتخاذ قرار الاعتماد.</p></div>
    <p>لا تظهر الطلبات إلا بعد تحقق الجلسة والدور ومستوى AAL2. القرار وتغيير الدور ينفذهما RPC قاعدة البيانات بصورة ذرية.</p>
    {state === 'loading' && <p role="status">جارٍ التحقق من الصلاحية وتحميل الطلبات…</p>}
    {state === 'aal2' && <p role="alert">تتطلب هذه العملية جلسة AAL2. أكمل التحقق بخطوتين ثم أعد تحميل الصفحة.</p>}
    {state === 'denied' && <p role="alert">لا تملك صلاحية عرض طلبات المعلمين.</p>}
    {state === 'error' && <p role="alert">تعذر تحميل الطلبات. <button type="button" onClick={() => setReload((value) => value + 1)}>إعادة المحاولة</button></p>}
    {state === 'empty' && <p role="status">لا توجد طلبات معلّقة.</p>}
    {state === 'ready' && <p className="admin-user-count" role="status">طلبات تنتظر المراجعة: {items.length}</p>}
    {state === 'ready' && items.map((item) => <article className="exam-card admin-application-card" key={item.id}>
      <div className="admin-queue-card-heading"><div><h3>{item.displayName}</h3><p>المجال: {item.subjectArea}</p></div><span className="admin-status-pill is-pending">قيد المراجعة</span></div>
      <dl className="admin-status-list"><div><dt>تاريخ الطلب</dt><dd><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleDateString('ar-EG')}</time></dd></div><div><dt>حالة الطلب</dt><dd>قيد المراجعة</dd></div></dl>
      <details className="admin-application-details"><summary>عرض المؤهلات والتفاصيل</summary><p>{item.qualifications}</p><small>معرّف الطلب: <bdi>{item.id}</bdi></small></details>
      <p className="admin-action-hint">الاعتماد يحدّث دور الحساب عبر الإجراء الإداري المحمي. الرفض يتطلب سببًا.</p>
      <div className="admin-decision-actions"><button className="destination-action" type="button" disabled={Boolean(busyId) || Boolean(pendingDecision)} onClick={(event) => requestDecision(item, true, event.currentTarget)}>اعتماد طلب المعلم</button><button className="destination-action danger" type="button" disabled={Boolean(busyId) || Boolean(pendingDecision)} onClick={(event) => requestDecision(item, false, event.currentTarget)}>رفض الطلب</button></div>
      {pendingDecision?.item.id === item.id && <section className="admin-decision-panel" aria-labelledby="teacher-application-confirm-title">
        <h4 id="teacher-application-confirm-title" tabIndex={-1}>تأكيد {pendingDecision.approve ? 'اعتماد' : 'رفض'} طلب {item.displayName}</h4>
        {pendingDecision.approve ? <p>سيغيّر الاعتماد دور الحساب عبر الإجراء الإداري المحمي.</p> : <label htmlFor="teacher-application-rejection-note">سبب الرفض <span>(مطلوب)</span><textarea id="teacher-application-rejection-note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={2000} rows={3} /></label>}
        <div className="admin-decision-actions"><button className="destination-action" type="button" disabled={Boolean(busyId) || (!pendingDecision.approve && !note.trim())} onClick={() => void decide()}>{busyId === item.id ? 'جارٍ التنفيذ…' : 'تأكيد القرار'}</button><button className="destination-action secondary" type="button" disabled={Boolean(busyId)} onClick={() => { setPendingDecision(null); window.requestAnimationFrame(() => returnFocusRef.current?.focus()) }}>إلغاء</button></div>
      </section>}
    </article>)}
    {message && <p role={messageKind === 'error' ? 'alert' : 'status'} className={`admin-feedback ${messageKind === 'error' ? 'is-error' : 'is-success'}`}>{message}</p>}
  </section>
}
