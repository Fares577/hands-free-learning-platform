import assert from 'node:assert/strict'
import { readFile, unlink, writeFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, resolve } from 'node:path'
import { after, test } from 'node:test'
import ts from 'typescript'

const directory = dirname(fileURLToPath(import.meta.url))
const source = await readFile(resolve(directory, '../src/navigation.ts'), 'utf8')
const output = resolve(directory, `.navigationState-${process.pid}.mjs`)
await writeFile(output, ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }), 'utf8')
const navigation = await import(pathToFileURL(output).href)
after(async () => unlink(output).catch(() => {}))

test('sidebar and voice destinations share one route reducer, and Back restores the previous page', () => {
  let state = { route: { kind: 'page', page: 'home' }, history: [] }
  for (const page of ['courses', 'schedule', 'progress', 'control-center']) state = navigation.navigationReducer(state, { type: 'navigate', page })
  assert.deepEqual(state, { route: { kind: 'page', page: 'control-center' }, history: [{ kind: 'page', page: 'home' }, { kind: 'page', page: 'courses' }, { kind: 'page', page: 'schedule' }, { kind: 'page', page: 'progress' }] })
  state = navigation.navigationReducer(state, { type: 'back' })
  assert.deepEqual(state.route, { kind: 'page', page: 'progress' })
  assert.deepEqual(state.history, [{ kind: 'page', page: 'home' }, { kind: 'page', page: 'courses' }, { kind: 'page', page: 'schedule' }])
})

test('navigating to current page does not create a false Back entry', () => {
  const state = { route: { kind: 'page', page: 'courses' }, history: [{ kind: 'page', page: 'home' }] }
  assert.equal(navigation.navigationReducer(state, { type: 'navigate', page: 'courses' }), state)
  assert.deepEqual(navigation.navigationReducer({ route: { kind: 'page', page: 'home' }, history: [] }, { type: 'back' }).route, { kind: 'page', page: 'home' })
})

test('course, lesson, and exam routes render within their matching sidebar page', () => {
  const course = navigation.navigationReducer({ route: { kind: 'page', page: 'courses' }, history: [] }, { type: 'open-course', courseId: 'programming-basics' })
  assert.equal(navigation.pageForRoute(course.route), 'courses')
  const lesson = navigation.navigationReducer(course, { type: 'open-lesson', courseId: 'programming-basics', lessonId: 'python-intro' })
  assert.equal(navigation.pageForRoute(lesson.route), 'courses')
  const exam = navigation.navigationReducer(lesson, { type: 'open-exam', examId: 'programming-checkpoint' })
  assert.equal(navigation.pageForRoute(exam.route), 'exams')
})
