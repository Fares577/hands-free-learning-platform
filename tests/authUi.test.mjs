import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const ui = readFileSync(new URL('../src/auth/AuthApp.tsx', import.meta.url), 'utf8')
const main = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8')
const demo = readFileSync(new URL('../src/demo.tsx', import.meta.url), 'utf8')
const demoHtml = readFileSync(new URL('../demo.html', import.meta.url), 'utf8')
const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
const service = readFileSync(new URL('../src/auth/authService.ts', import.meta.url), 'utf8')

test('account forms bind visible labels and announce errors and status updates', () => {
  assert.match(ui, /<label htmlFor=\{id\}>\{label\}<\/label>/)
  assert.match(ui, /role=\{kind === 'error' \? 'alert' : 'status'\}/)
  assert.match(ui, /aria-busy=\{busy \|\| undefined\}/)
  assert.match(ui, /autoFocus/)
})

test('student registration requires password confirmation and explicit policy consent', () => {
  assert.match(ui, /password !== String\(form\.get\('confirmPassword'\)/)
  assert.match(ui, /name="consent" required/)
  assert.match(ui, /شروط الاستخدام/)
  assert.match(ui, /سياسة الخصوصية/)
  assert.match(ui, /type="email"/)
})

test('email verification and reset screens use the existing Auth service', () => {
  assert.match(ui, /authService\.resendEmailConfirmation/)
  assert.match(ui, /setCooldown\(60\)/)
  assert.match(service, /client\.auth\.resend\(/)
  assert.match(ui, /authService\.requestPasswordReset/)
  assert.match(ui, /authService\.updatePassword/)
  assert.match(ui, /\/reset-password/)
})

test('protected account screens rely on the database snapshot and AAL2, not local role selection', () => {
  assert.match(ui, /authService\.getAccountSnapshot\(\)/)
  assert.match(ui, /resolveAccountDestination\(snapshot\.roles/)
  assert.match(ui, /assurance\.currentLevel === 'aal2'/)
  assert.match(ui, /getMfaAssurance\(\)/)
  assert.match(ui, /onAuthStateChange\(/)
  assert.doesNotMatch(ui, /localStorage|sessionStorage|navigator\.mediaDevices/)
})

test('the demo remains an explicit development-only entry and is labeled separately', () => {
  assert.match(indexHtml, /src="\/src\/main\.tsx"/)
  assert.doesNotMatch(indexHtml, /demo\.html|demo\.tsx|mode=demo/)
  assert.doesNotMatch(main, /demoData|DEMO_EXAMS|demo\.tsx|App\.tsx|mode=demo/)
  assert.match(demoHtml, /src="\/src\/demo\.tsx"/)
  assert.match(demo, /explicit-demo-mode/)
  assert.match(demo, /وضع العرض التجريبي دون حساب/)
  assert.equal((ui.match(/href="\/demo\.html"/g) ?? []).length, 2)
  assert.doesNotMatch(ui, /\/?\?mode=demo/)
  assert.match(ui, /StudentCoursesScreen/)
  assert.doesNotMatch(ui, /<App\s*\/>/)
})
