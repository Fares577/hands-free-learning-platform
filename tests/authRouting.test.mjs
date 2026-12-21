import test from 'node:test'
import assert from 'node:assert/strict'
import { accountRouteForDestination, isPasswordRecoveryPath, resolveAccountDestination, resolveAccountRoute } from '../src/auth/authRouting.ts'

test('password recovery URL is recognized as a separate account navigation path', () => {
  assert.equal(isPasswordRecoveryPath('/reset-password'), true)
  assert.equal(isPasswordRecoveryPath('/reset-password/'), true)
  assert.equal(isPasswordRecoveryPath('/student'), false)
  assert.equal(resolveAccountRoute('/reset-password', [], null, false, true), 'password-recovery')
})

test('account destinations require active roles and use server confirmed roles', () => {
  assert.equal(resolveAccountDestination(['student'], null, false), 'student')
  assert.equal(resolveAccountRoute('/', ['student'], 'pending', false), 'student')
  assert.equal(resolveAccountRoute('/teacher', ['teacher'], 'approved', false), 'teacher')
  assert.equal(resolveAccountRoute('/admin', ['administrator'], null, true), 'administrator')
  assert.equal(resolveAccountRoute('/admin', ['administrator'], null, false), 'administrator-mfa')
  assert.equal(resolveAccountDestination([], 'pending', false), 'access-denied')
  assert.equal(resolveAccountDestination([], 'rejected', false), 'access-denied')
  assert.equal(resolveAccountRoute('/', [], null, false), 'access-denied')
})

test('teacher application states do not grant approved teacher access', () => {
  assert.equal(resolveAccountDestination(['student'], 'pending', false), 'student')
  assert.equal(resolveAccountDestination(['student'], 'rejected', false), 'student')
  assert.equal(resolveAccountDestination(['teacher'], 'pending', false), 'teacher')
  assert.equal(resolveAccountRoute('/teacher/pending', ['student'], 'pending', false), 'teacher-pending')
  assert.equal(resolveAccountRoute('/teacher/pending', ['student'], 'rejected', false), 'teacher-rejected')
  assert.equal(resolveAccountRoute('/teacher/pending', ['student'], null, false), 'access-denied')
  assert.equal(resolveAccountRoute('/teacher/pending', ['student'], 'approved', false), 'access-denied')
  assert.equal(resolveAccountRoute('/teacher/pending', [], 'pending', false), 'access-denied')
})

test('administrator role always requires AAL2 before administrative access', () => {
  assert.equal(resolveAccountDestination(['administrator'], null, false), 'administrator-mfa')
  assert.equal(resolveAccountDestination(['administrator'], null, true), 'administrator')
  assert.equal(resolveAccountDestination(['student', 'administrator'], null, false), 'administrator-mfa')
})

test('explicit portal routes require their matching active server role', () => {
  assert.equal(resolveAccountRoute('/student', ['student'], null, false), 'student')
  assert.equal(resolveAccountRoute('/teacher', ['teacher'], 'approved', false), 'teacher')
  assert.equal(resolveAccountRoute('/admin', ['administrator'], null, false), 'administrator-mfa')
  assert.equal(resolveAccountRoute('/teacher', ['student'], null, false), 'access-denied')
  assert.equal(resolveAccountRoute('/admin', ['teacher'], 'approved', false), 'access-denied')
  assert.equal(resolveAccountRoute('/student', [], null, false), 'access-denied')
  assert.equal(resolveAccountRoute('/unknown', ['student'], null, false), 'access-denied')
})

test('disabled accounts are routed out of every portal regardless of role or MFA', () => {
  assert.equal(resolveAccountDestination(['administrator'], null, true, true), 'disabled')
  assert.equal(resolveAccountRoute('/admin', ['administrator'], null, true, true), 'disabled')
  assert.equal(resolveAccountRoute('/student', ['student'], null, false, true), 'disabled')
  assert.equal(accountRouteForDestination('disabled'), '/account/disabled')
})

test('canonical account paths preserve every protected destination', () => {
  assert.equal(accountRouteForDestination('student'), '/student')
  assert.equal(accountRouteForDestination('teacher'), '/teacher')
  assert.equal(accountRouteForDestination('administrator'), '/admin')
  assert.equal(accountRouteForDestination('administrator-mfa'), '/admin')
  assert.equal(accountRouteForDestination('teacher-pending'), '/teacher/pending')
  assert.equal(accountRouteForDestination('teacher-rejected'), '/teacher/pending')
  assert.equal(accountRouteForDestination('disabled'), '/account/disabled')
  assert.equal(accountRouteForDestination('access-denied'), '/access-denied')
})
