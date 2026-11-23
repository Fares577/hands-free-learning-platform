export type HeadDirection = 'neutral' | 'left' | 'right' | 'up' | 'down'
export type HeadPose = { x: number; y: number; width: number; height: number }
export type HeadDestination = 'home' | 'courses' | 'schedule' | 'progress' | 'control-center'

type ResourceRef<T> = { current: T }
export type HeadTrackingResourceRefs = {
  stream: ResourceRef<{ getTracks: () => Array<{ stop: () => void }> } | null>
  landmarker: ResourceRef<{ close: () => void } | null>
  animationFrame: ResourceRef<number | null>
  video: ResourceRef<{ srcObject: unknown } | null>
}

/** Releases camera and vision resources once, even when a cleanup action is repeated. */
export function releaseHeadTrackingResources(
  refs: HeadTrackingResourceRefs,
  cancelFrame: (frame: number) => void,
) {
  const frame = refs.animationFrame.current
  refs.animationFrame.current = null
  const stream = refs.stream.current
  refs.stream.current = null
  const landmarker = refs.landmarker.current
  refs.landmarker.current = null
  const video = refs.video.current

  if (frame !== null) {
    try { cancelFrame(frame) } catch { /* Continue releasing the remaining resources. */ }
  }
  let tracks: Array<{ stop: () => void }> = []
  try { tracks = stream?.getTracks() ?? [] } catch { /* Release the model and video even if the stream is unavailable. */ }
  for (const track of tracks) {
    try { track.stop() } catch { /* A failed track must not prevent other tracks from stopping. */ }
  }
  try { landmarker?.close() } catch { /* A failed model close must not keep the camera active. */ }
  try { if (video) video.srcObject = null } catch { /* The video element may already be detached. */ }
}

type VisibilityDocument = {
  visibilityState: string
  addEventListener: (type: 'visibilitychange', listener: () => void) => void
  removeEventListener: (type: 'visibilitychange', listener: () => void) => void
}

/** Stops an active session when hidden. Returning to the page never starts it again. */
export function stopHeadTrackingWhenHidden(documentRef: VisibilityDocument, stop: () => void) {
  const handleVisibilityChange = () => {
    if (documentRef.visibilityState === 'hidden') stop()
  }
  documentRef.addEventListener('visibilitychange', handleVisibilityChange)
  return () => documentRef.removeEventListener('visibilitychange', handleVisibilityChange)
}

const MIN_SENSITIVITY = 1
const MAX_SENSITIVITY = 5
const SMOOTHING_FRAMES = 5
const STABLE_FRAMES = 3

export const HEAD_TRACKING_DESTINATIONS: readonly HeadDestination[] = [
  'home', 'courses', 'schedule', 'progress', 'control-center',
]

export const HEAD_DESTINATION_PAGES: Record<HeadDestination, HeadDestination> = {
  home: 'home',
  courses: 'courses',
  schedule: 'schedule',
  progress: 'progress',
  'control-center': 'control-center',
}

export function faceLandmarksToPose(landmarks: readonly { x: number; y: number }[]): HeadPose | null {
  if (landmarks.length === 0) return null
  const xs = landmarks.map(({ x }) => x)
  const ys = landmarks.map(({ y }) => y)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const width = maxX - minX
  const height = maxY - minY
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, width, height }
}

export function movementThreshold(sensitivity: number) {
  const value = Math.min(MAX_SENSITIVITY, Math.max(MIN_SENSITIVITY, sensitivity))
  return 0.24 - (value - MIN_SENSITIVITY) * 0.035
}

export function classifyHeadMovement(pose: HeadPose, neutral: HeadPose, sensitivity: number): HeadDirection {
  const horizontal = (neutral.x - pose.x) / neutral.width
  const vertical = (pose.y - neutral.y) / neutral.height
  const threshold = movementThreshold(sensitivity)
  if (Math.abs(horizontal) < threshold && Math.abs(vertical) < threshold) return 'neutral'
  if (Math.abs(horizontal) >= Math.abs(vertical)) return horizontal > 0 ? 'left' : 'right'
  return vertical > 0 ? 'down' : 'up'
}

/** A short rolling mean plus a three-frame direction gate filters brief landmark jitter. */
export class HeadMotionSmoother {
  private samples: HeadPose[] = []
  private candidate: HeadDirection = 'neutral'
  private candidateFrames = 0
  private stableDirection: HeadDirection = 'neutral'

  reset() {
    this.samples = []
    this.candidate = 'neutral'
    this.candidateFrames = 0
    this.stableDirection = 'neutral'
  }

