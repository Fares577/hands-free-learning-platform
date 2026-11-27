import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const dashboard = await readFile(new URL('../src/education/AdminReviewDashboard.tsx', import.meta.url), 'utf8')
const applications = await readFile(new URL('../src/education/TeacherApplicationsPanel.tsx', import.meta.url), 'utf8')
const users = await readFile(new URL('../src/education/AdminUserManagementPanel.tsx', import.meta.url), 'utf8')

test('administrator review exposes announced loading, access, and retry states', () => {
  assert.match(dashboard, /status === 'loading' && <p role="status"/)
  for (const state of ['aal2-required', 'access-denied', 'error']) {
    assert.match(dashboard, new RegExp(`status === '${state}' && <div role="alert"`))
  }
  assert.match(dashboard, /إعادة التحقق/)
  assert.match(dashboard, /إعادة المحاولة/)
  assert.match(dashboard, /<p role=\{error \? 'alert' : 'status'\}/)
})

test('administrator decisions keep keyboard focus, required reasons, and error feedback accessible', () => {
  assert.match(dashboard, /<textarea id="admin-review-note" value=\{note\}[\s\S]*?aria-describedby="admin-review-note-hint"/)
  assert.match(dashboard, /disabled=\{busy \|\| Boolean\(pendingCourseAction\) \|\| !note\.trim\(\)\}/)
  assert.match(dashboard, /admin-course-confirm-title" tabIndex=\{-1\}/)
  assert.match(applications, /<label htmlFor="teacher-application-rejection-note">/)
  assert.match(applications, /disabled=\{Boolean\(busyId\) \|\| \(!pendingDecision\.approve && !note\.trim\(\)\)\}/)
  assert.match(applications, /messageKind === 'error' \? 'alert' : 'status'/)
})

test('administrator account controls have labels and announce denied and failed states', () => {
  assert.match(users, /<label htmlFor=\{`admin-user-role-\$\{user\.id\}`\}>/)
  assert.match(users, /state === 'aal2' && <div role="alert"/)
  assert.match(users, /state === 'denied' && <div role="alert"/)
  assert.match(users, /state === 'error' && <div role="alert"/)
  assert.match(users, /feedbackIsError \? 'alert' : 'status'/)
  assert.match(users, /disabled=\{busy \|\| !note\.trim\(\)\}/)
  assert.match(users, /returnFocusRef = useRef<HTMLButtonElement \| null>\(null\)/)
  assert.match(users, /function cancelChange\(\)[\s\S]*?requestAnimationFrame\(\(\) => returnFocusRef\.current\?\.focus/)
  assert.match(users, /onClick=\{cancelChange\}>إلغاء<\/button>/)
  assert.match(users, /admin-user-management-title'\)\?\.focus/)
})
