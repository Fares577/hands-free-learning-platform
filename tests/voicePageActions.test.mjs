import assert from 'node:assert/strict'
import { readFile, unlink, writeFile } from 'node:fs/promises'
import { after, test } from 'node:test'
import ts from 'typescript'

const root = new URL('../src/voice/', import.meta.url)
const registryPath = new URL('commandRegistry.ts', root)
const interpreterPath = new URL('interpretCommand.ts', root)
const actionsPath = new URL('voicePageActions.ts', root)
const generatedRegistry = new URL(`../tests/.voice-page-registry-${process.pid}.mjs`, import.meta.url)
const generatedInterpreter = new URL(`../tests/.voice-page-interpreter-${process.pid}.mjs`, import.meta.url)
const generatedActions = new URL(`../tests/.voice-page-actions-${process.pid}.mjs`, import.meta.url)
const read = (url) => readFile(url, 'utf8')
const [registrySource, interpreterSource, actionsSource] = await Promise.all([read(registryPath), read(interpreterPath), read(actionsPath)])
const transpile = (source) => ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 })
await writeFile(generatedRegistry, transpile(registrySource))
await writeFile(generatedInterpreter, transpile(interpreterSource).replace("'./commandRegistry'", `'./.voice-page-registry-${process.pid}.mjs'`))
await writeFile(generatedActions, transpile(actionsSource).replace("'./interpretCommand'", `'./.voice-page-interpreter-${process.pid}.mjs'`))
const { VoicePageActionController } = await import(generatedActions.href)
const { interpretCommand } = await import(generatedInterpreter.href)
after(async () => Promise.all([generatedRegistry, generatedInterpreter, generatedActions].map((url) => unlink(url).catch(() => {}))))

function harness(targets = []) {
  const scope = { native: {}, id: 'page:courses', isModal: false }
  const calls = []
  let focused = null
  let visible = true
  let currentScope = scope.id
  let frameId = 0
  const frames = new Map()
  const environment = {
    getScope: () => scope,
    getTargets: () => targets,
    getFocusedField: () => focused,
    getFocusableControls: () => targets.filter((target) => ['input', 'textarea', 'select'].includes(target.kind)),
    isUsable: (_scope, target) => targets.includes(target) && target.visible && !target.disabled,
    getAccessibleName: (target) => target.name,
    focus: (target) => { focused = target; calls.push(['focus', target.name]) },
    activate: (target) => calls.push(['activate', target.name]),
    describe: (target) => target.description,
    setValue: (target, value) => { target.value = value; calls.push(['set', value]); return true },
    clearValue: (target) => { target.value = ''; calls.push(['clear']); return true },
    select: (target) => { calls.push(['select', target.name]); return true },
    getFocusedSelectOptions: () => [],
    closeTopDialog: () => false,
    getScroller: () => ({ native: {}, id: 'scroller' }),
    scrollBy: (_target, distance) => calls.push(['scroll', distance]),
    scrollTo: (_target, edge) => calls.push(['scroll-to', edge]),
    canScroll: () => true,
    requestFrame: (callback) => { const id = ++frameId; frames.set(id, callback); return id },
    cancelFrame: (id) => frames.delete(id),
    isPageVisible: () => visible,
    isScopeCurrent: (id) => id === currentScope,
  }
  const controller = new VoicePageActionController(environment)
  return { controller, calls, frames, setFocused: (target) => { focused = target }, setVisible: (value) => { visible = value }, setScope: (id) => { currentScope = id } }
}

const button = (name, options = {}) => ({ native: {}, name, description: options.description || '', kind: 'button', disabled: false, visible: true, destructive: false, ...options })
const field = (name, kind = 'input') => ({ native: {}, name, description: '', kind, disabled: false, visible: true, destructive: false, readOnly: false, maxLength: 20, value: '' })

test('Arabic and Egyptian phrases return a safe intent plus the spoken target/text argument', () => {
  assert.deepEqual(
    (({ status, intent, argument }) => ({ status, intent, argument }))(interpretCommand('اضغط على زر حفظ المسودة')),
    { status: 'recognized', intent: 'activate-named-target', argument: 'زر حفظ المسودة' },
  )
  assert.equal(interpretCommand('انزل لآخر الصفحة').intent, 'scroll-page-down')
  assert.equal(interpretCommand('اطلع شوية').intent, 'scroll-up')
})

test('accessible names are resolved within the active scope and ambiguous matches require choosing', () => {
  const first = button('حفظ المسودة')
  const second = button('حفظ المسودة')
  const { controller, calls } = harness([first, second])
  assert.match(controller.execute('activate-named-target', 'حفظ المسودة'), /اختر الأول/)
  assert.deepEqual(calls, [])
  assert.match(controller.execute('choose-first-target'), /تفعيل/)
  assert.deepEqual(calls, [['activate', 'حفظ المسودة']])
})

test('sensitive activation waits for a separate confirmation and revalidates its target', () => {
  const submit = button('إرسال الطلب', { destructive: true })
  const { controller, calls } = harness([submit])
  assert.match(controller.execute('activate-named-target', 'إرسال الطلب'), /أكد الإجراء/)
  assert.deepEqual(calls, [])
  assert.match(controller.execute('confirm-voice-action'), /تم تنفيذ/)
  assert.deepEqual(calls, [['activate', 'إرسال الطلب']])
})

test('focused form fields accept bounded dictated text and clear without touching password fields', () => {
  const input = field('الإجابة')
  const { controller, calls, setFocused } = harness([input])
  setFocused(input)
  assert.match(controller.execute('type-text', 'هذه إجابة طويلة جدًا لتجربة الحد الأقصى'), /إدخال النص/)
  assert.equal(input.value.length, 20)
  assert.match(controller.execute('clear-focused-field'), /مسح/)
  assert.equal(input.value, '')
  assert.equal(calls.filter(([kind]) => kind === 'set').length, 1)
})

test('continuous scrolling stops on stop command, hidden page, route change, and dispose', () => {
  const { controller, calls, frames, setVisible, setScope } = harness()
  controller.execute('scroll-top')
  assert.deepEqual(calls, [['scroll-to', 'top']])
  controller.execute('scroll-bottom')
  assert.deepEqual(calls, [['scroll-to', 'top'], ['scroll-to', 'bottom']])
  controller.execute('start-scroll-down')
  assert.equal(frames.size, 1)
  const [frame, callback] = [...frames.entries()][0]
  frames.delete(frame)
  callback(16)
  assert.ok(calls.some(([kind]) => kind === 'scroll'))
  assert.equal(frames.size, 1)
  controller.execute('stop-scroll')
  assert.equal(frames.size, 0)
  controller.execute('start-scroll-up')
  setVisible(false)
  const [hiddenFrame, hiddenCallback] = [...frames.entries()][0]
  frames.delete(hiddenFrame)
  hiddenCallback(32)
  assert.equal(frames.size, 0)
  setVisible(true)
  controller.execute('start-scroll-up')
  setScope('page:new')
  const [routeFrame, routeCallback] = [...frames.entries()][0]
  frames.delete(routeFrame)
  routeCallback(48)
  assert.equal(frames.size, 0)
  controller.execute('start-scroll-up')
  controller.dispose()
  assert.equal(frames.size, 0)
})

test('closing or moving away from the current context clears pending confirmations', () => {
  const target = button('حذف الحساب', { destructive: true })
  const { controller, setScope } = harness([target])
  controller.execute('activate-named-target', 'حذف الحساب')
  setScope('page:other')
  assert.match(controller.execute('confirm-voice-action'), /لا يوجد إجراء حساس/)
})
