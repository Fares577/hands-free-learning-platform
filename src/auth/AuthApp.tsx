import { Component, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { lazy } from 'react'
import { m } from 'motion/react'
import { dsPageEntranceProps } from '../components/ui/motionPresets'

const StudentCoursesScreen = lazy(() => import('../education/StudentCoursesScreen'))
const TeacherDashboard = lazy(() => import('../education/TeacherDashboard'))
const AdminReviewDashboard = lazy(() => import('../education/AdminReviewDashboard'))
const HeadTrackingControl = lazy(() => import('../HeadTrackingTester'))
import { authService, AuthenticationError, type AccountSnapshot } from './authService'
import { accountRouteForDestination, isPasswordRecoveryPath, normalizeAccountPath, resolveAccountRoute, type AccountNavigationPath } from './authRouting'
import { readTeacherApplicationForm } from './teacherApplicationForm'
import { AssistiveControlProvider } from '../assistive/AssistiveControlProvider'
import { ADMIN_ASSISTIVE_ACTIONS, STUDENT_ASSISTIVE_ACTIONS, TEACHER_ASSISTIVE_ACTIONS } from '../assistive/roleActions'
import VoiceControl from '../VoiceControl'
import { useAssistiveControl } from '../assistive/AssistiveControlProvider'
import { VoicePageActionController, createBrowserVoicePageEnvironment, type VoicePageIntent } from '../voice/voicePageActions'
import { COMMAND_REGISTRY } from '../voice/commandRegistry'
import './AuthApp.css'
import './AppShell.css'

type AuthPanel = 'login' | 'register' | 'email-pending' | 'forgot-password' | 'reset-password' | 'terms' | 'privacy'
type MfaGate = 'loading' | 'challenge' | 'enroll' | 'ready' | 'error'
type Enrollment = { id: string; totp?: { qr_code?: string; secret?: string; uri?: string } }

class LazyFeatureBoundary extends Component<{ children: ReactNode; errorFallback: ReactNode }, { hasError: boolean }> {
  state = { hasError: false }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  render() {
    return this.state.hasError ? this.props.errorFallback : this.props.children
  }
}

const loginFailure = 'تعذر تسجيل الدخول. تحقق من البريد الإلكتروني وكلمة المرور ثم حاول مجددًا.'
const genericFailure = 'تعذر إكمال الطلب الآن. حاول مرة أخرى بعد قليل.'

function errorMessage(error: unknown, fallback = genericFailure): string {
  if (!(error instanceof AuthenticationError)) return fallback
  const messages: Record<AuthenticationError['code'], string> = {
    invalid_input: 'راجع البيانات المدخلة ثم حاول مرة أخرى.',
    email_not_confirmed: 'أكد بريدك الإلكتروني أولًا، ثم سجّل الدخول.',
    not_authenticated: 'انتهت الجلسة أو لم تعد صالحة. سجّل الدخول من جديد.',
    access_denied: 'لا تملك صلاحية تنفيذ هذا الإجراء.',
    temporarily_unavailable: 'الخدمة مشغولة مؤقتًا. انتظر قليلًا ثم حاول مجددًا.',
    operation_failed: fallback,
  }
  return messages[error.code]
}

function Button({ children, busy, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean }) {
  return <button {...props} disabled={props.disabled || busy} aria-busy={busy || undefined}>{busy ? 'جارٍ التنفيذ…' : children}</button>
}

function Brand() {
  return <div className="account-brand" aria-label="مساحة تعلّم">
    <span className="account-brand-mark" aria-hidden="true">م</span>
    <span><strong>مساحة تعلّم</strong><small>منصتك، بطريقتك</small></span>
  </div>
}

function Field({ id, label, error, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string }) {
  return <div className="account-field">
    <label htmlFor={id}>{label}</label>
    <input id={id} {...props} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : props['aria-describedby']} />
    {error && <p id={`${id}-error`} className="account-field-error" role="alert">{error}</p>}
  </div>
}
function Notice({ children, kind = 'info' }: { children: ReactNode; kind?: 'info' | 'success' | 'error' }) {
  return <div className={`account-notice is-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>
}

function Policy({ type, onBack }: { type: 'terms' | 'privacy'; onBack: () => void }) {
  const privacy = type === 'privacy'
  return <article className="account-card policy-card" aria-labelledby="policy-title">
    <button className="account-back-link" type="button" onClick={onBack}>العودة إلى التسجيل</button>
    <p className="account-eyebrow">معلومات الحساب</p>
    <h1 id="policy-title">{privacy ? 'سياسة الخصوصية' : 'شروط الاستخدام'}</h1>
    <Notice>نص مبدئي للمشروع؛ يجب استبداله بالنص الرسمي المعتمد قبل الإطلاق.</Notice>
    {privacy ? <>
      <h2>ما الذي يستخدمه الحساب؟</h2>
      <p>يستخدم التسجيل الاسم والبريد الإلكتروني وبيانات المصادقة. وقد يتضمن طلب اعتماد المعلم مجال التخصص والمؤهلات التي يقدّمها صاحب الحساب.</p>
      <h2>بيانات التعلم</h2>
      <p>واجهة التعلم الحالية تجريبية؛ المقررات والتقدم الظاهر فيها محفوظ محليًا على هذا الجهاز ولا يمثل سجلًا تعليميًا محفوظًا في حسابك.</p>
      <h2>الكاميرا والميكروفون</h2>
      <p>لا تطلب شاشات الحساب إذن الكاميرا أو الميكروفون. في الواجهة التجريبية لا يبدأ الوصول إليهما إلا من أدواتهما وبمبادرة المستخدم.</p>
      <h2>طلبات المعلمين</h2>
      <p>تُعرض بيانات طلب الاعتماد لصاحبه وللمسؤولين المخولين بالمراجعة. لا يمنح إرسال الطلب صلاحيات تدريس.</p>
    </> : <>
      <h2>الحساب والاستخدام</h2>
      <p>قدّم بيانات تخصك، واحفظ كلمة مرورك، ولا تستخدم المنصة لمحاولة الوصول إلى حسابات أو بيانات لا تخصك.</p>
      <h2>الأدوار والصلاحيات</h2>
      <p>يُنشأ التسجيل العام بدور الطالب. طلب اعتماد المعلم لا يمنح صلاحية التدريس قبل موافقة الإدارة، ولا يستطيع المستخدم اختيار دور إداري من الواجهة.</p>
      <h2>النسخة التجريبية</h2>
      <p>المقررات والتقدم في واجهة الطالب الحالية بيانات عرض محلية، وليست محتوى أو سجلًا تعليميًا حقيقيًا مرتبطًا بالحساب.</p>
    </>}
  </article>
}

function AuthCard({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return <m.main {...dsPageEntranceProps} className="account-layout">
    <section className="account-panel">
      <Brand />
      {children}
      <footer className="account-footer">مساحة تعلّم · حساب آمن وتجربة ميسّرة</footer>
    </section>
    <aside className="account-aside" aria-label="عن المنصة">
      <div className="account-aside-orbit" aria-hidden="true"><span>م</span><i /><b /></div>
      <p className="account-eyebrow">خطوتك التالية تبدأ هنا</p>
      <h2>تعلّم يناسب<br />طريقتك.</h2>
      <p>أنشئ حسابك أو سجّل الدخول لمتابعة رحلتك التعليمية.</p>
      {aside}
    </aside>
  </m.main>
}

type WorkspaceRole = 'student' | 'teacher' | 'administrator'
type WorkspaceNavItem = { id: string; label: string; actionId: string; sectionId?: string }

const workspaceRoleLabels: Record<WorkspaceRole, string> = {
  student: 'طالب',
  teacher: 'معلم',
  administrator: 'مسؤول',
}

const workspaceNavigation: Record<WorkspaceRole, readonly WorkspaceNavItem[]> = {
  student: [
    { id: 'courses', label: 'مقرراتي', actionId: 'student.open-courses' },
    { id: 'assessments', label: 'اختباراتي', actionId: 'student.open-assessments' },
    { id: 'classes', label: 'صفوفي', actionId: 'student.open-invitations' },
  ],
  teacher: [
    { id: 'courses', label: 'الكورسات', actionId: 'teacher.open-courses' },
    { id: 'content', label: 'المحتوى', actionId: 'teacher.open-content', sectionId: 'teacher-content' },
    { id: 'assessments', label: 'الاختبارات', actionId: 'teacher.open-assessments', sectionId: 'teacher-assessments' },
    { id: 'classes', label: 'الفصول', actionId: 'teacher.open-classes' },
  ],
  administrator: [
    { id: 'user-management', label: 'إدارة الحسابات', actionId: 'administrator.open-user-management', sectionId: 'admin-user-management' },
    { id: 'teacher-applications', label: 'طلبات المعلمين', actionId: 'administrator.open-teacher-applications' },
    { id: 'course-reviews', label: 'مراجعة المقررات', actionId: 'administrator.open-course-reviews' },
  ],
}

function AccountBar({ snapshot, role, onSignOut, onEmergencyStop, busy }: {
  snapshot: AccountSnapshot
  role?: WorkspaceRole
  onSignOut: () => void
  onEmergencyStop?: () => void
  busy: boolean
}) {
  return <header className="account-session-bar">
    <Brand />
    <div className="account-session-user"><span>{snapshot.profile.display_name}</span><small>{role ? `${workspaceRoleLabels[role]} · ` : ''}{snapshot.user.email}</small></div>
    {onEmergencyStop && <Button className="account-button account-button-emergency" type="button" onClick={onEmergencyStop}>إيقاف طارئ</Button>}
    <Button className="account-button account-button-quiet" type="button" onClick={onSignOut} busy={busy}>تسجيل الخروج</Button>
  </header>
}

function WorkspaceVoiceControl({ emergencyStopVersion }: { emergencyStopVersion: number }) {
  const assistive = useAssistiveControl()
  const [expanded, setExpanded] = useState(false)
  const voiceInput = assistive.input('voice')
  const dictationActive = assistive.state.activeSources.includes('dictation')
  const role = assistive.context.role
  const registerHandler = assistive.registerHandler
  const dispatchAssistiveAction = assistive.dispatch
  const landingCommandIntent = role === 'student' ? 'courses' : role === 'teacher' ? 'teacher-courses' : 'admin-course-reviews'
  const landingActionAvailable = assistive.availableVoiceIntents.includes(landingCommandIntent)
  const availableVoiceIntentsRef = useRef(assistive.availableVoiceIntents)
  const navigationSequence = useRef(0)
  const pageActions = useMemo(() => new VoicePageActionController(createBrowserVoicePageEnvironment()), [])

  useEffect(() => { availableVoiceIntentsRef.current = assistive.availableVoiceIntents }, [assistive.availableVoiceIntents])

  useEffect(() => {
    if (!landingActionAvailable) return
    const homeActionId = role === 'student' ? 'student.open-courses'
      : role === 'teacher' ? 'teacher.open-courses' : 'administrator.open-course-reviews'
    const unregister = registerHandler(`${role}.home`, () => dispatchAssistiveAction({
      actionId: homeActionId,
      source: 'voice',
      eventId: `voice-home:${role}:${++navigationSequence.current}`,
    }).message)
    return unregister
  }, [dispatchAssistiveAction, landingActionAvailable, registerHandler, role])

  useEffect(() => {
    const intents: VoicePageIntent[] = ['scroll-top', 'scroll-bottom', 'scroll-up', 'scroll-down', 'scroll-page-up', 'scroll-page-down', 'start-scroll-up', 'start-scroll-down', 'stop-scroll', 'activate-named-target', 'open-named-target', 'focus-named-field', 'select-named-option', 'type-text', 'clear-focused-field', 'next-control', 'previous-control', 'close-dialog', 'explain-named-target', 'choose-first-target', 'choose-second-target', 'confirm-voice-action', 'start-dictation', 'stop-dictation']
    const unregisterPageActions = intents.map((intent) => registerHandler(`${role}.page.${intent}`, (payload) => pageActions.execute(intent, typeof payload?.argument === 'string' ? payload.argument : '')))
    const clearPageState = () => pageActions.stopForNavigation()
    const onVisibility = () => { if (document.visibilityState === 'hidden') pageActions.stopForNavigation() }
    window.addEventListener('assistive-page-change', clearPageState)
    window.addEventListener('assistive-emergency-stop', clearPageState)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      unregisterPageActions.forEach((unregister) => unregister())
      window.removeEventListener('assistive-page-change', clearPageState)
      window.removeEventListener('assistive-emergency-stop', clearPageState)
      document.removeEventListener('visibilitychange', onVisibility)
      pageActions.dispose()
    }
  }, [pageActions, registerHandler, role])

  useEffect(() => {
    const unregisterHelp = registerHandler(`${role}.help`, () => {
      setExpanded(true)
      return 'دليل التحكم الصوتي ظاهر في هذه اللوحة. استخدم «الأوامر المتاحة» لعرض الأوامر الفعالة لدورك.'
    })
    const unregisterCommands = registerHandler(`${role}.available-commands`, () => {
      const available = new Set(availableVoiceIntentsRef.current)
      const labels = COMMAND_REGISTRY.filter(({ intent }) => available.has(intent)).map(({ label }) => label)
      return labels.length ? `الأوامر المتاحة: ${labels.join('، ')}.` : 'لا توجد أوامر صوتية متاحة في هذا القسم حاليًا.'
    })
    return () => { unregisterCommands(); unregisterHelp() }
  }, [registerHandler, role])

  return <section className="assistive-voice-workspace" aria-label="التحكم الصوتي الاختياري">
    <div className="assistive-voice-workspace-heading">
      <div><strong>التحكم الصوتي</strong><span>{assistive.state.activeSources.includes('voice') ? 'الميكروفون نشط' : 'الميكروفون متوقف'}</span></div>
      <button type="button" className="account-button account-button-secondary" aria-expanded={expanded} aria-controls="workspace-voice-panel" onClick={() => setExpanded((open) => !open)}>
        {expanded ? 'إخفاء التحكم الصوتي' : 'إعداد التحكم الصوتي'}
      </button>
    </div>
    <div id="workspace-voice-panel" className="assistive-voice-workspace-panel" hidden={!expanded}>
      <VoiceControl
        workspaceMode
        visible={expanded}
        inputBlocked={dictationActive}
        availableIntents={assistive.availableVoiceIntents}
        onBack={() => setExpanded(false)}
        onNavigate={() => 'هذا الأمر غير متاح داخل مساحة الحساب.'}
        onHelp={() => 'راجع قائمة الأوامر الظاهرة هنا.'}
        onBackNavigation={() => 'لا يوجد قسم سابق محفوظ.'}
        onCancel={() => 'لا يوجد إجراء معلّق لإلغائه.'}
        onEducationCommand={() => 'هذا الأمر غير متاح داخل مساحة الحساب.'}
        emergencyStopVersion={emergencyStopVersion}
        onAssistiveIntent={(intent, phrase, argument) => assistive.dispatchVoiceIntent(intent, `workspace:${intent}:${phrase}`, { matchedPhrase: phrase, argument })}
        onNavigationSuccess={() => { pageActions.stopForNavigation(); setExpanded(false) }}
        onInputActiveChange={voiceInput.setActive}
      />
    </div>
  </section>
}

function WorkspaceHeadTracking({ role, expanded, onToggle, emergencyStopVersion, stopHandleRef }: {
  role: WorkspaceRole
  expanded: boolean
  onToggle: () => void
  emergencyStopVersion: number
  stopHandleRef: { current: (() => void) | null }
}) {
  const assistive = useAssistiveControl()
  const headInput = assistive.input('head')
  const activateTarget = useCallback((target: HTMLElement, eventId: string) => {
    return headInput.invoke(`${role}.activate-visible-target`, eventId, { target })
  }, [headInput, role])
  return <section className="assistive-head-workspace" aria-label="التحكم الاختياري بتتبّع الرأس">
    <div className="assistive-voice-workspace-heading">
      <div><strong>تتبّع الرأس</strong><span>{assistive.state.activeSources.includes('head') ? 'التتبع نشط' : 'التتبع متوقف'}</span></div>
      <button type="button" className="account-button account-button-secondary" aria-expanded={expanded} aria-controls="workspace-head-panel" onClick={onToggle}>
        {expanded ? 'إخفاء إعداد تتبّع الرأس' : 'إعداد تتبّع الرأس'}
      </button>
    </div>
    {expanded && <div id="workspace-head-panel" className="assistive-head-workspace-panel">
      <LazyFeatureBoundary errorFallback={<div role="alert"><p>تعذّر تحميل أداة تتبّع الرأس. يمكنك متابعة استخدام مساحة العمل دونها.</p><button type="button" className="account-button account-button-secondary" onClick={onToggle}>إغلاق اللوحة</button></div>}>
        <Suspense fallback={<p role="status" aria-live="polite">جارٍ تحميل أداة تتبّع الرأس…</p>}>
          <HeadTrackingControl
            workspaceMode
            onClose={onToggle}
            emergencyStopVersion={emergencyStopVersion}
            cancelRequest={0}
            routeKey={role}
            targetScopeSelector="#app-shell-navigation, #app-shell-workspace"
            stopHandleRef={stopHandleRef}
            onActivateTarget={activateTarget}
            onInputActiveChange={headInput.setActive}
          />
        </Suspense>
      </LazyFeatureBoundary>
    </div>}
  </section>
}

function AppShell({ snapshot, role, onSignOut, signOutBusy, children }: {
  snapshot: AccountSnapshot
  role: WorkspaceRole
  onSignOut: () => void
  signOutBusy: boolean
  children: ReactNode
}) {
  const assistive = useAssistiveControl()
  const [activeItem, setActiveItem] = useState(workspaceNavigation[role][0].id)
  const [emergencyStopVersion, setEmergencyStopVersion] = useState(0)
  const [headTrackingExpanded, setHeadTrackingExpanded] = useState(false)
  const headTrackingStopRef = useRef<(() => void) | null>(null)
  const headActivationRef = useRef(false)
  const eventCounter = useRef(0)
  const voiceInput = assistive.input('voice')
  const headInput = assistive.input('head')
  const studentActionDestinations: Record<string, string> = {
    'student.open-courses': 'courses',
    'student.open-assessments': 'assessments',
    'student.open-invitations': 'classes',
  }
  const backDestination = assistive.state.lastAction === 'student.back-section'
    ? assistive.state.message.includes('التقييمات') ? 'assessments' : 'courses'
    : undefined
  const teacherActionDestinations: Record<string, string> = {
    'teacher.open-courses': 'courses',
    'teacher.open-content': 'content',
    'teacher.open-assessments': 'assessments',
    'teacher.open-classes': 'classes',
  }
  const adminActionDestinations: Record<string, string> = {
    'administrator.open-user-management': 'user-management',
    'administrator.open-teacher-applications': 'teacher-applications',
    'administrator.open-course-reviews': 'course-reviews',
  }
  const activeNavigationItem = role === 'student'
    ? backDestination ?? studentActionDestinations[assistive.state.lastAction] ?? activeItem
    : role === 'teacher' ? teacherActionDestinations[assistive.state.lastAction] ?? activeItem : adminActionDestinations[assistive.state.lastAction] ?? activeItem

  const registerHandler = assistive.registerHandler
  useEffect(() => registerHandler(`${role}.activate-visible-target`, (payload) => {
    const target = payload?.target as HTMLElement | undefined
    if (!target?.isConnected || typeof target.click !== 'function') return 'العنصر لم يعد متاحًا؛ لم يتم تفعيله.'
    headActivationRef.current = true
    try { target.click() } finally { headActivationRef.current = false }
    return 'تم تفعيل العنصر المركّز.'
  }), [registerHandler, role])

  function stopAssistiveInputs() {
    window.dispatchEvent(new Event('assistive-emergency-stop'))
    headTrackingStopRef.current?.()
    voiceInput.setActive(false)
    assistive.input('dictation').setActive(false)
    headInput.setActive(false)
    setEmergencyStopVersion((version) => version + 1)
  }

  function navigate(item: WorkspaceNavItem, event: MouseEvent<HTMLButtonElement>) {
    window.dispatchEvent(new Event('assistive-page-change'))
    const source = headActivationRef.current ? 'head' : event.detail === 0 ? 'keyboard' : 'pointer'
    const input = assistive.input(source)
    const destination = role === 'teacher' && item.sectionId && !document.getElementById(item.sectionId)
      ? workspaceNavigation.teacher[0]
      : item
    const eventId = `app-shell:${role}:${destination.id}:${++eventCounter.current}`
    setActiveItem(destination.id)
    input.invoke(destination.actionId, eventId)
    if (destination.sectionId) {
      window.requestAnimationFrame(() => {
        input.invoke(`${role}.focus-workspace-section`, `${eventId}:section`, { sectionId: destination.sectionId })
      })
    }
  }

  return <div className="authenticated-app-shell" dir="rtl">
    <AccountBar snapshot={snapshot} role={role} onSignOut={onSignOut} onEmergencyStop={stopAssistiveInputs} busy={signOutBusy} />
    <nav id="app-shell-navigation" className="app-shell-navigation" aria-label="التنقل الرئيسي">
      {workspaceNavigation[role].map((item) => <button
        key={item.id}
        type="button"
        className="app-shell-navigation-item"
        aria-current={activeNavigationItem === item.id ? 'page' : undefined}
        onClick={(event) => navigate(item, event)}
      >{item.label}</button>)}
    </nav>
    <div id="app-shell-workspace" className="app-shell-workspace">{children}</div>
    <aside className="app-shell-assistive-dock" aria-label="أدوات التحكم المساعدة">
      <WorkspaceVoiceControl emergencyStopVersion={emergencyStopVersion} />
      <WorkspaceHeadTracking role={role} expanded={headTrackingExpanded} onToggle={() => setHeadTrackingExpanded((value) => !value)} emergencyStopVersion={emergencyStopVersion} stopHandleRef={headTrackingStopRef} />
    </aside>
  </div>
}

export default function AuthApp() {
  const hasBackendConfig = Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY)
  const [pathname, setPathname] = useState(() => normalizeAccountPath(window.location.pathname))
  const [recoveryPath, setRecoveryPath] = useState(isPasswordRecoveryPath(window.location.pathname))
  const [panel, setPanel] = useState<AuthPanel>(() => isPasswordRecoveryPath(window.location.pathname) ? 'reset-password' : 'login')
  const [session, setSession] = useState<Session | null>(null)
  const [sessionReady, setSessionReady] = useState(!hasBackendConfig)
  const [snapshot, setSnapshot] = useState<AccountSnapshot | null>(null)
  const [snapshotError, setSnapshotError] = useState('')
  const [routeCheckCompletion, setRouteCheckCompletion] = useState<{ session: Session; pathname: string } | null>(null)
  const [mfaGate, setMfaGate] = useState<MfaGate>('loading')
  const [pendingFactor, setPendingFactor] = useState<Enrollment | null>(null)
  const [notice, setNotice] = useState('')
  const [formError, setFormError] = useState(() => {
    const urlError = new URLSearchParams(window.location.search + '&' + window.location.hash.slice(1))
    return urlError.has('error') || urlError.has('error_description')
      ? 'انتهت صلاحية الرابط أو لم يعد صالحًا. اطلب رابطًا جديدًا ثم حاول مجددًا.'
      : ''
  })
  const [busy, setBusy] = useState(false)
  const [email, setEmail] = useState('')
  const [cooldown, setCooldown] = useState(0)
  const [passwordUpdated, setPasswordUpdated] = useState(false)
  const [registerConfirmError, setRegisterConfirmError] = useState('')
  const [resetConfirmError, setResetConfirmError] = useState('')
  const [applicationBusy, setApplicationBusy] = useState(false)
  const currentPanel = recoveryPath && panel !== 'terms' && panel !== 'privacy' ? 'reset-password' : panel
  const previousPanel = useRef(currentPanel)
  const routeCheckBusy = Boolean(session && !recoveryPath && (routeCheckCompletion?.session !== session || routeCheckCompletion.pathname !== pathname))

  const navigateAccountRoute = useCallback((path: AccountNavigationPath, replace = false) => {
    if (replace) window.history.replaceState({}, '', path)
    else window.history.pushState({}, '', path)
    setPathname(path)
    if (path === '/reset-password') setRecoveryPath(true)
  }, [])

  useEffect(() => {
    const onPopState = () => {
      const path = normalizeAccountPath(window.location.pathname)
      setPathname(path)
      setRecoveryPath(isPasswordRecoveryPath(path))
      if (isPasswordRecoveryPath(path)) setPanel('reset-password')
      else if (path === '/') setPanel('login')
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    if (previousPanel.current === currentPanel) return
    previousPanel.current = currentPanel
    const heading = document.querySelector<HTMLElement>('.account-card h1')
    if (!heading) return
    heading.tabIndex = -1
    heading.focus({ preventScroll: true })
  }, [currentPanel])

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setTimeout(() => setCooldown((value) => Math.max(0, value - 1)), 1000)
    return () => window.clearTimeout(timer)
  }, [cooldown])

  useEffect(() => {
    if (!hasBackendConfig) return
    let active = true
    let eventVersion = 0
    const unsubscribe = authService.onAuthStateChange((event, nextSession) => {
      eventVersion += 1
      if (!active) return
      setSession(nextSession)
      if (event === 'SIGNED_OUT') setNotice('انتهت الجلسة. سجّل الدخول مجددًا للمتابعة.')
      setSessionReady(true)
      if (!nextSession) {
        setSnapshot(null)
        setMfaGate('loading')
      }
      if (event === 'SIGNED_IN' || event === 'PASSWORD_RECOVERY') {
        setNotice(event === 'PASSWORD_RECOVERY' ? 'تم التحقق من رابط الاستعادة. عيّن كلمة مرور جديدة.' : 'تم تسجيل الدخول بنجاح.')
      }
    })
    const initialVersion = eventVersion
    authService.getSession().then((initialSession) => {
      if (active && eventVersion === initialVersion) setSession(initialSession)
      if (active) setSessionReady(true)
    }).catch(() => {
      if (active) {
        setSnapshotError('تعذر التحقق من الجلسة. أعد تحميل الصفحة أو سجّل الدخول من جديد.')
        setSessionReady(true)
      }
    })
    return () => { active = false; unsubscribe() }
  }, [hasBackendConfig])

  useEffect(() => {
    if (!session || recoveryPath) return
    let active = true
    const checkedSession = session
    const checkedPathname = pathname
    void (async () => {
      try {
        const account = await authService.getAccountSnapshot()
        if (!active) return
        setSnapshot(account)
        setSnapshotError('')
        if (account.profile.disabled_at) {
          setMfaGate('ready')
        } else if (account.roles.includes('administrator')) {
          const [assurance, factors] = await Promise.all([authService.getMfaAssurance(), authService.listMfaFactors()]) as [
            { currentLevel: string | null; nextLevel: string | null },
            { totp?: Array<{ id: string; status: string }> },
          ]
          if (!active) return
          if (assurance.currentLevel === 'aal2') setMfaGate('ready')
          else if (assurance.nextLevel === 'aal2' && factors.totp?.some((factor) => factor.status === 'verified')) {
            const factor = factors.totp.find((candidate) => candidate.status === 'verified')
            setPendingFactor(factor ? { id: factor.id } : null)
            setMfaGate('challenge')
          } else setMfaGate('enroll')
        } else {
          setMfaGate('ready')
        }
      } catch (error: unknown) {
        if (active) {
          setSnapshotError(errorMessage(error, 'تعذر تحميل بيانات الحساب. أعد المحاولة أو سجّل الخروج.'))
          setMfaGate('error')
        }
      } finally {
        if (active) setRouteCheckCompletion({ session: checkedSession, pathname: checkedPathname })
      }
    })()
    return () => { active = false }
  }, [pathname, session, recoveryPath])

  const latestApplication = useMemo(() => snapshot?.teacherApplications[0] ?? null, [snapshot])
  const destination = snapshot ? resolveAccountRoute(pathname, snapshot.roles, latestApplication?.status, mfaGate === 'ready', Boolean(snapshot.profile.disabled_at)) : 'access-denied'

  useEffect(() => {
    if (!session || recoveryPath || routeCheckBusy || !snapshot) return
    if (destination === 'password-recovery') return
    const canonicalPath = accountRouteForDestination(destination)
    if (pathname === '/' || destination === 'disabled' || destination === 'access-denied' && pathname !== '/access-denied') {
      if (pathname !== canonicalPath) window.history.replaceState({}, '', canonicalPath)
    }
  }, [destination, pathname, recoveryPath, routeCheckBusy, session, snapshot])

  async function refreshSnapshot() {
    const account = await authService.getAccountSnapshot()
    setSnapshot(account)
  }

  function openPanel(next: AuthPanel) {
    setPanel(next)
    setNotice('')
    setFormError('')
    setPasswordUpdated(false)
  }

  async function handleRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true); setFormError(''); setNotice(''); setRegisterConfirmError('')
    const form = new FormData(event.currentTarget)
    const nextEmail = String(form.get('email') ?? '').trim().toLowerCase()
    const password = String(form.get('password') ?? '')
    if (password !== String(form.get('confirmPassword') ?? '')) {
      setBusy(false); setRegisterConfirmError('كلمتا المرور غير متطابقتين.'); return
    }
    try {
      const result = await authService.registerStudent(nextEmail, password, String(form.get('displayName') ?? ''))
      setEmail(nextEmail)
      if (result.emailVerificationRequired) {
        openPanel('email-pending')
        setEmail(nextEmail)
        setNotice('أرسلنا رسالة تأكيد إلى بريدك. افتح الرابط للمتابعة، ثم ارجع إلى هذه الصفحة.')
        setCooldown(60)
      } else {
        setNotice('تم إنشاء الحساب وتسجيل الدخول.')
      }
    } catch (error) { setFormError(errorMessage(error, 'تعذر إنشاء الحساب. راجع البيانات وحاول مجددًا.')) }
    finally { setBusy(false) }
  }
  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true); setFormError(''); setNotice('')
    const form = new FormData(event.currentTarget)
    const nextEmail = String(form.get('email') ?? '').trim().toLowerCase()
    try {
      await authService.signIn(nextEmail, String(form.get('password') ?? ''))
      setEmail(nextEmail)
    } catch (error) { setFormError(errorMessage(error, loginFailure)) }
    finally { setBusy(false) }
  }

  async function handleResend() {
    if (!email || cooldown > 0 || busy) return
    setBusy(true); setFormError(''); setNotice('')
    try {
      await authService.resendEmailConfirmation(email, window.location.origin)
      setNotice('إذا كان الحساب بحاجة إلى التأكيد، فستصلك رسالة على البريد المدخل.')
      setCooldown(60)
    } catch (error) { setFormError(errorMessage(error)) }
    finally { setBusy(false) }
  }

  async function handleForgotPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true); setFormError(''); setNotice('')
    const form = new FormData(event.currentTarget)
    const nextEmail = String(form.get('email') ?? '').trim().toLowerCase()
    try {
      await authService.requestPasswordReset(nextEmail, `${window.location.origin}/reset-password`)
      setEmail(nextEmail)
      setNotice('إذا كان البريد مرتبطًا بحساب، فستصلك رسالة تحتوي على رابط آمن لتعيين كلمة مرور جديدة.')
    } catch (error) { setFormError(errorMessage(error)) }
    finally { setBusy(false) }
  }

  async function handlePasswordUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true); setFormError(''); setNotice(''); setResetConfirmError('')
    const form = new FormData(event.currentTarget)
    const password = String(form.get('password') ?? '')
    if (password !== String(form.get('confirmPassword') ?? '')) {
      setBusy(false); setResetConfirmError('كلمتا المرور غير متطابقتين.'); return
    }
    try {
      await authService.updatePassword(password)
      setPasswordUpdated(true)
      setNotice('تم تحديث كلمة المرور. سجّل الدخول مجددًا للمتابعة.')
      await authService.signOut()
      navigateAccountRoute('/', true)
      setRecoveryPath(false)
      setPanel('login')
    } catch (error) { setFormError(errorMessage(error, 'تعذر تحديث كلمة المرور. افتح رابط استعادة صالحًا ثم حاول مجددًا.')) }
    finally { setBusy(false) }
  }
  async function handleSignOut() {
    setBusy(true); setFormError('')
    try { await authService.signOut(); navigateAccountRoute('/', true); setNotice('تم تسجيل الخروج.') }
    catch (error) { setFormError(errorMessage(error)) }
    finally { setBusy(false) }
  }

  async function handleTeacherApplication(event: FormEvent<HTMLFormElement>, resubmit = false) {
    event.preventDefault()
    setApplicationBusy(true); setFormError(''); setNotice('')
    const { subject, qualifications } = readTeacherApplicationForm(new FormData(event.currentTarget))
    try {
      if (resubmit) await authService.resubmitTeacherApplication(subject, qualifications)
      else await authService.submitTeacherApplication(subject, qualifications)
      await refreshSnapshot()
      if (!resubmit) navigateAccountRoute('/teacher/pending')
      else setNotice('تم إرسال طلب الاعتماد. ستبقى صلاحيات التدريس موقوفة حتى مراجعة الإدارة.')
    } catch (error) { setFormError(errorMessage(error, 'تعذر إرسال الطلب. تأكد من تأكيد بريدك الإلكتروني ثم حاول مجددًا.')) }
    finally { setApplicationBusy(false) }
  }

  async function beginTotpEnrollment() {
    setBusy(true); setFormError('')
    try {
      const result = await authService.enrollTotp(`إدارة المنصة ${new Date().toLocaleDateString('ar-EG')}`) as Enrollment
      setPendingFactor(result)
      setMfaGate('enroll')
    } catch (error) { setFormError(errorMessage(error, 'تعذر بدء إعداد المصادقة. حاول مجددًا أو تواصل مع مسؤول المنصة.')) }
    finally { setBusy(false) }
  }

  async function verifyAdminTotp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!pendingFactor?.id) { setFormError('ابدأ إعداد تطبيق المصادقة أولًا.'); return }
    setBusy(true); setFormError(''); setNotice('')
    const form = new FormData(event.currentTarget)
    const code = String(form.get('code') ?? '').replace(/\s/g, '')
    try {
      await authService.verifyTotp(pendingFactor.id, code)
      const assurance = await authService.getMfaAssurance() as { currentLevel: string | null }
      if (assurance.currentLevel !== 'aal2') throw new AuthenticationError('access_denied', 'Authentication request could not be completed.')
      setMfaGate('ready'); setPendingFactor(null); setNotice('تم التحقق بخطوتين. أصبحت جلسة الإدارة عند مستوى AAL2.')
    } catch (error) { setFormError(errorMessage(error, 'الرمز غير صحيح أو انتهت صلاحيته. تحقق من تطبيق المصادقة وحاول مجددًا.')) }
    finally { setBusy(false) }
  }


  if (!hasBackendConfig) return <AuthCard aside={<p className="account-aside-note">يمكنك استعراض الواجهة التجريبية يدويًا في بيئة التطوير.</p>}>
    <section className="account-card" aria-labelledby="config-title">
      <p className="account-eyebrow">إعداد الاتصال</p>
      <h1 id="config-title">خدمة الحسابات غير مهيأة</h1>
      <p>لم يُعثر على إعدادات Supabase العامة اللازمة للواجهة. لم يتم فتح بيانات تجريبية تلقائيًا.</p>
      <Notice kind="error">تحقق من إعدادات VITE_SUPABASE_URL وVITE_SUPABASE_ANON_KEY المحلية. لا تضع مفتاح الخدمة في الواجهة.</Notice>
      {import.meta.env.DEV && <a className="account-button account-button-secondary" href="/demo.html">استعراض الواجهة التجريبية دون حساب</a>}
    </section>
  </AuthCard>

  if (!sessionReady) return <div className="account-loading" role="status" aria-live="polite"><Brand /><span className="account-spinner" aria-hidden="true" /> جارٍ التحقق من الجلسة…</div>

  if (session && !recoveryPath && routeCheckBusy) return <div className="account-loading" role="status" aria-live="polite"><Brand /><span className="account-spinner" aria-hidden="true" /> جارٍ التحقق من صلاحيات المسار…</div>

  if (session && !recoveryPath && !snapshot && !snapshotError) return <div className="account-loading" role="status" aria-live="polite"><Brand /><span className="account-spinner" aria-hidden="true" /> جارٍ تحميل بيانات الحساب…</div>

  if (session && !recoveryPath && !snapshot) return <AuthCard>
    <section className="account-card" aria-labelledby="session-error-title">
      <p className="account-eyebrow">الحساب</p><h1 id="session-error-title">تعذر تحميل بيانات الحساب</h1>
      <Notice kind="error">{snapshotError || 'تعذر التحقق من صلاحيات الحساب. لن نعرض مساحة محمية قبل نجاح التحقق.'}</Notice>
      <Button className="account-button" type="button" onClick={handleSignOut} busy={busy}>تسجيل الخروج</Button>
    </section>
  </AuthCard>

  if (session && !recoveryPath && snapshot) {
    if (destination === 'disabled') return <><AccountBar snapshot={snapshot} onSignOut={handleSignOut} busy={busy} /><main className="role-scaffold"><p className="account-eyebrow">حالة الحساب</p><h1>الحساب معطّل</h1><Notice kind="error">تم إيقاف الوصول إلى مساحات التعلّم. تواصل مع مسؤول المنصة إذا كنت تعتقد أن هذا خطأ.</Notice><Button className="account-button" type="button" onClick={handleSignOut} busy={busy}>تسجيل الخروج</Button></main></>
    if (snapshot.roles.includes('administrator')) {
      if (mfaGate === 'loading') return <div className="account-loading" role="status" aria-live="polite"><Brand /><span className="account-spinner" aria-hidden="true" /> جارٍ التحقق من مستوى حماية جلسة الإدارة…</div>
      if (mfaGate === 'error') return <AuthCard><section className="account-card" aria-labelledby="mfa-error-title"><h1 id="mfa-error-title">تعذر التحقق من المصادقة الإضافية</h1><Notice kind="error">لن نعرض مساحة الإدارة حتى يؤكد الخادم مستوى AAL2.</Notice><Button className="account-button" type="button" onClick={handleSignOut} busy={busy}>تسجيل الخروج</Button></section></AuthCard>
      if (mfaGate === 'challenge' || mfaGate === 'enroll') return <AuthCard>
        <section className="account-card" aria-labelledby="mfa-title">
          <p className="account-eyebrow">حماية حساب الإدارة</p><h1 id="mfa-title">التحقق بخطوتين</h1>
          <p>تتطلب الوظائف الإدارية جلسة بمستوى AAL2. صلاحية الدور وحدها لا تكفي.</p>
          {mfaGate === 'enroll' ? <>
            {!pendingFactor ? <><Notice>اربط تطبيق مصادقة يدعم TOTP. لن تظهر وظائف الإدارة قبل تأكيد الرمز والتحقق من AAL2.</Notice>
              <Button className="account-button" type="button" onClick={() => { void beginTotpEnrollment() }} busy={busy}>إعداد تطبيق المصادقة</Button></> : <>
              <p>امسح رمز QR في تطبيق المصادقة. إذا تعذر المسح، أدخل المفتاح يدويًا.</p>
              {pendingFactor.totp?.qr_code && <img className="account-qr" src={pendingFactor.totp.qr_code} alt="رمز QR لإعداد المصادقة الثنائية" />}
              {pendingFactor.totp?.secret && <div className="account-secret"><span>مفتاح الإعداد اليدوي</span><code dir="ltr">{pendingFactor.totp.secret}</code></div>}
              <form className="account-form" onSubmit={verifyAdminTotp}>
                <Field id="enroll-code" name="code" label="رمز التحقق من التطبيق" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,8}" maxLength={8} required dir="ltr" />
                <Button className="account-button" type="submit" busy={busy}>تأكيد الإعداد</Button>
              </form>
            </>}
          </> : <>
            <p>أدخل الرمز الحالي من تطبيق المصادقة لإكمال تسجيل الدخول الإداري.</p>
            <form className="account-form" onSubmit={verifyAdminTotp}>
              {pendingFactor?.id ? <Field id="admin-code" name="code" label="رمز المصادقة" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,8}" maxLength={8} required dir="ltr" /> : <Notice>يلزم اختيار عامل مصادقة موثّق قبل التحقق.</Notice>}
              <Button className="account-button" type="submit" busy={busy} disabled={!pendingFactor?.id}>تحقق وافتح مساحة الإدارة</Button>
            </form>
          </>}
          {formError && <Notice kind="error">{formError}</Notice>}
          <Button className="account-button account-button-quiet" type="button" onClick={handleSignOut} busy={busy}>إلغاء وتسجيل الخروج</Button>
        </section>
      </AuthCard>
      if (mfaGate === 'ready') return <AssistiveControlProvider role="administrator" page="administrator.workspace" actions={ADMIN_ASSISTIVE_ACTIONS}><AppShell snapshot={snapshot} role="administrator" onSignOut={handleSignOut} signOutBusy={busy}><LazyFeatureBoundary errorFallback={<p role="alert">تعذّر تحميل مساحة الإدارة. أعد تحميل الصفحة أو سجّل الخروج.</p>}><Suspense fallback={<p role="status" aria-live="polite">جارٍ تحميل مساحة الإدارة…</p>}><AdminReviewDashboard /></Suspense></LazyFeatureBoundary></AppShell></AssistiveControlProvider>
    }

    if (destination === 'teacher') return <AssistiveControlProvider role="teacher" page="teacher.workspace" actions={TEACHER_ASSISTIVE_ACTIONS}><AppShell snapshot={snapshot} role="teacher" onSignOut={handleSignOut} signOutBusy={busy}><LazyFeatureBoundary errorFallback={<p role="alert">تعذّر تحميل مساحة المعلم. أعد تحميل الصفحة أو سجّل الخروج.</p>}><Suspense fallback={<p role="status" aria-live="polite">جارٍ تحميل مساحة المعلم…</p>}><TeacherDashboard /></Suspense></LazyFeatureBoundary></AppShell></AssistiveControlProvider>

    if (destination === 'teacher-pending' || destination === 'teacher-rejected') return <><AccountBar snapshot={snapshot} onSignOut={handleSignOut} busy={busy} /><main className="role-scaffold"><p className="account-eyebrow">طلب اعتماد المعلم</p>
      {latestApplication?.status === 'pending' ? <><h1>طلبك قيد المراجعة</h1><p>لا يملك الحساب صلاحيات التدريس حتى تعتمد الإدارة الطلب.</p><dl className="application-summary"><div><dt>التخصص</dt><dd>{latestApplication.subject_area}</dd></div><div><dt>الحالة</dt><dd>قيد المراجعة</dd></div></dl></>
          : latestApplication?.status === 'rejected' ? <><h1>يمكنك تحديث طلبك</h1><Notice kind="error">لم يُعتمد الطلب السابق. عدّل المعلومات المطلوبة ثم أعد تقديمه للمراجعة. إعادة التقديم لا تمنح صلاحيات تدريس.</Notice><form id="account-form" className="account-form application-form" onSubmit={(event) => handleTeacherApplication(event, true)}><Field id="resubmit-subject" name="subject" label="مجال التخصص" defaultValue={latestApplication.subject_area} required minLength={2} maxLength={120} /><div className="account-field"><label htmlFor="resubmit-qualifications">المؤهلات والخبرة</label><textarea id="resubmit-qualifications" name="qualifications" defaultValue={latestApplication.qualifications} required minLength={10} maxLength={8000} rows={5} /></div><Button className="account-button" type="submit" busy={applicationBusy}>إعادة تقديم الطلب</Button></form></>
            : <><h1>يمكنك تقديم طلب اعتماد للتدريس</h1><p>سيظل حسابك بصلاحيات الطالب حتى تراجع الإدارة الطلب. تقديم الطلب لا يمنح صلاحيات التدريس.</p><form id="account-form" className="account-form application-form" onSubmit={(event) => handleTeacherApplication(event)}><Field id="teacher-subject" name="subject" label="مجال التخصص" required minLength={2} maxLength={120} /><div className="account-field"><label htmlFor="qualifications">المؤهلات والخبرة</label><textarea id="qualifications" name="qualifications" required minLength={10} maxLength={8000} rows={5} /></div><Button className="account-button" type="submit" busy={applicationBusy}>إرسال طلب الاعتماد</Button></form></>}
      {snapshot.roles.includes('student') && <a className="account-button account-button-secondary" href="/student">العودة إلى مساحة الطالب</a>}{notice && <Notice kind="success">{notice}</Notice>}{formError && <Notice kind="error">{formError}</Notice>}</main></>

    if (destination === 'student') return <AssistiveControlProvider role="student" page="student.workspace" actions={STUDENT_ASSISTIVE_ACTIONS}><AppShell snapshot={snapshot} role="student" onSignOut={handleSignOut} signOutBusy={busy}><div className="student-auth-workspace">
      <m.main {...dsPageEntranceProps} className="student-courses-main"><LazyFeatureBoundary errorFallback={<p role="alert">تعذّر تحميل مساحة الطالب. أعد تحميل الصفحة أو سجّل الخروج.</p>}><Suspense fallback={<p role="status" aria-live="polite">جارٍ تحميل مساحة الطالب…</p>}><StudentCoursesScreen /></Suspense></LazyFeatureBoundary></m.main>
      <section className="student-account-actions" aria-labelledby="teacher-application-title">
        <h2 id="teacher-application-title">طلبات اعتماد التدريس</h2>
        <p>{latestApplication?.status === 'pending' ? 'طلبك قيد المراجعة.' : latestApplication?.status === 'rejected' ? 'يمكنك مراجعة الطلب وإعادة تقديمه.' : 'قدّم طلب اعتماد منفصلًا عن مساحة الطالب.'}</p>
        <a className="account-button account-button-secondary" href="/teacher/pending">{latestApplication ? 'متابعة طلب الاعتماد' : 'طلب اعتماد للتدريس'}</a>
      </section>
    </div></AppShell></AssistiveControlProvider>



    return <AuthCard><section className="account-card"><h1>لا يتوفر دور نشط لهذا الحساب</h1><Notice kind="error">لن نوجّه الحساب إلى مساحة طالب أو معلم دون دور صادر من قاعدة البيانات.</Notice><Button className="account-button" type="button" onClick={handleSignOut} busy={busy}>تسجيل الخروج</Button></section></AuthCard>
  }

  const backFromPolicy = () => openPanel('register')
  const card = currentPanel === 'terms' || currentPanel === 'privacy' ? <Policy type={currentPanel} onBack={backFromPolicy} />
    : currentPanel === 'register' ? <section className="account-card" aria-labelledby="register-title">
      <p className="account-eyebrow">حساب جديد</p><h1 id="register-title">ابدأ رحلتك التعليمية</h1><p className="account-description">أنشئ حساب طالب. لا يمكن اختيار دور المعلم أو الإدارة من التسجيل العام.</p>
      <form className="account-form" onSubmit={handleRegister}>
        <Field id="register-name" name="displayName" label="الاسم" autoComplete="name" maxLength={120} required autoFocus />
        <Field id="register-email" name="email" label="البريد الإلكتروني" type="email" autoComplete="email" required dir="ltr" />
        <Field id="register-password" name="password" label="كلمة المرور" type="password" autoComplete="new-password" minLength={8} required aria-describedby="password-help" />
        <p id="password-help" className="account-hint">استخدم 8 أحرف أو أكثر.</p>
        <Field id="register-confirm-password" name="confirmPassword" label="تأكيد كلمة المرور" type="password" autoComplete="new-password" minLength={8} required error={registerConfirmError} />
        <label className="account-consent"><input type="checkbox" name="consent" required /><span>أوافق على <button type="button" className="account-inline-link" onClick={() => openPanel('terms')}>شروط الاستخدام</button> و<button type="button" className="account-inline-link" onClick={() => openPanel('privacy')}>سياسة الخصوصية</button>.</span></label>
        {formError && <Notice kind="error">{formError}</Notice>}
        <Button className="account-button" type="submit" busy={busy}>إنشاء حساب طالب</Button>
      </form>
      <p className="account-switch">لديك حساب؟ <button type="button" className="account-inline-link" onClick={() => openPanel('login')}>تسجيل الدخول</button></p>
    </section>
    : currentPanel === 'email-pending' ? <section className="account-card" aria-labelledby="email-pending-title">
      <p className="account-eyebrow">خطوة واحدة متبقية</p><h1 id="email-pending-title">أكد بريدك الإلكتروني</h1>
      <p>أرسلنا رابط التأكيد إلى <bdi dir="ltr">{email}</bdi>. افتحه لإكمال التسجيل. لن تُمنح صلاحيات الحساب قبل تأكيد البريد.</p>
      <Notice kind="success">{notice || 'تحقق من صندوق الوارد ومجلد الرسائل غير المرغوب فيها.'}</Notice>
      {formError && <Notice kind="error">{formError}</Notice>}
      <Button className="account-button account-button-secondary" type="button" onClick={handleResend} busy={busy} disabled={cooldown > 0}>{cooldown > 0 ? `إعادة الإرسال بعد ${cooldown} ثانية` : 'إعادة إرسال رسالة التأكيد'}</Button>
      <p className="account-switch"><button type="button" className="account-inline-link" onClick={() => openPanel('login')}>العودة إلى تسجيل الدخول</button></p>
    </section>
    : currentPanel === 'forgot-password' ? <section className="account-card" aria-labelledby="forgot-title">
      <p className="account-eyebrow">استعادة الحساب</p><h1 id="forgot-title">نسيت كلمة المرور؟</h1><p>أدخل بريدك، وسنرسل رابطًا آمنًا إذا كان مرتبطًا بحساب.</p>
      <form className="account-form" onSubmit={handleForgotPassword}><Field id="forgot-email" name="email" label="البريد الإلكتروني" type="email" autoComplete="email" required dir="ltr" autoFocus />{formError && <Notice kind="error">{formError}</Notice>}{notice && <Notice kind="success">{notice}</Notice>}<Button className="account-button" type="submit" busy={busy}>إرسال رابط الاستعادة</Button></form>
      <p className="account-switch"><button type="button" className="account-inline-link" onClick={() => openPanel('login')}>العودة إلى تسجيل الدخول</button></p>
    </section>
    : currentPanel === 'reset-password' ? <section className="account-card" aria-labelledby="reset-title">
      <p className="account-eyebrow">استعادة الحساب</p><h1 id="reset-title">تعيين كلمة مرور جديدة</h1>
      {passwordUpdated ? <><Notice kind="success">{notice || 'تم تحديث كلمة المرور.'}</Notice><Button className="account-button" type="button" onClick={() => { navigateAccountRoute('/', true)
      setRecoveryPath(false); openPanel('login') }}>العودة إلى تسجيل الدخول</Button></> : <>
        <p>افتح هذه الصفحة من رابط الاستعادة الذي وصلك بالبريد. إذا انتهت صلاحية الرابط، اطلب رابطًا جديدًا.</p>
        <form className="account-form" onSubmit={handlePasswordUpdate}><Field id="reset-password" name="password" label="كلمة المرور الجديدة" type="password" autoComplete="new-password" minLength={8} required autoFocus /><Field id="reset-confirm" name="confirmPassword" label="تأكيد كلمة المرور الجديدة" type="password" autoComplete="new-password" minLength={8} required error={resetConfirmError} />{formError && <Notice kind="error">{formError}</Notice>}<Button className="account-button" type="submit" busy={busy}>حفظ كلمة المرور</Button></form>
      </>}
      <p className="account-switch"><button type="button" className="account-inline-link" onClick={() => { navigateAccountRoute('/', true)
      setRecoveryPath(false); openPanel('login') }}>العودة إلى تسجيل الدخول</button></p>
    </section>
    : <section className="account-card" aria-labelledby="login-title">
      <p className="account-eyebrow">مرحبًا بعودتك</p><h1 id="login-title">تسجيل الدخول</h1><p className="account-description">واجهة موحدة للطلاب والمعلمين والإدارة. يحدد الخادم الدور بعد التحقق.</p>
      <form className="account-form" onSubmit={handleLogin}><Field id="login-email" name="email" label="البريد الإلكتروني" type="email" autoComplete="email" required dir="ltr" autoFocus /><Field id="login-password" name="password" label="كلمة المرور" type="password" autoComplete="current-password" required />
        {formError && <Notice kind="error">{formError}</Notice>}{notice && <Notice kind="success">{notice}</Notice>}
        <Button className="account-button" type="submit" busy={busy}>تسجيل الدخول</Button>
      </form>
      <div className="account-links"><button type="button" className="account-inline-link" onClick={() => openPanel('forgot-password')}>نسيت كلمة المرور؟</button><button type="button" className="account-inline-link" onClick={() => openPanel('register')}>إنشاء حساب طالب</button></div>
    </section>

  return <AuthCard aside={import.meta.env.DEV ? <a className="account-demo-link" href="/demo.html">استعراض الواجهة التجريبية دون تسجيل الدخول</a> : undefined}>
    {card}
  </AuthCard>
}
