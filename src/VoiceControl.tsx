import { useCallback, useEffect, useRef, useState } from 'react'
import { COMMAND_PHRASES, INTENT_LABELS, interpretCommand, type NavigationIntent } from './voice/interpretCommand'
import { CommandExecutionGuard, runCommand } from './voice/commandExecution'
import { COMMAND_REGISTRY, type CommandIntent } from './voice/commandRegistry'
import type { AssistiveActionResult } from './assistive/assistiveControl'
import './VoiceControl.css'

type SpeechRecognitionAlternativeLike = { transcript: string }
type SpeechRecognitionResultLike = { 0: SpeechRecognitionAlternativeLike; isFinal: boolean }
type SpeechRecognitionEventLike = { resultIndex: number; results: ArrayLike<SpeechRecognitionResultLike> }
type SpeechRecognitionErrorLike = { error: string }
type SpeechRecognitionLike = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onstart: (() => void) | null
  onend: (() => void) | null
  onerror: ((event: SpeechRecognitionErrorLike) => void) | null
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike
type RecognitionWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor
  webkitSpeechRecognition?: SpeechRecognitionConstructor
}
type VoiceStatus = 'unsupported' | 'enabled-ready' | 'listening' | 'reconnecting' | 'disabled' | 'permission-needed' | 'fatal-error'
type HistoryEntry = { id: number; transcript: string; intent: string; action: string }
const PAGE_NAVIGATION_INTENTS = new Set<CommandIntent>([
  'open-exams', 'open-invitations', 'open-course-by-name', 'open-lesson-by-name', 'open-first-course', 'open-second-course',
  'open-third-course', 'back-to-courses', 'open-first-lesson', 'next-lesson', 'previous-lesson', 'back',
])

const MAX_RETRY_DELAY = 8000
const INITIAL_RETRY_DELAY = 500

function statusText(status: VoiceStatus) {
  const labels: Record<VoiceStatus, string> = {
    unsupported: 'المتصفح لا يدعم التعرف على الصوت.',
    'enabled-ready': 'التحكم الصوتي مفعّل وجاهز.',
    listening: 'جاري الاستماع.',
    reconnecting: 'إعادة الاتصال بخدمة التعرف على الصوت.',
    disabled: 'تم إيقاف التحكم الصوتي.',
    'permission-needed': 'الميكروفون يحتاج إلى إذن.',
    'fatal-error': 'تعذّر تشغيل التحكم الصوتي.',
  }
  return labels[status]
}

function errorMessage(error: string) {
  if (error === 'not-allowed' || error === 'service-not-allowed') return 'لم يُسمح باستخدام الميكروفون. اسمح للمتصفح بالوصول إليه، ثم فعّل التحكم الصوتي مرة أخرى.'
  if (error === 'audio-capture') return 'لم يتم العثور على ميكروفون متاح. تحقق من توصيله وإعداداته ثم حاول مجددًا.'
  if (error === 'language-not-supported') return 'لا يدعم المتصفح التعرف على اللغة العربية المصرية في هذه الجلسة.'
  if (error === 'not-supported') return 'هذا المتصفح لا يدعم جلسة التعرف على الكلام المطلوبة.'
  if (error === 'network') return 'انقطع الاتصال بخدمة التعرف على الكلام. سيحاول التحكم الصوتي الاتصال مجددًا.'
  if (error === 'no-speech') return 'لم يتم رصد كلام في هذه المحاولة. سيظل التحكم الصوتي مفعّلًا ويحاول الاستماع مجددًا.'
  if (error === 'aborted') return 'انتهت جلسة التعرف، وسيحاول التحكم الصوتي استئنافها.'
  return `حدث خطأ في التعرف على الصوت (${error}).`
}

type VoiceControlProps = {
  onBack: () => void
  onNavigate: (intent: NavigationIntent) => void
  onHelp: (showCommands?: boolean) => void
  onBackNavigation: () => string
  onCancel: () => string
  onEducationCommand: (intent: CommandIntent) => string
  emergencyStopVersion: number
  onStatusChange?: (status: VoiceStatus, command: string, action: string) => void
  onAssistiveIntent?: (intent: CommandIntent, matchedPhrase: string, argument?: string) => string | AssistiveActionResult
  onNavigationSuccess?: () => void
  onInputActiveChange?: (active: boolean) => void
  onEmergencyStop?: () => void
  workspaceMode?: boolean
  visible?: boolean
  availableIntents?: readonly CommandIntent[]
  inputBlocked?: boolean
}

