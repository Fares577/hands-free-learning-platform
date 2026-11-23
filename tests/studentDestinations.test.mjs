import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (path) => readFileSync(new URL(path, `file://${root.replaceAll('\\', '/')}/`), 'utf8')
const shell = read('src/auth/AuthApp.tsx')
const courses = read('src/education/StudentCoursesScreen.tsx')
const assessments = read('src/education/StudentAssessmentsScreen.tsx')
const provider = read('src/data/studentCoursesProvider.ts')
const actions = read('src/assistive/roleActions.ts')
const styles = read('src/education/StudentExperience.css')

test('student AppShell navigation maps all three destinations to existing registered role actions', () => {
  assert.match(shell, /id: 'courses', label: 'مقرراتي', actionId: 'student\.open-courses'/)
  assert.match(shell, /id: 'assessments', label: 'اختباراتي', actionId: 'student\.open-assessments'/)
  assert.match(shell, /id: 'classes', label: 'صفوفي', actionId: 'student\.open-invitations'/)
  assert.match(courses, /setDestination\('courses'\)/)
  assert.match(courses, /setDestination\('assessments'\)/)
  assert.match(courses, /setDestination\('classes'\)/)
  for (const intent of ['courses', 'open-exams', 'open-invitations']) assert.ok(actions.includes(`commandIntent: '${intent}'`))
})

test('course cards expose Arabic content, completion progress, ordered continuation, and one primary action', () => {
  assert.match(courses, /loadStudentCourseProgress/)
  assert.match(courses, /courseProgress\[course\.id\]\?\.nextLessonId \? 'متابعة الدرس' : 'فتح المقرر'/)
  assert.match(courses, /<progress max=\{100\} value=\{percent\}/)
  assert.match(provider, /completedLessons,\s*percent:/)
  assert.match(provider, /nextLessonId: nextLesson\?\.id/)
  assert.match(styles, /student-auth-workspace \{ font-size: 18px/)
})

test('classes are a separate destination with a left-to-right join code and invitation decisions', () => {
  assert.match(courses, /aria-labelledby="student-classes-title"/)
  assert.match(courses, /<h1 id="student-classes-title">صفوفي<\/h1>/)
  assert.match(courses, /id="class-join-code" dir="ltr"/)
  assert.match(courses, />قبول<\/button>/)
  assert.match(courses, />رفض<\/button>/)
  assert.match(provider, /\.eq\('status', 'pending'\)\.order\('created_at', \{ ascending: false \}\)/)
})

test('assessment list keeps published attempt actions and the single-question inline submit confirmation', () => {
  assert.match(provider, /\.eq\('status', 'published'\)/)
  assert.match(assessments, /'استكمال' : assessment\.latestAttempt\?\.status === 'submitted' \? 'فتح التفاصيل' : 'عرض التعليمات'/)
  assert.match(assessments, /detail\.questions\[currentIndex\]/)
  assert.match(assessments, /assessment-submit-confirmation-title/)
  assert.match(assessments, /onClick=\{requestSubmitConfirmation\}/)
  assert.doesNotMatch(assessments, /window\.confirm/)
  for (const intent of ['next-question', 'previous-question', 'answer-first', 'request-submit-exam', 'confirm-submit-exam']) assert.ok(actions.includes(`commandIntent: '${intent}'`))
})
