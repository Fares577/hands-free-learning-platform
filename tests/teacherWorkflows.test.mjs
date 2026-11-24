import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (path) => readFileSync(new URL(path, `file://${root.replaceAll('\\', '/')}/`), 'utf8')
const shell = read('src/auth/AuthApp.tsx')
const dashboard = read('src/education/TeacherDashboard.tsx')
const classes = read('src/education/ClassManagementPanel.tsx')
const roleActions = read('src/assistive/roleActions.ts')
const styles = read('src/education/TeacherWorkspace.css')

test('teacher AppShell destinations use the existing role action registry and voice selection state', () => {
  for (const [id, label, action] of [
    ['courses', 'الكورسات', 'teacher.open-courses'],
    ['content', 'المحتوى', 'teacher.open-content'],
    ['assessments', 'الاختبارات', 'teacher.open-assessments'],
    ['classes', 'الفصول', 'teacher.open-classes'],
  ]) {
    assert.ok(shell.includes(`id: '${id}', label: '${label}', actionId: '${action}'`))
    assert.ok(roleActions.includes(`id: '${action}'`))
  }
  assert.match(shell, /teacherActionDestinations\[assistive\.state\.lastAction\]/)
})

test('course cards show the Arabic version title, current status, and a next step', () => {
  assert.match(dashboard, /const currentVersion = course\.versions\[0\]/)
  assert.match(dashboard, /<h3>\{currentVersion\?\.title \?\? course\.slug\}<\/h3>/)
  assert.match(dashboard, /teacher-status-pill .*courseVersionStatusLabel\(currentVersion\.status\)/)
  assert.match(dashboard, /متابعة تحرير المسودة/)
  for (const status of ['مسودة', 'قيد المراجعة', 'معتمد', 'منشور', 'مرفوض']) assert.ok(dashboard.includes(status))
})

test('content and assessment sections stay available for navigation but require a selected draft', () => {
  assert.match(dashboard, /selectedVersion\?\.status === 'draft' && <section id="teacher-content"/)
  assert.match(dashboard, /selectedVersion\.status === 'draft' && <section id="teacher-assessments"/)
  assert.match(dashboard, /اختر إصدارًا بحالة مسودة/)
  assert.match(dashboard, /pendingVersionSelection && <div className="teacher-inline-confirmation"/)
  assert.match(dashboard, /onInput=\{\(\) => setAssessmentQuestionDirty\(true\)\}/)
  assert.match(dashboard, /if \(assessmentQuestionDirty\) \{ setError\('احفظ السؤال الحالي أو ألغِ تعديلاته قبل إنشاء اختبار آخر\.'/)
  assert.match(dashboard, /teacher-assessment-status" role="status" aria-live="polite"/)
})

test('class removals and unassignments use in-page confirmation and expose detail states', () => {
  assert.doesNotMatch(classes, /window\.confirm/)
  assert.match(classes, /pendingAction && <div className="teacher-inline-confirmation" role="alert"/)
  assert.match(classes, /setPendingAction\(\{ kind: 'remove-student'/)
  assert.match(classes, /setPendingAction\(\{ kind: 'unassign-course'/)
  assert.match(classes, /teacher-class-overview/)
  assert.match(classes, /detailsStatus === 'loading'/)
  assert.match(classes, /detailsStatus === 'error'/)
})

test('teacher workspace text and targets meet accessible sizing and reduced motion rules', () => {
  assert.match(styles, /font-size: 18px;/)
  assert.match(styles, /teacher-workspace label \{ font-size: 16px; \}/)
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/)
})
