import assert from 'node:assert/strict'
import { readFile, unlink, writeFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, resolve } from 'node:path'
import { after, test } from 'node:test'
import ts from 'typescript'

const interpreterSource = await readFile(new URL('../src/voice/interpretCommand.ts', import.meta.url), 'utf8')
const targetMatchingSource = await readFile(new URL('../src/assistive/voiceTargetMatching.ts', import.meta.url), 'utf8')
const testDirectory = dirname(fileURLToPath(import.meta.url))
const registrySource = await readFile(resolve(testDirectory, '../src/voice/commandRegistry.ts'), 'utf8')
const generatedRegistry = resolve(testDirectory, `.commandRegistry-${process.pid}.mjs`)
const generatedInterpreter = resolve(testDirectory, `.interpretCommand-${process.pid}.mjs`)
const generatedTargetMatching = resolve(testDirectory, `.voiceTargetMatching-${process.pid}.mjs`)
await writeFile(generatedRegistry, ts.transpile(registrySource, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }), 'utf8')
const interpreterJavaScript = ts.transpile(interpreterSource, {
  module: ts.ModuleKind.ESNext,
  target: ts.ScriptTarget.ES2022,
})
await writeFile(generatedInterpreter, interpreterJavaScript.replace("'./commandRegistry'", `'./.commandRegistry-${process.pid}.mjs'`), 'utf8')
await writeFile(generatedTargetMatching, ts.transpile(targetMatchingSource, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }).replace("'../voice/interpretCommand'", `'./.interpretCommand-${process.pid}.mjs'`), 'utf8')
const interpreter = await import(pathToFileURL(generatedInterpreter).href)
const targetMatching = await import(pathToFileURL(generatedTargetMatching).href)
after(async () => Promise.all([unlink(generatedRegistry).catch(() => {}), unlink(generatedInterpreter).catch(() => {}), unlink(generatedTargetMatching).catch(() => {})]))
const { COMMAND_PHRASES, interpretCommand, normalizeArabic } = interpreter

for (const [intent, phrases] of Object.entries(COMMAND_PHRASES)) {
  for (const phrase of phrases) {
    test(`curated phrase maps to ${intent}: ${phrase}`, () => {
      const result = interpretCommand(phrase)
      assert.equal(result.status, 'recognized')
      assert.equal(result.intent, intent)
    })
  }
}

test('normalizes alef forms, diacritics, tatweel, punctuation, and repeated spaces', () => {
  assert.equal(normalizeArabic('  إِفْتَحْ الرئيـسية،،  '), 'افتح الرئيسية')
  const result = interpretCommand('  إِفْتَحْ الرئيـسية،،  ')
  assert.equal(result.status, 'recognized')
  assert.equal(result.intent, 'home')
})

test('uses bounded token matching for a reordered, clearly targeted command', () => {
  const result = interpretCommand('افتح الصفحة الرئيسية')
  assert.equal(result.status, 'recognized')
  assert.equal(result.intent, 'home')
})

test('supports common Egyptian wording variants through controlled token patterns', () => {
  const result = interpretCommand('عاوز أشوف موادي')
  assert.equal(result.status, 'recognized')
  assert.equal(result.intent, 'courses')
})

test('returns ambiguous when one utterance names two navigable intents', () => {
  const result = interpretCommand('افتح المقررات والجدول')
  assert.equal(result.status, 'ambiguous')
  if (result.status === 'ambiguous') assert.deepEqual(new Set(result.candidates), new Set(['courses', 'schedule']))
})

test('does not navigate on negated commands', () => {
  for (const phrase of ['ما تفتحش الرئيسية', 'مش عايز افتح المقررات', 'لا تفتح الجدول', 'ماتوقفش']) {
    const result = interpretCommand(phrase)
    assert.equal(result.status, 'unknown', phrase)
  }
})

test('stop listening takes priority over a navigation phrase in the same utterance', () => {
  for (const phrase of ['وقف الاستماع وافتح الرئيسية', 'افتح الرئيسية، وقف الاستماع']) {
    const result = interpretCommand(phrase)
    assert.equal(result.status, 'recognized')
    assert.equal(result.intent, 'stop-listening')
  }
})

test('does not treat an incidental mention of a stop word as a stop command', () => {
  const result = interpretCommand('قال توقف في الحكاية')
  assert.equal(result.status, 'unknown')
})

