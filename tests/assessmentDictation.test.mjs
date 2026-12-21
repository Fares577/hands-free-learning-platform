import assert from 'node:assert/strict'
import { readFile, unlink, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { after, test } from 'node:test'
import ts from 'typescript'

const testDirectory = dirname(fileURLToPath(import.meta.url))
const outputPath = resolve(testDirectory, `.assessment-dictation-session-${process.pid}.mjs`)
const adapterOutputPath = resolve(testDirectory, `.assessment-dictation-adapter-${process.pid}.mjs`)
const dictationSource = await readFile(resolve(testDirectory, '../src/voice/dictation.ts'), 'utf8')
const sessionSource = await readFile(resolve(testDirectory, '../src/voice/assessmentDictationSession.ts'), 'utf8')
const adapterSource = await readFile(resolve(testDirectory, '../src/assistive/inputAdapters.ts'), 'utf8')
await writeFile(outputPath, ts.transpile(sessionSource, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }), 'utf8')
const sessionModule = await import(pathToFileURL(outputPath).href)
await writeFile(adapterOutputPath, ts.transpile(adapterSource, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }), 'utf8')
const { createAssistiveInputAdapter } = await import(pathToFileURL(adapterOutputPath).href)
const dictationOutputPath = resolve(testDirectory, `.assessment-dictation-text-${process.pid}.mjs`)
await writeFile(dictationOutputPath, ts.transpile(dictationSource, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }), 'utf8')
const dictation = await import(pathToFileURL(dictationOutputPath).href)
after(async () => Promise.all([unlink(outputPath).catch(() => {}), unlink(adapterOutputPath).catch(() => {}), unlink(dictationOutputPath).catch(() => {})]))

class FakeRecognition {
  static instances = []
  constructor({ startError } = {}) {
    this.startError = startError
    this.startCalls = 0
    this.stopCalls = 0
    this.abortCalls = 0
    this.onresult = null
    this.onerror = null
    this.onend = null
    FakeRecognition.instances.push(this)
  }
  start() {
    this.startCalls += 1
    if (this.startError) throw this.startError
  }
  stop() { this.stopCalls += 1 }
  abort() { this.abortCalls += 1 }
}

function createHarness({ Constructor = FakeRecognition, voiceActive = false, voiceStop } = {}) {
  FakeRecognition.instances = []
  const activeChanges = []
  const statuses = []
  const transcripts = []
  let voiceIsActive = voiceActive
  const session = new sessionModule.AssessmentDictationSession({
    getRecognitionConstructor: () => Constructor,
    onTranscript: (value) => transcripts.push(value),
    onActiveChange: (value) => activeChanges.push(value),
    onStatusChange: (status, reason) => statuses.push([status, reason]),
    onRequestVoiceStop: () => {
      voiceStop?.()
      if (voiceStop) voiceIsActive = false
    },
    isVoiceActive: () => voiceIsActive,
  })
  return {
    session, activeChanges, statuses, transcripts,
    get voiceActive() { return voiceIsActive },
    set voiceActive(value) { voiceIsActive = value },
    latest: () => FakeRecognition.instances.at(-1),
  }
}

test('dictation appends normalized speech to the existing draft', () => {
  assert.equal(dictation.appendDictationTranscript('إجابة سابقة', '  كلمة   جديدة  '), 'إجابة سابقة كلمة جديدة')
  assert.equal(dictation.appendDictationTranscript('إجابة سابقة ', 'كلمة جديدة'), 'إجابة سابقة كلمة جديدة')
})

test('dictation preserves an empty transcript and enforces the answer limit', () => {
  assert.equal(dictation.appendDictationTranscript('نص محفوظ', '   '), 'نص محفوظ')
  assert.equal(dictation.appendDictationTranscript('أب', 'جديد', 4), 'أب ج')
  assert.equal(dictation.appendDictationTranscript('يتجاوز الحد', '', 3), 'يتج')
})

test('constructor throws are reported without activating dictation', () => {
  class ThrowingConstructor { constructor() { throw new Error('constructor failed') } }
  const h = createHarness({ Constructor: ThrowingConstructor })
  h.session.start()
  assert.deepEqual(h.statuses.at(-1), ['error', 'constructor'])
  assert.deepEqual(h.activeChanges, [])
  assert.equal(h.session.listening, false)
})

test('start throws aborts the failed recognition and does not publish a false active transition', () => {
  class StartFailure extends FakeRecognition { constructor() { super({ startError: new Error('start failed') }) } }
  const h = createHarness({ Constructor: StartFailure })
  h.session.start()
  assert.equal(h.latest().startCalls, 1)
  assert.equal(h.latest().abortCalls, 1)
  assert.deepEqual(h.statuses.at(-1), ['error', 'start'])
  assert.deepEqual(h.activeChanges, [])
})

test('permission denied and audio capture failures end the active session with a reason', () => {
  for (const reason of ['not-allowed', 'audio-capture']) {
    const h = createHarness()
    h.session.start()
    h.latest().onerror({ error: reason })
    assert.deepEqual(h.statuses.at(-1), ['error', reason])
    assert.deepEqual(h.activeChanges, [true, false])
    assert.equal(h.session.listening, false)
  }
})

test('unsupported browsers report unsupported without constructing recognition', () => {
  const h = createHarness({ Constructor: null })
  h.session.start()
  assert.deepEqual(h.statuses.at(-1), ['unsupported', undefined])
  assert.equal(h.session.supported, false)
  assert.deepEqual(h.activeChanges, [])
})