  update(pose: HeadPose, neutral: HeadPose, sensitivity: number): HeadDirection {
    this.samples.push(pose)
    if (this.samples.length > SMOOTHING_FRAMES) this.samples.shift()
    const smoothed = this.samples.reduce((result, sample) => ({
      x: result.x + sample.x / this.samples.length,
      y: result.y + sample.y / this.samples.length,
      width: result.width + sample.width / this.samples.length,
      height: result.height + sample.height / this.samples.length,
    }), { x: 0, y: 0, width: 0, height: 0 })
    const direction = classifyHeadMovement(smoothed, neutral, sensitivity)
    if (direction === this.candidate) this.candidateFrames += 1
    else {
      this.candidate = direction
      this.candidateFrames = 1
    }
    if (this.candidateFrames >= STABLE_FRAMES) this.stableDirection = direction
    return this.stableDirection
  }
}

export type DwellUpdate = { progress: number; destination: HeadDestination | null }

/** Controls one-step focus gestures and one dwell activation per gesture. */
export class HeadNavigationSession {
  private neutralPose: HeadPose | null = null
  private faceStable = false
  private awaitingNeutral = true
  private lastDirection: HeadDirection = 'neutral'
  private focusedIndex = 0
  private dwellStartedAt: number | null = null
  private activatedForFocus = false
  private dwellDurationMs = 1600

  constructor(initialDestination: HeadDestination = 'home') {
    this.focusedIndex = Math.max(0, HEAD_TRACKING_DESTINATIONS.indexOf(initialDestination))
  }

  get isCalibrated() { return this.neutralPose !== null }
  get isFaceStable() { return this.faceStable }
  get needsNeutralPosition() { return this.awaitingNeutral }
  get focusedDestination() { return HEAD_TRACKING_DESTINATIONS[this.focusedIndex] }
  get focusIndex() { return this.focusedIndex }
  get neutral() { return this.neutralPose }

  calibrate(pose: HeadPose) {
    this.neutralPose = { ...pose }
    this.awaitingNeutral = true
    this.lastDirection = 'neutral'
    this.dwellStartedAt = null
    this.activatedForFocus = false
  }

  reset(initialDestination: HeadDestination = 'home') {
    this.neutralPose = null
    this.faceStable = false
    this.awaitingNeutral = true
    this.lastDirection = 'neutral'
    this.focusedIndex = Math.max(0, HEAD_TRACKING_DESTINATIONS.indexOf(initialDestination))
    this.dwellStartedAt = null
    this.activatedForFocus = false
  }

  setFaceStable(stable: boolean) {
    if (this.faceStable === stable) return
    this.faceStable = stable
    this.lastDirection = 'neutral'
    this.dwellStartedAt = null
    if (!stable) this.awaitingNeutral = true
  }

  setDwellDuration(durationMs: number) {
    this.dwellDurationMs = Math.max(600, Math.min(5000, durationMs))
    this.dwellStartedAt = null
  }

  setFocusedIndex(index: number, now: number) {
    this.focusedIndex = (index + HEAD_TRACKING_DESTINATIONS.length) % HEAD_TRACKING_DESTINATIONS.length
    this.dwellStartedAt = now
    this.activatedForFocus = false
    this.awaitingNeutral = false
  }

  markManualSelection(index: number) {
    this.focusedIndex = (index + HEAD_TRACKING_DESTINATIONS.length) % HEAD_TRACKING_DESTINATIONS.length
    this.dwellStartedAt = null
    this.activatedForFocus = true
    this.awaitingNeutral = true
    this.lastDirection = 'neutral'
  }

  resetFocus() {
    this.focusedIndex = 0
    this.dwellStartedAt = null
    this.activatedForFocus = true
    this.awaitingNeutral = true
    this.lastDirection = 'neutral'
  }

  observeDirection(direction: HeadDirection, now: number): HeadDestination | null {
    if (!this.neutralPose || !this.faceStable) return null
    if (direction === 'neutral') {
      this.lastDirection = 'neutral'
      if (this.awaitingNeutral) {
        this.awaitingNeutral = false
        this.dwellStartedAt = now
      }
      return null
    }
    if (this.lastDirection !== 'neutral') return null
    this.lastDirection = direction
    if (this.awaitingNeutral) return null
    if (direction === 'down') {
      const dwell = this.updateDwell(now)
      if (dwell.progress < 1 || this.activatedForFocus) return null
      this.activatedForFocus = true
      this.dwellStartedAt = null
      this.awaitingNeutral = true
      return this.focusedDestination
    }
    if (direction === 'left' || direction === 'right') {
      const step = direction === 'left' ? -1 : 1
      this.focusedIndex = (this.focusedIndex + step + HEAD_TRACKING_DESTINATIONS.length) % HEAD_TRACKING_DESTINATIONS.length
      this.dwellStartedAt = now
      this.activatedForFocus = false
    }
    return null
  }

  updateDwell(now: number): DwellUpdate {
    if (!this.neutralPose || !this.faceStable || this.awaitingNeutral || this.activatedForFocus) return { progress: 0, destination: null }
    if (this.dwellStartedAt === null) this.dwellStartedAt = now
    const progress = Math.min(1, Math.max(0, (now - this.dwellStartedAt) / this.dwellDurationMs))
    return { progress, destination: null }
  }