test('isolated or incidental section words do not navigate', () => {
  for (const phrase of ['الرئيسية', 'الجدول', 'المقررات متاحة الآن', 'افتح الرئيسية الدرس']) {
    assert.notEqual(interpretCommand(phrase).status, 'recognized', phrase)
  }
})

test('returns helpful unknown for unrelated speech', () => {
  const result = interpretCommand('الطقس جميل اليوم')
  assert.equal(result.status, 'unknown')
  if (result.status === 'unknown') assert.match(result.message, /جرّب عبارة/)
})

test('recognizes role workspace and named course or lesson command prefixes', () => {
  for (const [phrase, intent] of [
    ['افتح الدعوات', 'open-invitations'], ['افتح اختباراتي', 'open-exams'], ['افتح مقرر تاريخ مصر', 'open-course-by-name'],
    ['افتح المقرر تاريخ مصر', 'open-course-by-name'], ['افتح درس المعادلات', 'open-lesson-by-name'], ['افتح الدرس المعادلات', 'open-lesson-by-name'],
    ['افتح الفصول', 'teacher-classes'], ['افتح إدارة الحسابات', 'admin-user-management'], ['افتح طلبات المعلمين', 'admin-teacher-applications'], ['انتقل إلى أسفل الصفحة', 'scroll-bottom'],
  ]) {
    const result = interpretCommand(phrase)
    assert.equal(result.status, 'recognized', phrase)
    if (result.status === 'recognized') assert.equal(result.intent, intent, phrase)
  }
})

test('does not recognize a compound courses and invitations request as one command', () => {
  assert.notEqual(interpretCommand('افتح المقررات والدعوات').status, 'recognized')
})

test('named course and lesson matching requires one exact displayed title', () => {
  const courses = [{ title: 'تاريخ مصر', id: 'c1' }, { title: 'تاريخ مصر الحديث', id: 'c2' }]
  assert.equal(targetMatching.extractNamedVoiceTarget('افتح المقرر تاريخ مصر', 'course'), 'تاريخ مصر')
  assert.deepEqual(targetMatching.matchUniqueTitle(courses, 'تاريخ مصر'), { status: 'matched', item: courses[0] })
  assert.deepEqual(targetMatching.matchUniqueTitle([...courses, { title: 'تاريخ مصر', id: 'c3' }], 'تاريخ مصر'), { status: 'ambiguous' })
  assert.deepEqual(targetMatching.matchUniqueTitle(courses, 'تاريخ'), { status: 'missing' })
})

test('central registry includes help, available commands, back, and cancel actions', () => {
  for (const [phrase, intent] of [
    ['ساعدني', 'help'], ['إيه الأوامر المتاحة', 'available-commands'], ['ارجع للخلف', 'back'], ['الصفحة السابقة', 'back'], ['إلغاء', 'cancel'], ['الغي', 'cancel'],
  ]) {
    assert.equal(interpretCommand(phrase).intent, intent, phrase)
  }
})

test('student course and lesson workflow phrases resolve to their distinct production actions', () => {
  for (const [phrase, intent] of [
    ['افتح أول مقرر', 'open-first-course'], ['افتح ثاني مقرر', 'open-second-course'], ['افتح ثالث مقرر', 'open-third-course'],
    ['ارجع للمقررات', 'back-to-courses'], ['افتح الدرس الأول', 'open-first-lesson'],
    ['الدرس التالي', 'next-lesson'], ['الدرس السابق', 'previous-lesson'],
    ['أنهي الدرس', 'request-finish-lesson'], ['أكد إنهاء الدرس', 'confirm-finish-lesson'],
  ]) {
    const result = interpretCommand(phrase)
    assert.equal(result.status, 'recognized', phrase)
    if (result.status === 'recognized') assert.equal(result.intent, intent, phrase)
  }
})

test('neighboring course and lesson phrases are not confused with each other', () => {
  assert.equal(interpretCommand('افتح المقرر الثاني').intent, 'open-second-course')
  assert.equal(interpretCommand('افتح الدرس التالي').intent, 'next-lesson')
  assert.equal(interpretCommand('أكد إنهاء الدرس').intent, 'confirm-finish-lesson')
  assert.notEqual(interpretCommand('افتح الدرس الثاني').intent, 'open-second-course')
})

test('negated navigation, stop, and cancel are not executed', () => {
  for (const phrase of ['ما تفتحش الرئيسية', 'ما توقفش الاستماع', 'مش عايز ألغي الاختيار']) {
    assert.equal(interpretCommand(phrase).status, 'unknown', phrase)
  }
})
