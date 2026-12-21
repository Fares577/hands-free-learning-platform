import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const authSource = await readFile(new URL('../src/auth/AuthApp.tsx', import.meta.url), 'utf8')
const trackerSource = await readFile(new URL('../src/HeadTrackingTester.tsx', import.meta.url), 'utf8')

test('authenticated head tracking is opt-in and activates through the head adapter', () => {
  assert.match(authSource, /const \[headTrackingExpanded, setHeadTrackingExpanded\] = useState\(false\)/)
  assert.match(authSource, /<LazyFeatureBoundary errorFallback=\{<div role="alert">[\s\S]*?إغلاق اللوحة[\s\S]*?<Suspense fallback=\{<p role="status" aria-live="polite">جارٍ تحميل أداة تتبّع الرأس/)
  assert.match(authSource, /<HeadTrackingControl[\s\S]*?workspaceMode[\s\S]*?targetScopeSelector="#app-shell-navigation, #app-shell-workspace"/)
  assert.match(authSource, /targetScopeSelector="#app-shell-navigation, #app-shell-workspace"/)
  assert.match(authSource, /headInput\.invoke\(`\$\{role\}\.activate-visible-target`, eventId, \{ target \}\)/)
  assert.match(trackerSource, /onClick=\{startCamera\} disabled=\{cameraStatus === 'requesting' \|\| cameraStatus === 'active'\}/)
  assert.match(trackerSource, /if \(!targetScopeSelector && !element\.dataset\.assistivePage && !element\.dataset\.headTarget\) return false/)
})

test('emergency stop releases tracking immediately and clears pending navigation', () => {
  assert.match(authSource, /headTrackingStopRef\.current\?\.\(\)/)
  assert.match(trackerSource, /navigatorRef\.current\.reset\(\)/)
  assert.match(trackerSource, /onInputActiveChangeRef\.current\?\.\(false\)/)
  assert.match(trackerSource, /releaseHeadTrackingResources\(\{ stream: streamRef, landmarker: landmarkerRef, animationFrame: animationFrameRef, video: videoRef \}, cancelAnimationFrame\)/)
})

test('head target scans preserve DOM order and skip hidden, disabled, or inert controls', () => {
  assert.match(trackerSource, /roots\.flatMap\(\(root\) => \[\.\.\.root\.querySelectorAll<HTMLElement>\(selector\)\]\)/)
  assert.match(trackerSource, /element\.matches\(':disabled, \[aria-disabled="true"\]'\)/)
  assert.match(trackerSource, /element\.closest\('\[hidden\], \[aria-hidden="true"\], \[inert\], \[aria-disabled="true"\]'\)/)
  assert.match(trackerSource, /rect\.bottom <= 0 \|\| rect\.top >= window\.innerHeight/)
  assert.match(trackerSource, /document\.elementFromPoint\(rect\.left \+ rect\.width \/ 2, rect\.top \+ rect\.height \/ 2\)/)
})
