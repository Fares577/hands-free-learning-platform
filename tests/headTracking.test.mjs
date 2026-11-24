import assert from 'node:assert/strict'
import { readFile, unlink, writeFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, resolve } from 'node:path'
import { after, test } from 'node:test'
import ts from 'typescript'

const testDirectory = dirname(fileURLToPath(import.meta.url))
const sourcePath = resolve(testDirectory, '../src/headTracking/headTracking.ts')
const generatedModule = resolve(testDirectory, `.headTracking-${process.pid}.mjs`)
const source = await readFile(sourcePath, 'utf8')
await writeFile(generatedModule, ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }), 'utf8')
const tracking = await import(pathToFileURL(generatedModule).href)
after(async () => unlink(generatedModule).catch(() => {}))

const neutral = { x: 0.5, y: 0.5, width: 0.4, height: 0.5 }
const pose = (x, y) => ({ ...neutral, x, y })

test('movement classifier honors the neutral zone and identifies four directions', () => {
  const { classifyHeadMovement } = tracking
  assert.equal(classifyHeadMovement(pose(0.49, 0.51), neutral, 5), 'neutral')
  assert.equal(classifyHeadMovement(pose(0.42, 0.5), neutral, 3), 'left')
  assert.equal(classifyHeadMovement(pose(0.58, 0.5), neutral, 3), 'right')
  assert.equal(classifyHeadMovement(pose(0.5, 0.38), neutral, 3), 'up')
  assert.equal(classifyHeadMovement(pose(0.5, 0.62), neutral, 3), 'down')
})

test('sensitivity changes the movement threshold in a bounded range', () => {
  const { classifyHeadMovement, movementThreshold } = tracking
  assert.ok(movementThreshold(1) > movementThreshold(5))
  assert.equal(classifyHeadMovement(pose(0.44, 0.5), neutral, 1), 'neutral')
  assert.equal(classifyHeadMovement(pose(0.44, 0.5), neutral, 5), 'left')
  assert.equal(movementThreshold(0), movementThreshold(1))
  assert.equal(movementThreshold(99), movementThreshold(5))
})

test('five-frame smoothing suppresses a brief movement and gates a stable direction', () => {
  const smoother = new tracking.HeadMotionSmoother()
  assert.equal(smoother.update(pose(0.25, 0.5), neutral, 3), 'neutral')
  assert.equal(smoother.update(neutral, neutral, 3), 'neutral')
  let direction = 'neutral'
  for (let index = 0; index < 5; index += 1) direction = smoother.update(pose(0.38, 0.5), neutral, 3)
  assert.equal(direction, 'left')
})

test('calibration stores neutral pose and arms confirmation after the dwell period', () => {
  const session = new tracking.HeadNavigationSession()
  assert.equal(session.isCalibrated, false)
  session.setFaceStable(true)
  session.observeDirection('neutral', 0)
  assert.equal(session.updateDwell(3000).destination, null)
  const calibration = { ...neutral }
  session.calibrate(calibration)
  calibration.x = 0.9
  assert.equal(session.neutral.x, neutral.x)
  session.setFaceStable(true)
  session.observeDirection('neutral', 100)
  assert.equal(session.needsNeutralPosition, false)
  assert.equal(session.updateDwell(1699).destination, null)
  assert.deepEqual(session.updateDwell(1700), { progress: 1, destination: null })
  assert.equal(session.observeDirection('down', 1701), 'home')
})

test('tracking loss pauses dwell and requires stable face plus neutral before resuming', () => {
  const session = new tracking.HeadNavigationSession()
  session.calibrate(neutral)
  session.setFaceStable(true)
  session.observeDirection('neutral', 0)
  assert.ok(session.updateDwell(500).progress > 0)
  session.setFaceStable(false)
  assert.deepEqual(session.updateDwell(5000), { progress: 0, destination: null })
  session.setFaceStable(true)
  session.observeDirection('right', 5100)
  assert.equal(session.focusedDestination, 'home')
  assert.equal(session.needsNeutralPosition, true)
  session.observeDirection('neutral', 5200)
  session.observeDirection('right', 5300)
  assert.equal(session.focusedDestination, 'courses')
})

