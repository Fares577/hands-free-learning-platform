import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveAccountDestination } from '../src/auth/authRouting.ts'

test('student access requires the student role from the account snapshot', () => {
  assert.equal(resolveAccountDestination(['student'], null, false), 'student')
  assert.equal(resolveAccountDestination([], null, false), 'access-denied')
})

test('teacher application states do not grant approved teacher access', () => {
  assert.equal(resolveAccountDestination(['student'], 'pending', false), 'teacher-pending')
  assert.equal(resolveAccountDestination(['student'], 'rejected', false), 'teacher-rejected')
  assert.equal(resolveAccountDestination(['teacher'], 'pending', false), 'teacher')
})

test('administrator role always requires AAL2 before administrative access', () => {
  assert.equal(resolveAccountDestination(['administrator'], null, false), 'administrator-mfa')
  assert.equal(resolveAccountDestination(['administrator'], null, true), 'administrator')
  assert.equal(resolveAccountDestination(['student', 'administrator'], null, false), 'administrator-mfa')
})