export default function VoiceControl({ onBack, onNavigate, onHelp, onBackNavigation, onCancel, onEducationCommand, emergencyStopVersion, onStatusChange, onAssistiveIntent, onNavigationSuccess, onInputActiveChange, onEmergencyStop, workspaceMode = false, visible = true, availableIntents, inputBlocked = false }: VoiceControlProps) {
  const Recognition = typeof window === 'undefined' ? undefined : (window as RecognitionWindow).SpeechRecognition ?? (window as RecognitionWindow).webkitSpeechRecognition
  const [status, setStatus] = useState<VoiceStatus>(Recognition ? 'disabled' : 'unsupported')
  const [enabled, setEnabled] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [lastIntent, setLastIntent] = useState('لم يتم تحديد نية بعد')
  const [action, setAction] = useState('سيظهر هنا الإجراء الناتج عن الأمر.')
  const [interpretationFeedback, setInterpretationFeedback] = useState('جرّب أمرًا واضحًا واحدًا من الأمثلة أدناه.')
  const [error, setError] = useState('')
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const enabledRef = useRef(false)
  const unmountedRef = useRef(false)
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const stableSessionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const retryAttemptRef = useRef(0)
  const pageHiddenRef = useRef(false)
  const scheduleRestartRef = useRef<() => void>(() => {})
  const disableVoiceControlRef = useRef<() => void>(() => {})
  const onNavigateRef = useRef(onNavigate)
  const onHelpRef = useRef(onHelp)
  const onBackNavigationRef = useRef(onBackNavigation)
  const onCancelRef = useRef(onCancel)
  const onEducationCommandRef = useRef(onEducationCommand)
  const onAssistiveIntentRef = useRef(onAssistiveIntent)
  const onNavigationSuccessRef = useRef(onNavigationSuccess)
  const onInputActiveChangeRef = useRef(onInputActiveChange)
  const commandGuardRef = useRef(new CommandExecutionGuard())
  const emergencyVersionRef = useRef(emergencyStopVersion)
  const actionRef = useRef(action)
  const intentRef = useRef(lastIntent)
  const visibleCommands = workspaceMode && availableIntents
    ? COMMAND_REGISTRY.filter(({ intent }) => [...availableIntents, 'stop-listening'].includes(intent)).flatMap(({ phrases }) => phrases)
    : Object.values(COMMAND_PHRASES).flat()

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current)
    retryTimerRef.current = null
  }, [])

  const startRecognition = useCallback(() => {
    if (!Recognition || !enabledRef.current || pageHiddenRef.current || unmountedRef.current || recognitionRef.current) return

    const recognition = new Recognition()
    recognition.lang = 'ar-EG'
    recognition.continuous = true
    recognition.interimResults = false
    recognition.onstart = () => {
      if (recognitionRef.current !== recognition || !enabledRef.current) return
      if (stableSessionTimerRef.current) clearTimeout(stableSessionTimerRef.current)
      stableSessionTimerRef.current = setTimeout(() => {
        retryAttemptRef.current = 0
        stableSessionTimerRef.current = null
      }, 15000)
      setStatus('listening')
      setError('')
    }
    recognition.onresult = (event) => {
      if (recognitionRef.current !== recognition || !enabledRef.current) return
      const result = event.results[event.resultIndex]
      if (!result?.isFinal) return
      const recognized = result[0].transcript.replace(/[\s\u00A0]+/g, ' ').trim()
      if (!recognized) return
      setTranscript(recognized)
      const interpretation = interpretCommand(recognized)
      if (interpretation.status === 'recognized' && !commandGuardRef.current.shouldExecute(interpretation.intent, interpretation.matchedPhrase, Date.now())) return
      let intentLabel: string
      let actionLabel: string
      let message: string

      if (interpretation.status === 'recognized') {
        intentLabel = interpretation.intentLabel
        const handlers = {
          navigate: (intent: CommandIntent) => { onNavigateRef.current(intent as NavigationIntent); return `تم التنقّل إلى ${interpretation.intentLabel}.` },
          'stop-listening': () => { disableVoiceControlRef.current(); return 'تم إيقاف التحكم الصوتي.' },
          help: () => { onHelpRef.current(false); return 'تم فتح دليل التحكم بدون استخدام اليدين.' },
          'available-commands': () => { onHelpRef.current(true); return 'تم فتح قائمة الأوامر المتاحة.' },
          back: () => onBackNavigationRef.current(),
          cancel: () => onCancelRef.current(),
          education: (intent: CommandIntent) => onEducationCommandRef.current(intent),
        }
        const execution = interpretation.intent === 'stop-listening'
          ? runCommand(interpretation.intent, handlers)
          : onAssistiveIntentRef.current?.(interpretation.intent, interpretation.matchedPhrase, interpretation.argument) ?? runCommand(interpretation.intent, handlers)
        actionLabel = typeof execution === 'string' ? execution : execution.message
        if (typeof execution !== 'string' && execution.status === 'executed'
          && (PAGE_NAVIGATION_INTENTS.has(interpretation.intent)
            || (interpretation.intent !== 'scroll-top' && interpretation.intent !== 'scroll-bottom'
              && COMMAND_REGISTRY.some((command) => command.intent === interpretation.intent && command.action === 'navigate')))) {
          onNavigationSuccessRef.current?.()
        }
        message = actionLabel
      } else if (interpretation.status === 'ambiguous') {
        intentLabel = `غير واضح: ${interpretation.candidates.map((candidate) => INTENT_LABELS[candidate]).join(' أو ')}`
        actionLabel = 'لم يتم تنفيذ أي إجراء.'
        message = interpretation.message
      } else {
        intentLabel = 'غير معروف'
        actionLabel = 'لم يتم تنفيذ أي إجراء.'
        message = interpretation.message
      }

      setLastIntent(intentLabel)
      setAction(actionLabel)
      setInterpretationFeedback(message)
      setHistory((items) => [{ id: Date.now(), transcript: recognized, intent: intentLabel, action: actionLabel }, ...items].slice(0, 8))
      actionRef.current = actionLabel
      intentRef.current = intentLabel
    }
    recognition.onerror = (event) => {
      if (recognitionRef.current !== recognition || !enabledRef.current) return
      setError(errorMessage(event.error))
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        if (stableSessionTimerRef.current) clearTimeout(stableSessionTimerRef.current)
        stableSessionTimerRef.current = null
        enabledRef.current = false
        setEnabled(false)
        onInputActiveChangeRef.current?.(false)
        setStatus('permission-needed')
        recognitionRef.current = null
        try { recognition.abort() } catch { /* The browser may already have ended the session. */ }
        return
      }
      if (event.error === 'audio-capture' || event.error === 'language-not-supported') {
        if (stableSessionTimerRef.current) clearTimeout(stableSessionTimerRef.current)
        stableSessionTimerRef.current = null
        enabledRef.current = false
        setEnabled(false)
        onInputActiveChangeRef.current?.(false)
        setStatus('fatal-error')
        recognitionRef.current = null
        try { recognition.abort() } catch { /* The browser may already have ended the session. */ }
        return
      }
    }
    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return
      recognitionRef.current = null
      if (stableSessionTimerRef.current) clearTimeout(stableSessionTimerRef.current)
      stableSessionTimerRef.current = null
      if (!enabledRef.current || unmountedRef.current) {
        if (!unmountedRef.current) setStatus('disabled')
        return
      }
      if (pageHiddenRef.current) {
        setStatus('reconnecting')
        return
      }
      scheduleRestartRef.current()
    }

    recognitionRef.current = recognition
    try {
      recognition.start()
    } catch (cause) {
      recognitionRef.current = null
      const startError = typeof cause === 'object' && cause !== null && 'name' in cause && typeof cause.name === 'string' ? cause.name : ''
      if (startError === 'NotAllowedError' || startError === 'SecurityError') {
        enabledRef.current = false
        setEnabled(false)
        onInputActiveChangeRef.current?.(false)
        setStatus('permission-needed')
        setError('لم يُسمح باستخدام الميكروفون. اسمح للمتصفح بالوصول إليه، ثم فعّل التحكم الصوتي مرة أخرى.')
        return
      }
      if (startError === 'NotSupportedError') {
        enabledRef.current = false
        setEnabled(false)
        onInputActiveChangeRef.current?.(false)
        setStatus('fatal-error')
        setError(errorMessage('not-supported'))
        return
      }
      setStatus('reconnecting')
      setError('تعذّر بدء خدمة التعرف مؤقتًا. سيُعاد المحاولة تلقائيًا.')
      scheduleRestartRef.current()
    }
  }, [Recognition])

  const scheduleRestart = useCallback(() => {
    if (!enabledRef.current || pageHiddenRef.current || unmountedRef.current || recognitionRef.current || retryTimerRef.current) return
    const delay = Math.min(INITIAL_RETRY_DELAY * (2 ** retryAttemptRef.current), MAX_RETRY_DELAY)
    retryAttemptRef.current += 1
    setStatus('reconnecting')
    retryTimerRef.current = setTimeout(() => {
      retryTimerRef.current = null
      startRecognition()
    }, delay)
  }, [startRecognition])

  const disableVoiceControl = useCallback(() => {
    enabledRef.current = false
    setEnabled(false)
    onInputActiveChangeRef.current?.(false)
    retryAttemptRef.current = 0
    if (stableSessionTimerRef.current) clearTimeout(stableSessionTimerRef.current)
    stableSessionTimerRef.current = null
    clearRetryTimer()
    setStatus(Recognition ? 'disabled' : 'unsupported')
    const recognition = recognitionRef.current
    recognitionRef.current = null
    if (recognition) {
      try { recognition.stop() } catch { /* The browser may already have ended the session. */ }
    }
  }, [Recognition, clearRetryTimer])

  useEffect(() => {
    scheduleRestartRef.current = scheduleRestart
    disableVoiceControlRef.current = disableVoiceControl
    onNavigateRef.current = onNavigate
    onHelpRef.current = onHelp
    onBackNavigationRef.current = onBackNavigation
    onCancelRef.current = onCancel
    onEducationCommandRef.current = onEducationCommand
    onAssistiveIntentRef.current = onAssistiveIntent
    onNavigationSuccessRef.current = onNavigationSuccess
    onInputActiveChangeRef.current = onInputActiveChange
  }, [disableVoiceControl, onAssistiveIntent, onBackNavigation, onCancel, onEducationCommand, onHelp, onInputActiveChange, onNavigate, onNavigationSuccess, scheduleRestart])

  useEffect(() => { onStatusChange?.(status, lastIntent, action) }, [action, lastIntent, onStatusChange, status])
  useEffect(() => {
    if (emergencyVersionRef.current === emergencyStopVersion) return
    emergencyVersionRef.current = emergencyStopVersion
    disableVoiceControl()
  }, [disableVoiceControl, emergencyStopVersion])

  useEffect(() => {
    const stopForDictation = () => disableVoiceControl()
    window.addEventListener('assistive-dictation-start', stopForDictation)
    return () => window.removeEventListener('assistive-dictation-start', stopForDictation)
  }, [disableVoiceControl])

  const enableVoiceControl = () => {
    if (!Recognition || enabledRef.current || inputBlocked) return
    enabledRef.current = true
    setEnabled(true)
    onInputActiveChangeRef.current?.(true)
    retryAttemptRef.current = 0
    setError('')
    setStatus(pageHiddenRef.current ? 'reconnecting' : 'enabled-ready')
    clearRetryTimer()
    startRecognition()
  }

  useEffect(() => {
    unmountedRef.current = false
    pageHiddenRef.current = document.visibilityState === 'hidden'
    const handleVisibilityChange = () => {
      pageHiddenRef.current = document.visibilityState === 'hidden'
      if (pageHiddenRef.current) {
        clearRetryTimer()
        if (stableSessionTimerRef.current) clearTimeout(stableSessionTimerRef.current)
        stableSessionTimerRef.current = null
        const recognition = recognitionRef.current
        recognitionRef.current = null
        if (recognition) {
          try { recognition.abort() } catch { /* The browser may already have ended the session. */ }
        }
        if (enabledRef.current) setStatus('reconnecting')
      } else if (enabledRef.current) {
        scheduleRestart()
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      unmountedRef.current = true
      enabledRef.current = false
      onInputActiveChangeRef.current?.(false)
      clearRetryTimer()
      if (stableSessionTimerRef.current) clearTimeout(stableSessionTimerRef.current)
      stableSessionTimerRef.current = null
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      const recognition = recognitionRef.current
      recognitionRef.current = null
      if (recognition) {
        recognition.onstart = null
        recognition.onresult = null
        recognition.onerror = null
        recognition.onend = null
        try { recognition.abort() } catch { /* The browser may already have ended the session. */ }
      }
    }
  }, [clearRetryTimer, scheduleRestart])

  return (
    <section className="voice-page" aria-labelledby="voice-title" hidden={!visible}>
      <div className="voice-page-heading">
        <div>
          <p className="section-kicker">{workspaceMode ? 'وسيلة تحكم اختيارية' : 'تجربة أولية · العربية المصرية'}</p>
          <h1 id="voice-title">{workspaceMode ? 'التحكم الصوتي' : 'اختبار التحكم الصوتي'}</h1>
          <p className="voice-intro">{workspaceMode ? 'شغّل الميكروفون يدويًا عند الحاجة. تظل لوحة المفاتيح والمؤشر متاحين.' : 'فعّل التحكم مرة واحدة، وسيحاول البقاء جاهزًا للأوامر طوال هذه الجلسة.'}</p>
        </div>
        <div className="voice-heading-actions">
          {onEmergencyStop && <button type="button" className="voice-emergency-stop" onClick={onEmergencyStop}>إيقاف طارئ للصوت والكاميرا</button>}
          <button type="button" className="voice-back" onClick={() => { disableVoiceControl(); onBack() }}>{workspaceMode ? 'إخفاء التحكم الصوتي' : 'إغلاق اختبار التحكم الصوتي'}</button>
        </div>
      </div>

      <div className={`voice-status-card ${status === 'listening' ? 'is-listening' : ''} ${status === 'reconnecting' ? 'is-reconnecting' : ''}`}>
        <div className="voice-status-copy">
          <span className={`voice-status-icon ${enabled ? 'voice-enabled' : ''}`} aria-hidden="true">{enabled ? '●' : '◉'}</span>
          <div><span className="voice-small-label">حالة الميكروفون</span><strong aria-live="polite">{statusText(status)}</strong></div>
        </div>
        <button
          type="button"
          className={enabled ? 'voice-stop' : 'voice-start'}
          onClick={enabled ? disableVoiceControl : enableVoiceControl}
          disabled={!Recognition || inputBlocked}
          aria-pressed={enabled}
          aria-describedby="voice-privacy"
        >{enabled ? 'تعطيل التحكم الصوتي' : 'تفعيل التحكم الصوتي'}</button>
      </div>

      {workspaceMode && <p className="voice-language" dir="rtl">لغة التعرف على الكلام: العربية المصرية (ar-EG).</p>}
      <p id="voice-privacy" className="voice-privacy">لن يبدأ الميكروفون إلا بعد ضغطك على زر التفعيل، ويمكنك إيقاف الاستماع في أي وقت. قد تُعالج خدمة المتصفح الصوت عبر خدمة خارجية، وقد لا يعمل التعرف دون اتصال بالإنترنت. وفق التنفيذ الحالي، لا يحفظ التطبيق تسجيلًا صوتيًا في قاعدة بياناته ولا يرفعه بنفسه.</p>
      {error && <p className="voice-error" role="status">{error}</p>}

      <div className="voice-results-grid">
        <section className="voice-panel" aria-labelledby="recognized-title">
          <h2 id="recognized-title">النص الذي تم التعرّف عليه</h2>
          <p className="recognized-text" dir="auto" aria-live="polite">{transcript || 'سيظهر الكلام المتعرّف عليه هنا.'}</p>
          <div className="voice-result-row"><span>النية المستنتجة</span><strong>{lastIntent}</strong></div>
          <div className="voice-result-row"><span>الإجراء المتخذ</span><strong>{action}</strong></div>
          <p className="voice-interpretation-feedback" aria-live="polite">{interpretationFeedback}</p>
        </section>
        <section className="voice-panel" aria-labelledby="manual-title">
          <h2 id="manual-title">جرّب هذه الأوامر</h2>
          <p>استخدم صياغة طبيعية واضحة، مثل:</p>
          <ul className="voice-command-list">{visibleCommands.map((phrase) => <li key={phrase}><span dir="rtl">«{phrase}»</span></li>)}</ul>
          <p className="voice-note">الأوامر هنا للمعاينة الآمنة فقط؛ لا ترسل نماذج ولا تحذف بيانات ولا تنفّذ عمليات حساسة.</p>
        </section>
      </div>

      <section className="voice-panel voice-history" aria-labelledby="history-title">
        <div className="voice-history-heading"><h2 id="history-title">سجل الأوامر لهذه الجلسة</h2><span>{history.length} / ٨</span></div>
        {history.length === 0 ? <p>لم يتم التعرّف على أوامر بعد. سيبقى هذا السجل داخل الصفحة الحالية فقط.</p> : <ol>{history.map((item) => <li key={item.id}><span dir="auto">{item.transcript}</span><span>{item.intent}</span><span>{item.action}</span></li>)}</ol>}
      </section>
    </section>
  )
}
