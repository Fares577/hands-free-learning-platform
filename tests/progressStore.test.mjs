import assert from 'node:assert/strict'
import { readFile, unlink, writeFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, resolve } from 'node:path'
import { after, test } from 'node:test'
import ts from 'typescript'

const directory = dirname(fileURLToPath(import.meta.url))
const dataModulePath = resolve(directory, `.education-data-${process.pid}.mjs`)
const providerModulePath = resolve(directory, `.education-provider-${process.pid}.mjs`)
const storeModulePath = resolve(directory, `.education-store-${process.pid}.mjs`)
const dataSource = await readFile(resolve(directory, '../src/data/demoData.ts'), 'utf8')
const providerSource = await readFile(resolve(directory, '../src/data/educationProvider.ts'), 'utf8')
const storeSource = await readFile(resolve(directory, '../src/education/progressStore.ts'), 'utf8')
await writeFile(dataModulePath, ts.transpile(dataSource, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }), 'utf8')
const providerCompiled = ts.transpile(providerSource, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }).replace("'./demoData'", `'./.education-data-${process.pid}.mjs'`)
await writeFile(providerModulePath, providerCompiled, 'utf8')
const storeCompiled = ts.transpile(storeSource, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }).replace("'../data/educationProvider'", `'./.education-provider-${process.pid}.mjs'`)
await writeFile(storeModulePath, storeCompiled, 'utf8')
const store = await import(pathToFileURL(storeModulePath).href)
const { DEMO_COURSES, DEMO_EXAMS } = await import(pathToFileURL(dataModulePath).href)
after(async () => Promise.all([unlink(dataModulePath).catch(() => {}), unlink(providerModulePath).catch(() => {}), unlink(storeModulePath).catch(() => {})]))

test('demo courses provide at least two units and two Arabic lessons per course', () => {
  assert.equal(DEMO_COURSES.length, 3)
  for (const course of DEMO_COURSES) {
    assert.ok(course.description && course.teacher && course.icon)
    assert.ok(course.units.length >= 2)
    assert.ok(course.units.every((unit) => unit.lessons.length >= 2 && unit.lessons.every((lesson) => lesson.content.length && lesson.durationMinutes > 0)))
  }
  assert.ok(DEMO_EXAMS.every((exam) => new Set(exam.questions.map((question) => question.type)).size === 3))
})

test('lesson completion updates metrics once and persists through local storage', () => {
  const lesson = DEMO_COURSES[0].units[0].lessons[0]
  const initial = store.EMPTY_LEARNING_PROGRESS
  const completed = store.completeLesson(initial, DEMO_COURSES[0].id, lesson.id, '2026-11-09T10:00:00.000Z')
  assert.equal(store.completeLesson(completed, DEMO_COURSES[0].id, lesson.id), completed)
  assert.equal(store.getEducationMetrics(completed).completedLessons, 1)
  const values = new Map()
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }
  assert.equal(store.saveLearningProgress(completed, storage), true)
  assert.deepEqual(store.loadLearningProgress(storage), completed)
})

test('exam grades support normalized Arabic short answers and are recorded only on submit', () => {
  const exam = DEMO_EXAMS.find((item) => item.id === 'programming-checkpoint')
  const beforeSubmit = store.EMPTY_LEARNING_PROGRESS
  const grade = store.gradeExam(exam, { 'prog-q1': 'b', 'prog-q2': 'true', 'prog-q3': 'إِفّ' })
  assert.equal(grade.score, 2)
  const correctGrade = store.gradeExam(exam, { 'prog-q1': 'b', 'prog-q2': 'true', 'prog-q3': 'IF' })
  assert.equal(correctGrade.score, 3)
  assert.equal(beforeSubmit.attempts.length, 0)
  const submitted = store.recordExamAttempt(beforeSubmit, exam.id, { 'prog-q1': 'b', 'prog-q2': 'true', 'prog-q3': 'if' }, '2026-11-09T11:00:00.000Z')
  assert.equal(submitted.attempt.percent, 100)
  assert.equal(submitted.progress.attempts.length, 1)
  assert.equal(beforeSubmit.attempts.length, 0)
})
