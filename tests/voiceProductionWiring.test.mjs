import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const authSource = await readFile(new URL('../src/auth/AuthApp.tsx', import.meta.url), 'utf8')
const voiceSource = await readFile(new URL('../src/VoiceControl.tsx', import.meta.url), 'utf8')
const providerSource = await readFile(new URL('../src/assistive/AssistiveControlProvider.tsx', import.meta.url), 'utf8')
const registrySource = await readFile(new URL('../src/assistive/roleActions.ts', import.meta.url), 'utf8')

test('production voice UI appears only in student, approved teacher, and AAL2 administrator workspaces', () => {
  assert.equal((authSource.match(/<WorkspaceVoiceControl\s*\/>/g) ?? []).length, 3)
  assert.match(authSource, /destination === 'student'[\s\S]*?<WorkspaceVoiceControl\s*\/>[\s\S]*?<StudentCoursesScreen\s*\/>/)
  assert.match(authSource, /destination === 'teacher'[\s\S]*?role="teacher"[\s\S]*?<WorkspaceVoiceControl\s*\/>[\s\S]*?<TeacherDashboard\s*\/>/)
  assert.match(authSource, /mfaGate === 'ready'[\s\S]*?role="administrator"[\s\S]*?<WorkspaceVoiceControl\s*\/>[\s\S]*?<AdminReviewDashboard\s*\/>/)
})

test('workspace voice requests go through the current role action registry and context dispatcher', () => {
  assert.match(authSource, /assistive\.dispatchVoiceIntent\(intent,[\s\S]*?matchedPhrase: phrase/)
  assert.match(providerSource, /registry\.list\(\)\.filter\(\(action\) => action\.commandIntent === intent\)/)
  assert.match(providerSource, /dispatcher\.dispatch\(\{ actionId: matchingActions\[0\]\.id, source: 'voice'/)
  assert.match(registrySource, /pages: \[`\$\{role\}\.workspace`\]/)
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
})