test('dwell arms a down confirmation and focus gestures move right and left one step', () => {
  const session = new tracking.HeadNavigationSession()
  session.calibrate(neutral)
  session.setFaceStable(true)
  session.observeDirection('neutral', 0)
  assert.deepEqual(session.updateDwell(1600), { progress: 1, destination: null })
  assert.equal(session.observeDirection('down', 1601), 'home')
  assert.deepEqual(session.updateDwell(5000), { progress: 0, destination: null })
  session.setDwellDuration(2000)
  assert.deepEqual(session.updateDwell(6000), { progress: 0, destination: null })
  session.observeDirection('neutral', 6100)
  session.observeDirection('right', 6200)
  assert.equal(session.focusedDestination, 'courses')
  session.observeDirection('neutral', 6300)
  session.observeDirection('right', 6400)
  assert.equal(session.focusedDestination, 'schedule')
  session.observeDirection('neutral', 6500)
  session.observeDirection('left', 6600)
  assert.equal(session.focusedDestination, 'courses')
  session.observeDirection('neutral', 6700)
  session.observeDirection('up', 6800)
  assert.equal(session.focusedDestination, 'courses', 'up is not a navigation command')
})

test('same focused destination cannot be confirmed repeatedly without moving focus', () => {
  const session = new tracking.HeadNavigationSession()
  session.calibrate(neutral)
  session.setFaceStable(true)
  session.observeDirection('neutral', 0)
  assert.equal(session.updateDwell(1600).progress, 1)
  assert.equal(session.observeDirection('down', 1601), 'home')
  session.observeDirection('neutral', 1602)
  assert.equal(session.updateDwell(4000).progress, 0)
  assert.equal(session.observeDirection('down', 4001), null)
})

test('cancel clears the pending dwell while preserving the focused destination', () => {
  const session = new tracking.HeadNavigationSession()
  session.calibrate(neutral)
  session.setFaceStable(true)
  session.observeDirection('neutral', 0)
  session.observeDirection('right', 100)
  assert.equal(session.focusedDestination, 'courses')
  assert.equal(session.cancelPendingSelection(200), true)
  assert.equal(session.focusedDestination, 'courses')
  assert.deepEqual(session.updateDwell(3000), { progress: 0, destination: null })
})

test('landmark bounds and head tracking destinations are mapped safely', () => {
  const { faceLandmarksToPose, HEAD_TRACKING_DESTINATIONS, HEAD_DESTINATION_PAGES } = tracking
  assert.equal(faceLandmarksToPose([]), null)
  const derivedPose = faceLandmarksToPose([{ x: 0.2, y: 0.3 }, { x: 0.8, y: 0.7 }])
  assert.equal(derivedPose.x, 0.5)
  assert.equal(derivedPose.y, 0.5)
  assert.ok(Math.abs(derivedPose.width - 0.6) < Number.EPSILON)
  assert.ok(Math.abs(derivedPose.height - 0.4) < Number.EPSILON)
  assert.deepEqual(HEAD_TRACKING_DESTINATIONS.map((destination) => HEAD_DESTINATION_PAGES[destination]), [
    'home', 'courses', 'schedule', 'progress', 'control-center',
  ])
})

test('page-wide element navigation steps through dynamic targets and activates once after dwell', () => {
  const navigator = new tracking.HeadElementNavigator()
  navigator.setTargets(['start', 'course-card', 'next'], 0)
  navigator.setDwellDuration(1000)
  navigator.setFaceStable(true)
  navigator.calibrate(neutral)
  navigator.observeDirection('neutral', 10)
  assert.equal(navigator.observeDirection('right', 20), null)
  assert.equal(navigator.focusedTargetId, 'course-card')
  navigator.observeDirection('neutral', 30)
  assert.ok(navigator.updateDwell(1029).progress > 0.99)
  assert.equal(navigator.observeDirection('down', 1030), 'course-card')
  assert.equal(navigator.observeDirection('down', 1040), null)
})

test('upward movement cannot confirm and another action needs neutral reset', () => {
  const navigator = new tracking.HeadElementNavigator()
  navigator.setTargets(['first', 'second'], 0)
  navigator.setDwellDuration(1000)
  navigator.setFaceStable(true)
  navigator.calibrate(neutral)
  navigator.observeDirection('neutral', 10)
  navigator.observeDirection('right', 20)
  navigator.observeDirection('neutral', 30)
  navigator.updateDwell(1030)
  assert.equal(navigator.observeDirection('up', 1040), null)
  assert.equal(navigator.observeDirection('down', 1050), null, 'up must be followed by neutral before another gesture')
  navigator.observeDirection('neutral', 1060)
  assert.equal(navigator.observeDirection('down', 1061), 'second')
  assert.equal(navigator.observeDirection('down', 1062), null)
})

