import assert from 'node:assert/strict'
import { readFile, unlink, writeFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, resolve } from 'node:path'
import { after, test } from 'node:test'
import ts from 'typescript'

const testDirectory = dirname(fileURLToPath(import.meta.url))
const sourceDirectory = resolve(testDirectory, '../src/assistive')
const commandRegistrySource = resolve(testDirectory, '../src/voice/commandRegistry.ts')
const registryOutput = resolve(testDirectory, `.assistive-commands-${process.pid}.mjs`)
const controlOutput = resolve(testDirectory, `.assistive-control-${process.pid}.mjs`)
const adapterOutput = resolve(testDirectory, `.assistive-adapters-${process.pid}.mjs`)
const demoOutput = resolve(testDirectory, `.assistive-demo-actions-${process.pid}.mjs`)
const roleOutput = resolve(testDirectory, `.assistive-role-actions-${process.pid}.mjs`)
const [registrySource, controlSource, adapterSource, demoSource, roleSource] = await Promise.all([
  readFile(commandRegistrySource, 'utf8'),
  readFile(resolve(sourceDirectory, 'assistiveControl.ts'), 'utf8'),
  readFile(resolve(sourceDirectory, 'inputAdapters.ts'), 'utf8'),
  readFile(resolve(sourceDirectory, 'demoActions.ts'), 'utf8'),
  readFile(resolve(sourceDirectory, 'roleActions.ts'), 'utf8'),
])
await writeFile(registryOutput, ts.transpile(registrySource, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }), 'utf8')
await writeFile(controlOutput, ts.transpile(controlSource, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }), 'utf8')
await writeFile(adapterOutput, ts.transpile(adapterSource, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }).replace("'./assistiveControl'", `'./.assistive-control-${process.pid}.mjs'`), 'utf8')
await writeFile(demoOutput, ts.transpile(demoSource, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }).replace("'../voice/commandRegistry'", `'./.assistive-commands-${process.pid}.mjs'`).replace("'./assistiveControl'", `'./.assistive-control-${process.pid}.mjs'`), 'utf8')
await writeFile(roleOutput, ts.transpile(roleSource, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }).replace("'./assistiveControl'", `'./.assistive-control-${process.pid}.mjs'`), 'utf8')
const control = await import(pathToFileURL(controlOutput).href)
const { createAssistiveInputAdapter } = await import(pathToFileURL(adapterOutput).href)
const demo = await import(pathToFileURL(demoOutput).href)
const roles = await import(pathToFileURL(roleOutput).href)
after(async () => Promise.all([unlink(registryOutput).catch(() => {}), unlink(controlOutput).catch(() => {}), unlink(adapterOutput).catch(() => {}), unlink(demoOutput).catch(() => {}), unlink(roleOutput).catch(() => {})]))

const sharedAction = {
  id: 'student.focus-workspace-section', label: 'الانتقال إلى قسم مساحة الطالب', description: 'تركيز قسم متاح.',
  roles: ['student'], pages: ['student.workspace'], sources: ['voice', 'head', 'keyboard'], requiresConfirmation: false,
}

function makeDispatcher(definitions, handler, context = { role: 'student', page: 'student.workspace' }) {
  return new control.AssistiveActionDispatcher(new control.AssistiveActionRegistry(definitions), context, () => handler)
}

test('voice, head, and keyboard adapters dispatch the same semantic action', () => {
  const received = []
  const dispatcher = makeDispatcher([sharedAction], (payload) => { received.push(payload.sectionId) })
  for (const source of ['voice', 'head', 'keyboard']) {
    const adapter = createAssistiveInputAdapter(source, (request) => dispatcher.dispatch(request))
    const result = adapter.invoke(sharedAction.id, `event-${source}`, { sectionId: 'student-courses-title' })
    assert.equal(result.status, 'executed')
  }
  assert.deepEqual(received, ['student-courses-title', 'student-courses-title', 'student-courses-title'])
})

test('the registered student courses action is shared by voice and keyboard input', () => {
  const studentCourses = roles.STUDENT_ASSISTIVE_ACTIONS.get('student.open-courses')
  assert.ok(studentCourses)
  assert.equal(studentCourses.commandIntent, 'courses')
  const sources = []
  const dispatcher = new control.AssistiveActionDispatcher(
    new control.AssistiveActionRegistry([studentCourses]),
    { role: 'student', page: 'student.workspace' },
    () => () => {},
  )
  for (const source of ['voice', 'keyboard']) {
    const adapter = createAssistiveInputAdapter(source, (request) => { sources.push([request.actionId, request.source]); return dispatcher.dispatch(request) })
    assert.equal(adapter.invoke(studentCourses.id, `student-courses-${source}`).status, 'executed')
  }
  assert.deepEqual(sources, [['student.open-courses', 'voice'], ['student.open-courses', 'keyboard']])
})