  cancelPendingSelection(now: number) {
    if (this.dwellStartedAt === null || this.activatedForFocus) return false
    this.dwellStartedAt = now
    this.awaitingNeutral = true
    return true
  }
}

/** Ordered, page-wide semantic target navigation; it never moves a pointer. */
export class HeadElementNavigator {
  private targetIds: string[] = []
  private focusedId: string | null = null
  private lastDirection: HeadDirection = 'neutral'
  private awaitingNeutral = true
  private dwellStartedAt: number | null = null
  private activatedForTarget = false
  private dwellDurationMs = 1600
  private calibrated = false
  private faceStable = false
  private neutralPose: HeadPose | null = null

  get focusIndex() { return Math.max(0, this.targetIds.indexOf(this.focusedId ?? '')) }
  get targetCount() { return this.targetIds.length }
  get focusedTargetId() { return this.focusedId }
  get isCalibrated() { return this.calibrated }
  get isFaceStable() { return this.faceStable }
  get neutral() { return this.neutralPose }

  setTargets(ids: string[], now: number) {
    const previousFocus = this.focusedId
    const sameTargets = ids.length === this.targetIds.length && ids.every((id, index) => id === this.targetIds[index])
    if (sameTargets) return
    this.targetIds = [...ids]
    if (previousFocus && ids.includes(previousFocus)) return
    this.focusedId = ids[0] ?? null
    this.dwellStartedAt = null
    this.activatedForTarget = false
    this.awaitingNeutral = true
    this.lastDirection = 'neutral'
    void now
  }

  setManualFocus(targetId: string) {
    if (!this.targetIds.includes(targetId)) return
    this.focusedId = targetId
    this.dwellStartedAt = null
    this.activatedForTarget = false
    this.awaitingNeutral = true
    this.lastDirection = 'neutral'
  }

  setDwellDuration(durationMs: number) {
    this.dwellDurationMs = Math.max(600, Math.min(5000, durationMs))
    this.dwellStartedAt = null
    this.awaitingNeutral = true
  }

  setCalibrated(calibrated: boolean) {
    this.calibrated = calibrated
    if (!calibrated) this.neutralPose = null
    this.awaitingNeutral = true
    this.dwellStartedAt = null
    this.activatedForTarget = false
    this.lastDirection = 'neutral'
  }

  calibrate(pose: HeadPose) {
    this.neutralPose = { ...pose }
    this.setCalibrated(true)
  }

  setFaceStable(stable: boolean) {
    this.faceStable = stable
    this.awaitingNeutral = true
    this.dwellStartedAt = null
    this.lastDirection = 'neutral'
    if (!stable) this.activatedForTarget = false
  }

  resetFocus() {
    this.focusedId = this.targetIds[0] ?? null
    this.awaitingNeutral = true
    this.lastDirection = 'neutral'
    this.dwellStartedAt = null
    this.activatedForTarget = false
  }

  reset() {
    this.targetIds = []
    this.focusedId = null
    this.lastDirection = 'neutral'
    this.awaitingNeutral = true
    this.dwellStartedAt = null
    this.activatedForTarget = false
    this.calibrated = false
    this.faceStable = false
    this.neutralPose = null
  }

  observeDirection(direction: HeadDirection, now: number): string | null {
    if (!this.calibrated || !this.faceStable || !this.targetIds.length) return null
    if (direction === 'neutral') {
      this.lastDirection = 'neutral'
      if (this.awaitingNeutral) {
        this.awaitingNeutral = false
        this.dwellStartedAt = now
      }
      return null
    }
    if (this.lastDirection !== 'neutral') return null
    this.lastDirection = direction
    if (this.awaitingNeutral) return null
    if (direction === 'down') {
      const dwell = this.updateDwell(now)
      if (dwell.progress < 1 || this.activatedForTarget) return null
      this.activatedForTarget = true
      this.awaitingNeutral = true
      this.dwellStartedAt = null
      return this.focusedId
    }
    if (direction === 'left' || direction === 'right') {
      const delta = direction === 'right' ? 1 : -1
      const index = (this.focusIndex + delta + this.targetIds.length) % this.targetIds.length
      this.focusedId = this.targetIds[index]
      this.dwellStartedAt = now
      this.activatedForTarget = false
    }
    return null
  }

  updateDwell(now: number) {
    if (!this.calibrated || !this.faceStable || this.awaitingNeutral || this.activatedForTarget || !this.focusedId) return { progress: 0 }
    if (this.dwellStartedAt === null) this.dwellStartedAt = now
    return { progress: Math.min(1, Math.max(0, (now - this.dwellStartedAt) / this.dwellDurationMs)) }
  }

  cancelPending(now: number) {
    void now
    if (this.dwellStartedAt === null || this.activatedForTarget) return false
    this.dwellStartedAt = null
    this.awaitingNeutral = true
    this.lastDirection = 'neutral'
    return true
  }
}