test('unexpected onend is an error and does not automatically retry', () => {
  const h = createHarness()
  h.session.start()
  h.latest().onend()
  assert.deepEqual(h.statuses.at(-1), ['error', 'unexpected-end'])
  assert.deepEqual(h.activeChanges, [true, false])
  assert.equal(FakeRecognition.instances.length, 1)
  h.session.setEnabled(false)
  assert.equal(h.statuses.at(-1)[0], 'error')
})

test('intentional stop calls stop and remains idle without restarting on end', () => {
  const h = createHarness()
  h.session.start()
  const recognition = h.latest()
  h.session.stop('stop')
  recognition.onend?.()
  assert.equal(recognition.stopCalls, 1)
  assert.equal(recognition.abortCalls, 0)
  assert.deepEqual(h.activeChanges, [true, false])
  assert.deepEqual(h.statuses.at(-1), ['idle', undefined])
  assert.equal(FakeRecognition.instances.length, 1)
})

test('spoken stop phrases end dictation without being appended to the answer', () => {
  const h = createHarness()
  h.session.start()
  const recognition = h.latest()
  recognition.onresult({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'إجابة أولى' } }] })
  recognition.onresult({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'أوقف الإملاء.' } }] })
  assert.deepEqual(h.transcripts, ['إجابة أولى'])
  assert.equal(recognition.stopCalls, 1)
  assert.equal(h.session.listening, false)
  assert.deepEqual(h.statuses.at(-1), ['idle', undefined])
})

test('emergency deactivation travels through the dictation input adapter and aborts Recognition', () => {
  const h = createHarness()
  h.session.start()
  const recognition = h.latest()
  const staleEnd = recognition.onend
  let activeSource = true
  const stopEvents = new EventTarget()
  const onEmergencyStop = () => h.session.setEnabled(false)
  stopEvents.addEventListener('assistive-dictation-stop', onEmergencyStop)
  const dictationInput = createAssistiveInputAdapter('dictation', () => ({ status: 'executed' }), (_source, active) => {
    activeSource = active
    if (!active) stopEvents.dispatchEvent(new Event('assistive-dictation-stop'))
  })
  dictationInput.setActive(false)
  staleEnd?.()
  assert.equal(activeSource, false)
  assert.equal(recognition.abortCalls, 1)
  assert.equal(recognition.stopCalls, 0)
  assert.deepEqual(h.activeChanges, [true, false])
  assert.deepEqual(h.statuses.at(-1), ['idle', undefined])
  stopEvents.removeEventListener('assistive-dictation-stop', onEmergencyStop)
})

test('unmount and hidden-page cleanup abort the active Recognition instance', () => {
  const hidden = createHarness()
  hidden.session.start()
  const hiddenRecognition = hidden.latest()
  hidden.session.setVisible(false)
  assert.equal(hiddenRecognition.abortCalls, 1)

  const unmounted = createHarness()
  unmounted.session.start()
  const unmountedRecognition = unmounted.latest()
  unmounted.session.dispose()
  assert.equal(unmountedRecognition.abortCalls, 1)
  assert.deepEqual(hidden.activeChanges, [true, false])
  assert.deepEqual(unmounted.activeChanges, [true, false])
})

test('changing the question aborts the previous question session without carrying its callbacks over', () => {
  const h = createHarness()
  h.session.setQuestionKey('question-1')
  h.session.start()
  const previous = h.latest()
  const staleResult = previous.onresult
  h.session.setQuestionKey('question-2')
  assert.equal(previous.abortCalls, 1)
  h.session.start()
  const current = h.latest()
  staleResult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'إجابة قديمة' } }] })
  current.onresult({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'إجابة جديدة' } }] })
  assert.deepEqual(h.transcripts, ['إجابة جديدة'])
  assert.deepEqual(h.activeChanges, [true, false, true])
})

test('voice and dictation switch exclusively, and callbacks from an old session cannot affect the new one', () => {
  const h = createHarness({ voiceActive: true, voiceStop: () => {} })
  h.session.start()
  assert.equal(h.voiceActive, false)
  assert.equal(FakeRecognition.instances.length, 1)
  const first = h.latest()
  const staleResult = first.onresult
  h.session.setVoiceActive(true)
  assert.equal(first.abortCalls, 1)
  h.voiceActive = false
  h.session.start()
  const second = h.latest()
  assert.notEqual(first, second)
  staleResult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'قديم' } }] })
  second.onresult({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'حديث' } }] })
  assert.deepEqual(h.transcripts, ['حديث'])
  assert.deepEqual(h.activeChanges, [true, false, true])
  assert.equal(h.statuses.at(-1)[0], 'listening')
})

test('a voice start never overlaps recognition when stopping voice fails', () => {
  const h = createHarness({ voiceActive: true })
  h.session.start()
  assert.equal(FakeRecognition.instances.length, 0)
  assert.deepEqual(h.activeChanges, [])
})

test('repeated lifecycle cleanup never emits contradictory active callbacks', () => {
  const h = createHarness()
  h.session.start()
  h.session.setEnabled(false)
  h.session.setVoiceActive(true)
  h.session.setVisible(false)
  h.session.dispose()
  assert.deepEqual(h.activeChanges, [true, false])
})