test('unregistered actions, roles, and current pages are rejected', () => {
  const dispatcher = makeDispatcher([sharedAction], () => assert.fail('unauthorized handler ran'))
  assert.equal(dispatcher.dispatch({ actionId: 'unknown.action', source: 'keyboard', eventId: 'unknown' }).status, 'rejected')
  const wrongRole = makeDispatcher([sharedAction], () => assert.fail('wrong-role handler ran'), { role: 'teacher', page: 'student.workspace' })
  assert.equal(wrongRole.dispatch({ actionId: sharedAction.id, source: 'voice', eventId: 'role' }).status, 'rejected')
  const wrongPage = makeDispatcher([sharedAction], () => assert.fail('wrong-page handler ran'), { role: 'student', page: 'student.assessments' })
  assert.equal(wrongPage.dispatch({ actionId: sharedAction.id, source: 'head', eventId: 'page' }).status, 'rejected')
})

test('confirmation-gated actions do not execute until the request is explicitly confirmed', () => {
  const protectedAction = { ...sharedAction, id: 'student.confirm-demo-action', requiresConfirmation: true }
  let calls = 0
  const dispatcher = makeDispatcher([protectedAction], () => { calls += 1 })
  assert.equal(dispatcher.dispatch({ actionId: protectedAction.id, source: 'voice', eventId: 'unconfirmed' }).status, 'confirmation-required')
  assert.equal(calls, 0)
  assert.equal(dispatcher.dispatch({ actionId: protectedAction.id, source: 'voice', eventId: 'confirmed', confirmed: true }).status, 'executed')
  assert.equal(calls, 1)
})

test('a repeated event id is executed once even if another source repeats it', () => {
  let calls = 0
  const dispatcher = makeDispatcher([sharedAction], () => { calls += 1 })
  assert.equal(dispatcher.dispatch({ actionId: sharedAction.id, source: 'voice', eventId: 'same-event' }).status, 'executed')
  assert.equal(dispatcher.dispatch({ actionId: sharedAction.id, source: 'head', eventId: 'same-event' }).status, 'duplicate')
  assert.equal(calls, 1)
})

test('an adapter failure is reported without disabling other input sources', () => {
  let calls = 0
  const dispatcher = makeDispatcher([sharedAction], (payload = {}) => {
    if (payload.fail) throw new Error('mock failure')
    calls += 1
  })
  const voice = createAssistiveInputAdapter('voice', (request) => dispatcher.dispatch(request))
  const keyboard = createAssistiveInputAdapter('keyboard', (request) => dispatcher.dispatch(request))
  assert.equal(voice.invoke(sharedAction.id, 'failure', { fail: true }).status, 'failed')
  assert.equal(keyboard.invoke(sharedAction.id, 'recovery').status, 'executed')
  assert.equal(calls, 1)
})

test('production role registries do not contain or authorize Demo commands', () => {
  const demoNavigate = demo.DEMO_ASSISTIVE_ACTIONS.get('demo.navigate')
  assert.ok(demoNavigate)
  assert.deepEqual(demoNavigate.roles, ['demo'])
  const productionRegistry = roles.STUDENT_ASSISTIVE_ACTIONS
  assert.equal(productionRegistry.get('demo.navigate'), undefined)
  const dispatcher = new control.AssistiveActionDispatcher(productionRegistry, { role: 'student', page: 'student.workspace' }, () => assert.fail('Demo handler ran'))
  assert.equal(dispatcher.dispatch({ actionId: 'demo.navigate', source: 'voice', eventId: 'demo-leak', payload: { page: 'courses' } }).status, 'rejected')
  for (const forbidden of ['approve-teacher', 'publish-course', 'delete-record', 'submit-exam']) assert.equal(productionRegistry.get(forbidden), undefined)
})

test('head activation accepts only visible enabled targets in the authenticated workspace', () => {
  const action = roles.STUDENT_ASSISTIVE_ACTIONS.get('student.activate-visible-target')
  assert.ok(action)
  const originalWindow = globalThis.window
  globalThis.window = { innerHeight: 800, innerWidth: 1200, getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }) }
  const makeTarget = ({ scope = true, hidden = false, disabled = false } = {}) => ({
    isConnected: true,
    clicks: 0,
    click() { this.clicks += 1 },
    matches(selector) { return selector.includes('button') || (disabled && selector.includes(':disabled')) },
    closest(selector) {
      if (selector.includes('.app-shell-navigation, #app-shell-workspace')) return scope ? {} : null
      return hidden ? {} : null
    },
    getBoundingClientRect: () => ({ width: 80, height: 56, top: 10, bottom: 66, left: 10, right: 90 }),
  })
  try {
    const target = makeTarget()
    let activated = 0
    const dispatcher = new control.AssistiveActionDispatcher(new control.AssistiveActionRegistry([action]), { role: 'student', page: 'student.workspace' }, () => () => { activated += 1 })
    assert.equal(dispatcher.dispatch({ actionId: action.id, source: 'head', eventId: 'head-eligible', payload: { target } }).status, 'executed')
    assert.equal(activated, 1)
    for (const [eventId, candidate] of [
      ['head-outside', makeTarget({ scope: false })],
      ['head-hidden', makeTarget({ hidden: true })],
      ['head-disabled', makeTarget({ disabled: true })],
    ]) assert.equal(dispatcher.dispatch({ actionId: action.id, source: 'head', eventId, payload: { target: candidate } }).status, 'rejected')
    assert.equal(dispatcher.dispatch({ actionId: action.id, source: 'pointer', eventId: 'pointer-denied', payload: { target } }).status, 'rejected')
  } finally {
    if (originalWindow === undefined) delete globalThis.window
    else globalThis.window = originalWindow
  }
})