test('page-wide navigation pauses on face loss and rearms only after stable neutral', () => {
  const navigator = new tracking.HeadElementNavigator()
  navigator.setTargets(['first', 'second'], 0)
  navigator.setFaceStable(true)
  navigator.calibrate(neutral)
  navigator.observeDirection('neutral', 10)
  navigator.observeDirection('right', 20)
  navigator.observeDirection('neutral', 30)
  assert.ok(navigator.updateDwell(500).progress > 0)
  navigator.setFaceStable(false)
  assert.equal(navigator.updateDwell(3000).progress, 0)
  navigator.setFaceStable(true)
  assert.equal(navigator.observeDirection('down', 3050), null, 'face loss clears pending confirmation until neutral returns')
  navigator.observeDirection('right', 3100)
  assert.equal(navigator.focusedTargetId, 'second')
  navigator.observeDirection('neutral', 3200)
  assert.ok(navigator.updateDwell(5000).progress > 0)
})

test('manual focus, cancellation, and dynamic target replacement retain safe focus behavior', () => {
  const navigator = new tracking.HeadElementNavigator()
  navigator.setTargets(['first', 'second'], 0)
  navigator.setManualFocus('second')
  assert.equal(navigator.focusedTargetId, 'second')
  navigator.setFaceStable(true)
  navigator.calibrate(neutral)
  navigator.observeDirection('neutral', 10)
  assert.equal(navigator.cancelPending(20), true)
  assert.equal(navigator.focusedTargetId, 'second')
  navigator.setTargets(['third', 'fourth'], 30)
  assert.equal(navigator.focusedTargetId, 'third')
  navigator.resetFocus()
  assert.equal(navigator.focusedTargetId, 'third')
})

test('hiding the document releases camera, frame, model, and video resources without restarting on return', () => {
  let visibilityState = 'visible'
  const listeners = new Set()
  const documentRef = {
    get visibilityState() { return visibilityState },
    addEventListener: (_type, listener) => listeners.add(listener),
    removeEventListener: (_type, listener) => listeners.delete(listener),
  }
  let trackStops = 0
  let modelCloses = 0
  let canceledFrames = 0
  let stopCallbacks = 0
  const refs = {
    stream: { current: { getTracks: () => [{ stop: () => { trackStops += 1 } }, { stop: () => { trackStops += 1 } }] } },
    landmarker: { current: { close: () => { modelCloses += 1 } } },
    animationFrame: { current: 17 },
    video: { current: { srcObject: { active: true } } },
  }
  const stop = () => tracking.releaseHeadTrackingResources(refs, () => { canceledFrames += 1 })
  const unbind = tracking.stopHeadTrackingWhenHidden(documentRef, () => { stopCallbacks += 1; stop() })

  visibilityState = 'hidden'
  listeners.forEach((listener) => listener())
  assert.equal(trackStops, 2)
  assert.equal(modelCloses, 1)
  assert.equal(canceledFrames, 1)
  assert.equal(refs.video.current.srcObject, null)

  visibilityState = 'visible'
  listeners.forEach((listener) => listener())
  assert.equal(stopCallbacks, 1, 'visibility return must not start or stop a camera again')
  unbind()
  visibilityState = 'hidden'
  listeners.forEach((listener) => listener())
  assert.equal(stopCallbacks, 1, 'a removed visibility listener must stay inactive')
})

test('resource release is idempotent and continues after an individual cleanup failure', () => {
  let secondTrackStopped = false
  let videoDetached = false
  let canceledFrames = 0
  const refs = {
    stream: { current: { getTracks: () => [
      { stop: () => { throw new Error('track unavailable') } },
      { stop: () => { secondTrackStopped = true } },
    ] } },
    landmarker: { current: { close: () => { throw new Error('model already closed') } } },
    animationFrame: { current: 23 },
    video: { current: { set srcObject(value) { videoDetached = value === null } } },
  }
  const cancel = () => { canceledFrames += 1 }

  assert.doesNotThrow(() => tracking.releaseHeadTrackingResources(refs, cancel))
  assert.doesNotThrow(() => tracking.releaseHeadTrackingResources(refs, cancel))
  assert.equal(secondTrackStopped, true)
  assert.equal(videoDetached, true)
  assert.equal(canceledFrames, 1)
  assert.equal(refs.stream.current, null)
  assert.equal(refs.landmarker.current, null)
  assert.equal(refs.animationFrame.current, null)
})

test('resource release closes the camera after model initialization fails', () => {
  let trackStopped = false
  let detached = false
  const refs = {
    stream: { current: { getTracks: () => [{ stop: () => { trackStopped = true } }] } },
    landmarker: { current: null },
    animationFrame: { current: null },
    video: { current: { set srcObject(value) { detached = value === null } } },
  }
  tracking.releaseHeadTrackingResources(refs, () => {})
  assert.equal(trackStopped, true)
  assert.equal(detached, true)
})
