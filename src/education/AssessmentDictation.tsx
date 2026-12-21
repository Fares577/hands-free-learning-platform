import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AssessmentDictationSession, type DictationRecognitionConstructor, type DictationStatus } from '../voice/assessmentDictationSession'
import { appendDictationTranscript } from '../voice/dictation'

type RecognitionWindow = Window & { SpeechRecognition?: DictationRecognitionConstructor; webkitSpeechRecognition?: DictationRecognitionConstructor }

function getRecognitionConstructor(): DictationRecognitionConstructor | undefined {
  if (typeof window === 'undefined') return undefined
  const recognitionWindow = window as RecognitionWindow
  return recognitionWindow.SpeechRecognition ?? recognitionWindow.webkitSpeechRecognition
}

function errorMessage(reason: string | undefined): string {
  if (reason === 'constructor') return 'تعذر تهيئة الإملاء الصوتي في هذا المتصفح.'
  if (reason === 'start') return 'تعذر بدء التقاط الصوت. تحقق من إذن الميكروفون ثم حاول مجددًا.'
  if (reason === 'not-allowed' || reason === 'service-not-allowed') return 'رُفض إذن الميكروفون أو خدمة التعرف على الكلام.'
  if (reason === 'audio-capture') return 'تعذر الوصول إلى الميكروفون أو التقاط الصوت.'
  if (reason === 'no-speech') return 'لم يلتقط المتصفح كلامًا. يمكنك المحاولة مجددًا.'
  if (reason === 'network') return 'تعذر الاتصال بخدمة التعرف على الكلام.'
  if (reason === 'unexpected-end') return 'انتهت جلسة الإملاء على نحو غير متوقع. ابدأ جلسة جديدة عند الاستعداد.'
  return 'تعذر بدء الإملاء أو انقطع. راجع إذن الميكروفون وحاول مجددًا.'
}

export default function AssessmentDictation({ value, onTranscript, onInputActiveChange, active, voiceActive, questionKey }: {
  value: string
  onTranscript: (nextValue: string) => void
  onInputActiveChange: (active: boolean) => void
  active: boolean
  voiceActive: boolean
  questionKey: string
}) {
  const [statusState, setStatusState] = useState<{ status: DictationStatus; reason?: string }>({ status: 'idle' })
  const { status, reason } = statusState
  const valueRef = useRef(value)
  const voiceActiveRef = useRef(voiceActive)
  const [session] = useState(() => new AssessmentDictationSession({
    getRecognitionConstructor,
    onTranscript: () => {},
    onActiveChange: () => {},
    onStatusChange: () => {},
    onRequestVoiceStop: () => {},
    isVoiceActive: () => false,
  }))

  useLayoutEffect(() => {
    valueRef.current = value
    voiceActiveRef.current = voiceActive
    session.updateCallbacks({
      onTranscript: (transcript) => {
        const nextValue = appendDictationTranscript(valueRef.current, transcript)
        if (nextValue !== valueRef.current) {
          valueRef.current = nextValue
          onTranscript(nextValue)
        }
      },
      onActiveChange: onInputActiveChange,
      onStatusChange: (nextStatus, nextReason) => setStatusState({ status: nextStatus, reason: nextReason }),
      onRequestVoiceStop: () => {
        voiceActiveRef.current = false
        window.dispatchEvent(new Event('assistive-dictation-start'))
      },
      isVoiceActive: () => voiceActiveRef.current,
    })
  }, [onInputActiveChange, onTranscript, session, value, voiceActive])

  useEffect(() => { session.setEnabled(active) }, [active, session])
  useEffect(() => { session.setVoiceActive(voiceActive) }, [session, voiceActive])
  useEffect(() => { session.setQuestionKey(questionKey) }, [questionKey, session])
  useEffect(() => {
    const handleVisibilityChange = () => session.setVisible(document.visibilityState !== 'hidden')
    document.addEventListener('visibilitychange', handleVisibilityChange)
    handleVisibilityChange()
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [session])
  useEffect(() => {
    const handleEmergencyStop = () => session.setEnabled(false)
    window.addEventListener('assistive-dictation-stop', handleEmergencyStop)
    return () => window.removeEventListener('assistive-dictation-stop', handleEmergencyStop)
  }, [session])
  useEffect(() => () => session.dispose(), [session])

  if (!session.supported || status === 'unsupported') {
    return <p className="assessment-dictation-note" role="status">الإملاء الصوتي غير متاح في هذا المتصفح. يمكنك الكتابة أو استخدام وسيلة إدخال أخرى.</p>
  }

  return <div className="assessment-dictation">
    <button className="destination-action secondary" type="button" onClick={() => session.listening ? session.stop('stop') : session.start()} aria-pressed={status === 'listening'}>
      {status === 'listening' ? 'إيقاف الإملاء' : 'إملاء الإجابة صوتيًا'}
    </button>
    <p className="assessment-dictation-note" role="status" aria-live="polite">
      {voiceActive ? 'أوقف التحكم الصوتي قبل بدء الإملاء.' : status === 'listening' ? 'يستمع المتصفح الآن. أوقف الإملاء عند الانتهاء.' : status === 'error' ? errorMessage(reason) : 'الإملاء اختياري ويبدأ بعد الضغط على الزر. قد يعالج المتصفح الصوت عبر خدمة خارجية. تُضاف الكلمات إلى المسودة فقط؛ احفظ الإجابة يدويًا.'}
    </p>
  </div>
}
