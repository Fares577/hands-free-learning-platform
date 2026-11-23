import assert from 'node:assert/strict'
import { readFile, unlink, writeFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, resolve } from 'node:path'
import { after, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

const testDirectory = dirname(fileURLToPath(import.meta.url))
const projectDirectory = resolve(testDirectory, '..')
const generatedModule = resolve(testDirectory, `.NavigationPage-${process.pid}.mjs`)
const generatedData = resolve(testDirectory, `.demoData-${process.pid}.mjs`)
const generatedProvider = resolve(testDirectory, `.educationProvider-${process.pid}.mjs`)
const generatedProgress = resolve(testDirectory, `.progressStore-${process.pid}.mjs`)
const source = await readFile(resolve(projectDirectory, 'src/NavigationPage.tsx'), 'utf8')
const dataSource = await readFile(resolve(projectDirectory, 'src/data/demoData.ts'), 'utf8')
const providerSource = await readFile(resolve(projectDirectory, 'src/data/educationProvider.ts'), 'utf8')
const progressSource = await readFile(resolve(projectDirectory, 'src/education/progressStore.ts'), 'utf8')
await writeFile(generatedData, ts.transpile(dataSource, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }), 'utf8')
const providerCompiled = ts.transpile(providerSource, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 })
await writeFile(generatedProvider, providerCompiled.replace("'./demoData'", `'./.demoData-${process.pid}.mjs'`), 'utf8')
const progressCompiled = ts.transpile(progressSource, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 })
await writeFile(generatedProgress, progressCompiled.replace("'../data/educationProvider'", `'./.educationProvider-${process.pid}.mjs'`), 'utf8')
const compiled = ts.transpile(source, {
  jsx: ts.JsxEmit.ReactJSX,
  module: ts.ModuleKind.ESNext,
  target: ts.ScriptTarget.ES2022,
})
await writeFile(generatedModule, compiled.replace("'./data/educationProvider'", `'./.educationProvider-${process.pid}.mjs'`).replace("'./education/progressStore'", `'./.progressStore-${process.pid}.mjs'`), 'utf8')
const { default: NavigationPage } = await import(pathToFileURL(generatedModule).href)
const { EMPTY_LEARNING_PROGRESS } = await import(pathToFileURL(generatedProgress).href)

after(async () => Promise.all([unlink(generatedModule).catch(() => {}), unlink(generatedData).catch(() => {}), unlink(generatedProvider).catch(() => {}), unlink(generatedProgress).catch(() => {})]))

const destinations = [
  ['home', 'home', 'صباح الخير يا مريم'],
  ['courses', 'courses', 'مقرراتي الدراسية'],
  ['schedule', 'schedule', 'الجدول الدراسي'],
  ['progress', 'progress', 'تقدمي الدراسي'],
  ['control-center', 'control-center', 'مركز التحكم'],
]

test('each voice navigation intent maps to the page that renders its expected content', async (t) => {
  const { VOICE_INTENT_PAGES } = await loadNavigationModule()
  for (const [intent, page, expectedContent] of destinations) {
    await t.test(intent, () => {
      assert.equal(VOICE_INTENT_PAGES[intent], page)
      const homeContent = page === 'home' ? createElement('h1', null, expectedContent) : undefined
      const route = { kind: 'page', page }
      const markup = renderToStaticMarkup(createElement(NavigationPage, {
        page, route, children: homeContent, progress: EMPTY_LEARNING_PROGRESS, examAnswers: {}, examQuestionIndex: 0,
        examSubmitPending: false, lessonFinishPending: false, activeExamAttempt: null,
        onOpenCourse() {}, onBackToCourseList() {}, onContinueCourse() {}, onOpenLesson() {}, onOpenExams() {}, onOpenExam() {},
        onSetAnswer() {}, onQuestionIndex() {}, onRequestExamSubmit() {}, onConfirmExamSubmit() {}, onCancelExamSubmit() {},
        onRequestLessonFinish() {}, onConfirmLessonFinish() {}, onCancelLessonFinish() {},
      }))
      assert.match(markup, new RegExp(`data-page="${page}"`))
      assert.ok(markup.includes(expectedContent), `Expected ${page} page content to render`)
    })
  }
})

test('page labels used by the sidebar and breadcrumb share the navigation page ids', async () => {
  const { PAGE_LABELS } = await loadNavigationModule()
  assert.deepEqual(Object.keys(PAGE_LABELS).sort(), ['control-center', 'courses', 'exams', 'home', 'progress', 'schedule', 'settings'].sort())
  for (const [, page] of destinations) assert.ok(PAGE_LABELS[page])
})

async function loadNavigationModule() {
  const navigationSource = await readFile(resolve(projectDirectory, 'src/navigation.ts'), 'utf8')
  const navigationModule = resolve(testDirectory, `.navigation-${process.pid}.mjs`)
  await writeFile(navigationModule, ts.transpile(navigationSource, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }), 'utf8')
  after(async () => unlink(navigationModule).catch(() => {}))
  return import(pathToFileURL(navigationModule).href)
}
