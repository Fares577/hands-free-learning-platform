import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const authSource = await readFile(new URL('../src/auth/AuthApp.tsx', import.meta.url), 'utf8')
const demoSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
const voiceSource = await readFile(new URL('../src/VoiceControl.tsx', import.meta.url), 'utf8')
const providerSource = await readFile(new URL('../src/assistive/AssistiveControlProvider.tsx', import.meta.url), 'utf8')
const registrySource = await readFile(new URL('../src/assistive/roleActions.ts', import.meta.url), 'utf8')
const dictationSource = await readFile(new URL('../src/education/AssessmentDictation.tsx', import.meta.url), 'utf8')
const assessmentScreenSource = await readFile(new URL('../src/education/StudentAssessmentsScreen.tsx', import.meta.url), 'utf8')
const studentCoursesSource = await readFile(new URL('../src/education/StudentCoursesScreen.tsx', import.meta.url), 'utf8')
const studentLessonsSource = await readFile(new URL('../src/education/StudentCourseLessonsScreen.tsx', import.meta.url), 'utf8')

test('production role workspaces share the authenticated shell and persistent voice dock', () => {
  assert.equal((authSource.match(/<AppShell snapshot=/g) ?? []).length, 3)
  assert.match(authSource, /<WorkspaceVoiceControl emergencyStopVersion=\{emergencyStopVersion\}\s*\/>/)
  assert.match(authSource, /destination === 'student'[\s\S]*?role="student"[\s\S]*?<StudentCoursesScreen\s*\/>/)
  assert.match(authSource, /destination === 'teacher'[\s\S]*?role="teacher"[\s\S]*?<TeacherDashboard\s*\/>/)
  assert.match(authSource, /mfaGate === 'ready'[\s\S]*?role="administrator"[\s\S]*?<AdminReviewDashboard\s*\/>/)
  assert.match(authSource, /onClick=\{onEmergencyStop\}>إيقاف طارئ/)
  assert.match(authSource, /setEmergencyStopVersion\(\(version\) => version \+ 1\)/)
  for (const label of ['مقرراتي', 'اختباراتي', 'صفوفي', 'الكورسات', 'المحتوى', 'الاختبارات', 'الفصول', 'طلبات المعلمين', 'مراجعة المقررات']) {
    assert.ok(authSource.includes(`label: '${label}'`), `Expected AppShell navigation label: ${label}`)
  }
  assert.match(authSource, /focus-workspace-section`/)
})

test('workspace voice requests go through the current role action registry and context dispatcher', () => {
  assert.match(authSource, /assistive\.dispatchVoiceIntent\(intent,[\s\S]*?matchedPhrase: phrase/)
  assert.match(providerSource, /registry\.list\(\)\.filter\(\(action\) => action\.commandIntent === intent\)/)
  assert.match(providerSource, /dispatcher\.dispatch\(\{ actionId: matchingActions\[0\]\.id, source: 'voice'/)
  assert.match(registrySource, /pages: \[`\$\{role\}\.workspace`\]/)
  assert.match(authSource, /id="workspace-voice-panel" className="assistive-voice-workspace-panel" hidden=\{!expanded\}/)
  assert.match(authSource, /onNavigationSuccess=\{\(\) => \{ pageActions\.stopForNavigation\(\); setExpanded\(false\) \}\}/)
  assert.match(authSource, /visible=\{expanded\}/)
})

test('the role registries do not define production approval, publish, delete, or exam submit actions', () => {
  for (const forbidden of ['approve', 'reject', 'publish', 'delete', 'submit-exam']) assert.equal(registrySource.includes(`id: '${forbidden}`), false)
})

test('the microphone is opt-in and recognition is aborted when the voice panel unmounts', () => {
  assert.match(voiceSource, /const enabledRef = useRef\(false\)/)
  assert.match(voiceSource, /const enableVoiceControl = \(\) =>/)
  assert.match(voiceSource, /onClick=\{enabled \? disableVoiceControl : enableVoiceControl\}/)
  assert.match(voiceSource, /return \(\) => \{[\s\S]*?recognition\.abort\(\)/)
  assert.match(authSource, /onClick=\{\(\) => setExpanded\(\(open\) => !open\)\}/)
  assert.doesNotMatch(voiceSource, /localStorage|sessionStorage|indexedDB/i)
  assert.match(voiceSource, /recognitionRef\.current = null[\s\S]*?recognition\.stop\(\)/)
})

test('successful navigation hides the VoiceControl view without unmounting or stopping its recognizer', () => {
  assert.match(voiceSource, /hidden=\{!visible\}/)
  assert.match(voiceSource, /execution\.status === 'executed'[\s\S]*?onNavigationSuccessRef\.current\?\.\(\)/)
  assert.match(demoSource, /<VoiceControl visible=\{voiceTesterOpen\}/)
  assert.match(demoSource, /onNavigationSuccess=\{\(\) => setVoiceTesterOpen\(false\)\}/)
  assert.doesNotMatch(demoSource, /voiceTesterOpen && <VoiceControl/)
})

test('AppShell emergency stop disables head tracking and prevents late voice results', () => {
  assert.match(authSource, /headTrackingStopRef\.current\?\.\(\)/)
  assert.match(authSource, /voiceInput\.setActive\(false\)[\s\S]*?headInput\.setActive\(false\)[\s\S]*?setEmergencyStopVersion/)
  assert.match(voiceSource, /emergencyVersionRef\.current = emergencyStopVersion[\s\S]*?disableVoiceControl\(\)/)
  assert.match(voiceSource, /recognitionRef\.current !== recognition \|\| !enabledRef\.current/)
  assert.match(voiceSource, /onEmergencyStop && <button[^>]*className="voice-emergency-stop" onClick=\{onEmergencyStop\}/)
  assert.match(demoSource, /emergencyStopVersion=\{emergencyStopVersion\} onEmergencyStop=\{emergencyStop\}/)
})

test('production emergency stop reaches the active dictation Recognition instance', () => {
  assert.match(authSource, /assistive\.input\('dictation'\)\.setActive\(false\)/)
  assert.match(providerSource, /source === 'dictation' && !active[\s\S]*?assistive-dictation-stop/)
  assert.match(assessmentScreenSource, /<AssessmentDictation[\s\S]*?active=\{assistive\.state\.activeSources\.includes\('dictation'\)\}/)
  assert.match(dictationSource, /addEventListener\('assistive-dictation-stop', handleEmergencyStop\)/)
  assert.match(dictationSource, /handleEmergencyStop = \(\) => session\.setEnabled\(false\)/)
  assert.match(dictationSource, /useEffect\(\(\) => \(\) => session\.dispose\(\)/)
})

test('production registers scoped scrolling and dictation actions through the role registry', () => {
  assert.match(authSource, /'scroll-top', 'scroll-bottom'/)
  assert.match(authSource, /'start-dictation', 'stop-dictation'/)
  assert.match(registrySource, /intent: 'start-dictation'/)
  assert.match(registrySource, /intent: 'stop-dictation'/)
  assert.match(voiceSource, /interpretation\.intent !== 'scroll-top' && interpretation\.intent !== 'scroll-bottom'/)
})

test('student course and lesson commands have role-scoped definitions and real production handlers', () => {
  for (const [intent, handler] of [
    ['open-first-course', 'student.open-first-course'], ['open-second-course', 'student.open-second-course'],
    ['open-third-course', 'student.open-third-course'], ['back-to-courses', 'student.back-to-courses'],
    ['open-first-lesson', 'student.open-first-lesson'], ['next-lesson', 'student.next-lesson'],
    ['previous-lesson', 'student.previous-lesson'], ['request-finish-lesson', 'student.request-finish-lesson'],
    ['confirm-finish-lesson', 'student.confirm-finish-lesson'],
  ]) {
    assert.match(registrySource, new RegExp(`id: '${handler}', commandIntent: '${intent}'`))
    const screen = intent.includes('course') || intent === 'back-to-courses' ? studentCoursesSource : studentLessonsSource
    const isIndexedCourse = intent === 'open-first-course' || intent === 'open-second-course' || intent === 'open-third-course'
    assert.ok(isIndexedCourse ? screen.includes('`student.open-${') : screen.includes(`'${handler}'`), `Expected production handler registration for ${intent}`)
  }
  assert.match(studentCoursesSource, /itemAtPosition\(displayedCoursesRef\.current, position\)/)
  assert.match(studentLessonsSource, /itemAtPosition\(lessons, 1\)/)
  assert.match(studentLessonsSource, /adjacentItem\(lessons, selectedLesson\.id, -1\)/)
  assert.match(studentLessonsSource, /adjacentItem\(lessons, selectedLesson\.id, 1\)/)
  assert.match(studentLessonsSource, /completeStudentLesson\(course\.id, lesson\.id\)/)
  assert.match(studentLessonsSource, /confirmLessonId === selectedLesson\.id[\s\S]*?student\.confirm-finish-lesson/)
  assert.match(studentLessonsSource, /student\.cancel-submit-exam[\s\S]*?setConfirmLessonId\(null\)/)
  assert.match(studentCoursesSource, /displayedCourses\.length < position/) // unavailable positions are not registered or announced
  assert.match(studentLessonsSource, /if \(previous\)/)
  assert.match(studentLessonsSource, /if \(next\)/)
})

test('help and available commands are dispatched only through active role handlers', () => {
  for (const role of ['student', 'teacher', 'administrator']) {
    assert.match(registrySource, new RegExp(`id: \\\`\\$\\{role\\}\\.help\\\`, commandIntent: 'help'`))
    assert.match(registrySource, new RegExp(`id: \\\`\\$\\{role\\}\\.available-commands\\\`, commandIntent: 'available-commands'`))
  }
  assert.match(authSource, /registerHandler\(`\$\{role\}\.help`/)
  assert.match(authSource, /registerHandler\(`\$\{role\}\.available-commands`/)
  assert.match(authSource, /COMMAND_REGISTRY\.filter\(\(\{ intent \}\) => available\.has\(intent\)\)/)
  assert.match(providerSource, /action\.sources\.includes\('voice'\) && runtime\.handlers\.has\(action\.id\)/)
})

test('generic production commands exist only when connected to a real role workflow', () => {
  assert.match(registrySource, /id: `\$\{role\}\.home`, commandIntent: 'home'/)
  assert.match(registrySource, /id: 'student\.open-progress', commandIntent: 'progress'/)
  assert.doesNotMatch(registrySource, /commandIntent: 'schedule'/)
  assert.doesNotMatch(registrySource, /commandIntent: 'control-center'/)
  assert.match(authSource, /role === 'student' \? 'student\.open-courses'[\s\S]*?role === 'teacher' \? 'teacher\.open-courses' : 'administrator\.open-course-reviews'/)
  assert.match(authSource, /if \(!landingActionAvailable\) return/)
  assert.match(studentCoursesSource, /registerAssistiveHandler\('student\.open-progress'/)
  assert.match(studentCoursesSource, /data-student-progress-summary/)
  assert.match(providerSource, /matchingActions\.length !== 1/)
})

test('SpeechRecognition resets permissions and rejects overlapping or stale result sessions', () => {
  assert.match(voiceSource, /recognitionRef\.current\) return/)
  assert.match(voiceSource, /recognitionRef\.current !== recognition \|\| !enabledRef\.current/)
  assert.match(voiceSource, /commandGuardRef\.current\.shouldExecute\(interpretation\.intent, interpretation\.matchedPhrase, Date\.now\(\)\)/)
  assert.match(voiceSource, /event\.error === 'not-allowed' \|\| event\.error === 'service-not-allowed'/)
  assert.match(voiceSource, /startError === 'NotAllowedError' \|\| startError === 'SecurityError'/)
  assert.match(voiceSource, /startError === 'NotSupportedError'/)
  assert.match(voiceSource, /onInputActiveChangeRef\.current\?\.\(false\)/)
  assert.match(voiceSource, /recognition\.onend = \(\) =>[\s\S]*?scheduleRestartRef\.current\(\)/)
  assert.match(authSource, /inputBlocked=\{dictationActive\}/)
})
