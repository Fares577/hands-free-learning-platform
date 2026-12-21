export type DictationRecognitionResult = { 0: { transcript: string }; isFinal: boolean }
export type DictationRecognitionEvent = { resultIndex: number; results: ArrayLike<DictationRecognitionResult> }
export type DictationRecognitionError = { error: string }

export type DictationRecognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: DictationRecognitionEvent) => void) | null
  onerror: ((event: DictationRecognitionError) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

export type DictationRecognitionConstructor = new () => DictationRecognition
export type DictationStatus = 'idle' | 'listening' | 'unsupported' | 'error'
type StopMode = 'stop' | 'abort'

const DICTATION_STOP_PHRASES = new Set(['اوقف الاملاء', 'وقف الاملاء', 'توقف عن الاملاء', 'اوقف الاملاء الصوتي', 'وقف الاملاء الصوتي'])

export type AssessmentDictationSessionOptions = {
  getRecognitionConstructor: () => DictationRecognitionConstructor | undefined
  onTranscript: (transcript: string) => void
  onActiveChange: (active: boolean) => void
  onStatusChange: (status: DictationStatus, reason?: string) => void
  onRequestVoiceStop: () => void
  isVoiceActive: () => boolean
}

/** Owns one opt-in SpeechRecognition session and invalidates every old callback on stop. */
export class AssessmentDictationSession {
  private options: AssessmentDictationSessionOptions
  private recognition: DictationRecognition | null = null
  private generation = 0
  private requested = false
  private active = false
  private questionKey: string | null = null

  constructor(options: AssessmentDictationSessionOptions) {
    this.options = options
  }

  updateCallbacks(callbacks: Pick<AssessmentDictationSessionOptions, 'onTranscript' | 'onActiveChange' | 'onStatusChange' | 'onRequestVoiceStop' | 'isVoiceActive'>): void {
    this.options = { ...this.options, ...callbacks }
  }

  get supported(): boolean {
    try { return Boolean(this.options.getRecognitionConstructor()) } catch { return false }
  }

  get listening(): boolean { return this.active }

  start(): void {
    if (this.requested || this.active) return

    let Constructor: DictationRecognitionConstructor | undefined
    try { Constructor = this.options.getRecognitionConstructor() } catch { /* Treat inaccessible browser APIs as unsupported. */ }
    if (!Constructor) {
      this.options.onStatusChange('unsupported')
      return
    }

    this.options.onRequestVoiceStop()
    if (this.options.isVoiceActive()) return
    const generation = ++this.generation
    this.requested = true

    let recognition: DictationRecognition
    try {
      recognition = new Constructor()
    } catch {
      this.requested = false
      this.options.onStatusChange('error', 'constructor')
      return
    }

    recognition.lang = 'ar-EG'
    recognition.continuous = true
    recognition.interimResults = false
    recognition.onresult = (event) => {
      if (!this.isCurrent(generation, recognition)) return
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index]
        if (!result?.isFinal || !result[0]?.transcript) continue
        const transcript = result[0].transcript.normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/[\p{P}\p{S}]+/gu, ' ').replace(/[\s\u00a0]+/g, ' ').trim()
        if (DICTATION_STOP_PHRASES.has(transcript)) {
          this.stop('stop')
          return
        }
        this.options.onTranscript(result[0].transcript)
      }
    }
    recognition.onerror = (event) => {
      if (!this.isCurrent(generation, recognition)) return
      this.finish(generation, recognition, 'error', event.error || 'recognition')
    }
    recognition.onend = () => {
      if (!this.isCurrent(generation, recognition)) return
      // No stop was requested: ending here is a failed dictation session, not success.
      this.finish(generation, recognition, 'error', 'unexpected-end')
    }
    this.recognition = recognition

    try {
      recognition.start()
    } catch {
      this.finish(generation, recognition, 'error', 'start')
      try { recognition.abort() } catch { /* A failed start may already have released the device. */ }
      return
    }

    if (this.isCurrent(generation, recognition)) {
      this.active = true
      this.options.onActiveChange(true)
      this.options.onStatusChange('listening')
    }
  }

  setEnabled(enabled: boolean): void {
    if (!enabled) this.stop('abort')
  }

  setVoiceActive(active: boolean): void {
    if (active) this.stop('abort')
  }

  setVisible(visible: boolean): void {
    if (!visible) this.stop('abort')
  }

  setQuestionKey(questionKey: string): void {
    if (this.questionKey !== null && this.questionKey !== questionKey) this.stop('abort')
    this.questionKey = questionKey
  }

  stop(mode: StopMode = 'stop'): void {
    const recognition = this.recognition
    const wasActive = this.active
    if (!recognition && !this.requested && !wasActive) return
    this.generation += 1
    this.requested = false
    this.active = false
    this.recognition = null
    if (recognition) {
      recognition.onresult = null
      recognition.onerror = null
      recognition.onend = null
      try {
        if (mode === 'abort') recognition.abort()
        else recognition.stop()
      } catch { /* The browser may already have ended the session. */ }
    }
    if (wasActive) this.options.onActiveChange(false)
    this.options.onStatusChange('idle')
  }

  dispose(): void {
    this.stop('abort')
  }

  private isCurrent(generation: number, recognition: DictationRecognition): boolean {
    return this.requested && this.generation === generation && this.recognition === recognition
  }

  private finish(generation: number, recognition: DictationRecognition, status: DictationStatus, reason: string): void {
    if (!this.isCurrent(generation, recognition)) return
    const wasActive = this.active
    this.requested = false
    this.recognition = null
    this.active = false
    this.generation += 1
    recognition.onresult = null
    recognition.onerror = null
    recognition.onend = null
    if (wasActive) this.options.onActiveChange(false)
    this.options.onStatusChange(status, reason)
  }
}
