import { useCallback, useEffect, useRef, useState } from 'react'
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision'
import {
  HeadElementNavigator,
  HeadMotionSmoother,
  faceLandmarksToPose,
  releaseHeadTrackingResources,
  stopHeadTrackingWhenHidden,
  type HeadDirection,
  type HeadPose,
} from './headTracking/headTracking'
import './HeadTrackingTester.css'
import type { AssistiveActionResult } from './assistive/assistiveControl'

type CameraStatus = 'off' | 'requesting' | 'active' | 'permission-denied' | 'unsupported' | 'error'
type FaceStatus = 'unknown' | 'detected' | 'not-detected'

const VISION_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.2/wasm'
const FACE_MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'
const FACE_STABILITY_FRAMES = 5
const INFERENCE_INTERVAL_MS = 100

function visibleTargets(targetScopeSelector?: string) {
  const selector = 'button:not(:disabled), a[href], input:not(:disabled):not([type="range"]), select:not(:disabled), textarea:not(:disabled), [role="button"], [role="radio"]'
  const roots = targetScopeSelector ? [...document.querySelectorAll<HTMLElement>(targetScopeSelector)] : [document.body]
  return roots.flatMap((root) => [...root.querySelectorAll<HTMLElement>(selector)]).filter((element) => {
    if (!targetScopeSelector && !element.dataset.assistivePage && !element.dataset.headTarget) return false
    if (element.matches(':disabled, [aria-disabled="true"]') || element.closest('[hidden], [aria-hidden="true"], [inert], [aria-disabled="true"]')) return false
    const style = window.getComputedStyle(element)
    const rect = element.getBoundingClientRect()
    if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0' || rect.width <= 0 || rect.height <= 0
      || rect.bottom <= 0 || rect.top >= window.innerHeight || rect.right <= 0 || rect.left >= window.innerWidth) return false
    const topElement = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
    return !topElement || topElement === element || element.contains(topElement)
  })
}

function targetLabel(element: HTMLElement) {
  return element.getAttribute('aria-label') || element.innerText?.trim() || (element instanceof HTMLInputElement ? element.labels?.[0]?.innerText.trim() || element.placeholder : '') || element.tagName.toLocaleLowerCase()
}

function targetId(element: HTMLElement, index: number) {
  return element.dataset.headTarget || element.id || `head-target-${index}-${targetLabel(element).slice(0, 24)}`
}

const directionLabels: Record<HeadDirection, string> = {
  neutral: 'محايد',
  left: 'يسار',
  right: 'يمين',
  up: 'أعلى',
  down: 'أسفل',
}

const cameraLabels: Record<CameraStatus, string> = {
  off: 'الكاميرا متوقفة',
  requesting: 'جارٍ طلب إذن الكاميرا وتحميل أداة التتبع',
  active: 'الكاميرا تعمل',
  'permission-denied': 'تم رفض إذن الكاميرا',
  unsupported: 'الكاميرا أو معالجة الفيديو غير مدعومة في هذا المتصفح',
  error: 'تعذّر تشغيل تتبع الوجه',
}

export default function HeadTrackingTester({ onClose, emergencyStopVersion, cancelRequest, routeKey, onStatusChange, onActivateTarget, onInputActiveChange, targetScopeSelector, stopHandleRef, workspaceMode = false }: {
  onClose: () => void
  emergencyStopVersion: number
  cancelRequest: number
  routeKey: string
  onStatusChange?: (status: { cameraStatus: CameraStatus; faceStatus: string; calibrated: boolean; direction: HeadDirection; focusedItem: string; selectionPending: boolean }) => void
  onActivateTarget?: (target: HTMLElement, eventId: string) => AssistiveActionResult
  onInputActiveChange?: (active: boolean) => void
  targetScopeSelector?: string
  stopHandleRef?: { current: (() => void) | null }
  workspaceMode?: boolean
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const targetElementsRef = useRef<HTMLElement[]>([])
  const lastFocusedTargetIdRef = useRef<string | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const landmarkerRef = useRef<FaceLandmarker | null>(null)
  const animationFrameRef = useRef<number | null>(null)
  const generationRef = useRef(0)
  const cameraStartingRef = useRef(false)
  const lastVideoTimeRef = useRef(-1)
  const lastInferenceAtRef = useRef(0)
  const detectedFramesRef = useRef(0)
  const poseRef = useRef<HeadPose | null>(null)
  const sensitivityRef = useRef(3)
  const navigatorRef = useRef(new HeadElementNavigator())
  const smootherRef = useRef(new HeadMotionSmoother())
  const emergencyVersionRef = useRef(emergencyStopVersion)
  const cancelVersionRef = useRef(cancelRequest)
  const routeKeyRef = useRef(routeKey)
  const faceWasDetectedRef = useRef(false)
  const dwellReadyRef = useRef(false)
  const announcementRef = useRef('')
  const onActivateTargetRef = useRef(onActivateTarget)
  const onInputActiveChangeRef = useRef(onInputActiveChange)

  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('off')
  const [faceStatus, setFaceStatus] = useState<FaceStatus>('unknown')
  const [faceStable, setFaceStable] = useState(false)
  const [calibrated, setCalibrated] = useState(false)
  const [direction, setDirection] = useState<HeadDirection>('neutral')
  const [sensitivity, setSensitivity] = useState(3)
  const [dwellDuration, setDwellDuration] = useState(1600)
  const [focusedIndex, setFocusedIndex] = useState(0)
  const [targetCount, setTargetCount] = useState(0)
  const [focusedTargetLabel, setFocusedTargetLabel] = useState('لم يتم التركيز على عنصر بعد')
  const [dwellProgress, setDwellProgress] = useState(0)
  const [feedback, setFeedback] = useState('ابدأ الكاميرا، ثم انتظر اكتشاف وجه ثابت واضغط معايرة الوضع المحايد.')
  const [error, setError] = useState('')
  const [announcement, setAnnouncement] = useState('')

  const announce = useCallback((message: string) => {
    if (announcementRef.current === message) return
    announcementRef.current = message
    setAnnouncement(message)
  }, [])

  useEffect(() => {
    onActivateTargetRef.current = onActivateTarget
    onInputActiveChangeRef.current = onInputActiveChange
  }, [onActivateTarget, onInputActiveChange])

  const stopCamera = useCallback((message = 'تم إيقاف الكاميرا. اضغط زر بدء الكاميرا لإعادة التشغيل.') => {
    generationRef.current += 1
    cameraStartingRef.current = false
    releaseHeadTrackingResources({ stream: streamRef, landmarker: landmarkerRef, animationFrame: animationFrameRef, video: videoRef }, cancelAnimationFrame)
    lastVideoTimeRef.current = -1
    lastInferenceAtRef.current = 0
    detectedFramesRef.current = 0
    poseRef.current = null
    document.querySelector('.head-target-focus')?.classList.remove('head-target-focus')
    navigatorRef.current.reset()
    smootherRef.current.reset()
    setCameraStatus('off')
    setFaceStatus('unknown')
    setFaceStable(false)
    setCalibrated(false)
    navigatorRef.current.setCalibrated(false)
    navigatorRef.current.setFaceStable(false)
    setDirection('neutral')
    setFocusedIndex(0)
    setTargetCount(0)
    setFocusedTargetLabel('لم يتم التركيز على عنصر بعد')
    targetElementsRef.current = []
    lastFocusedTargetIdRef.current = null
    setDwellProgress(0)
    dwellReadyRef.current = false
    setError('')
    setFeedback(message)
    onInputActiveChangeRef.current?.(false)
    announce(message)
  }, [announce])

  useEffect(() => stopHeadTrackingWhenHidden(document, () => stopCamera('أُوقفت الكاميرا عند إخفاء التبويب. اضغط زر بدء الكاميرا عند العودة.')), [stopCamera])

  useEffect(() => {
    if (!stopHandleRef) return
    stopHandleRef.current = stopCamera
    return () => { if (stopHandleRef.current === stopCamera) stopHandleRef.current = null }
  }, [stopCamera, stopHandleRef])

  useEffect(() => {
    if (routeKeyRef.current === routeKey) return
    routeKeyRef.current = routeKey
    if (streamRef.current || cameraStartingRef.current) stopCamera('أُوقفت الكاميرا بسبب الانتقال إلى صفحة أخرى. اضغط زر بدء الكاميرا إذا أردت استئناف التتبع.')
  }, [routeKey, stopCamera])

  useEffect(() => {
    if (emergencyVersionRef.current === emergencyStopVersion) return
    emergencyVersionRef.current = emergencyStopVersion
    stopCamera()
  }, [emergencyStopVersion, stopCamera])

  useEffect(() => {
    if (cancelVersionRef.current === cancelRequest) return
    cancelVersionRef.current = cancelRequest
    if (navigatorRef.current.cancelPending(performance.now())) {
      setDwellProgress(0)
      setFeedback('تم إلغاء التأكيد الجاري، وبقيت الوجهة المركّزة كما هي.')
    }
  }, [cancelRequest])

  useEffect(() => onStatusChange?.({
    cameraStatus,
    faceStatus: faceStable ? 'وجه ثابت' : faceStatus === 'detected' ? 'جارٍ تثبيت الوجه' : faceStatus === 'not-detected' ? 'لم يتم اكتشاف وجه' : 'بانتظار تشغيل الكاميرا',
    calibrated,
    direction,
    focusedItem: focusedTargetLabel,
    selectionPending: calibrated && faceStable && dwellProgress > 0,
  }), [calibrated, cameraStatus, direction, dwellProgress, faceStable, faceStatus, focusedIndex, focusedTargetLabel, onStatusChange])

  useEffect(() => {
    const handleManualFocus = (event: FocusEvent) => {
      const element = event.target instanceof HTMLElement ? event.target : null
      if (!element) return
      const index = targetElementsRef.current.indexOf(element)
      if (index < 0) return
      const id = targetId(element, index)
      navigatorRef.current.setManualFocus(id)
      lastFocusedTargetIdRef.current = id
      setFocusedIndex(index)
      setFocusedTargetLabel(targetLabel(element))
      setDwellProgress(0)
    }
    document.addEventListener('focusin', handleManualFocus)
    return () => document.removeEventListener('focusin', handleManualFocus)
  }, [])

  useEffect(() => () => {
    generationRef.current += 1
    onInputActiveChangeRef.current?.(false)
    document.querySelector('.head-target-focus')?.classList.remove('head-target-focus')
    releaseHeadTrackingResources({ stream: streamRef, landmarker: landmarkerRef, animationFrame: animationFrameRef, video: videoRef }, cancelAnimationFrame)
  }, [])

  const startCamera = async () => {
    if (cameraStartingRef.current || streamRef.current) return
    if (!navigator.mediaDevices?.getUserMedia || typeof HTMLVideoElement === 'undefined') {
      setCameraStatus('unsupported')
      setError('استخدم متصفحًا حديثًا واتصالًا آمنًا (HTTPS أو localhost) للسماح بالكاميرا.')
      return
    }
    cameraStartingRef.current = true
    const generation = ++generationRef.current
    setCameraStatus('requesting')
    setFaceStatus('unknown')
    setFaceStable(false)
    setCalibrated(false)
    setError('')
    setFeedback('سيطلب المتصفح إذن الكاميرا الآن. لن تُرسل إطارات الفيديو من التطبيق.')
    announce('جارٍ طلب إذن الكاميرا. لن تبدأ مجددًا تلقائيًا بعد الإيقاف.')

    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 15, max: 24 } },
      })
    } catch (cause) {
      cameraStartingRef.current = false
      if (generation !== generationRef.current) return
      const name = cause instanceof DOMException ? cause.name : ''
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        setCameraStatus('permission-denied')
        setError('لم يُسمح باستخدام الكاميرا. غيّر إذن الموقع من إعدادات المتصفح، ثم حاول مرة أخرى.')
      } else {
        setCameraStatus('error')
        setError('تعذّر الوصول إلى الكاميرا. تأكد من توصيلها وعدم استخدامها في تطبيق آخر.')
      }
      return
    }
    if (generation !== generationRef.current) {
      cameraStartingRef.current = false
      stream.getTracks().forEach((track) => track.stop())
      return
    }
    streamRef.current = stream
    const handleTrackEnded = () => {
      if (generation !== generationRef.current) return
      stopCamera('انقطع بث الكاميرا. أُوقفت الجلسة؛ افحص الكاميرا ثم اضغط بدء الكاميرا للمحاولة مجددًا.')
      setCameraStatus('error')
      setError('انقطع بث الكاميرا أثناء التشغيل. أُوقفت الجلسة.')
      announce('انقطع بث الكاميرا وأُوقفت الجلسة.')
    }
    stream.getVideoTracks().forEach((track) => track.addEventListener('ended', handleTrackEnded, { once: true }))

    try {
      const video = videoRef.current
      if (!video) throw new Error('Video preview is unavailable.')
      video.srcObject = stream
      await video.play()
      const vision = await FilesetResolver.forVisionTasks(VISION_WASM_URL)
      const landmarker = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numFaces: 1,
        minFaceDetectionConfidence: 0.6,
        minFacePresenceConfidence: 0.6,
        minTrackingConfidence: 0.6,
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: false,
      })
      if (generation !== generationRef.current) {
        cameraStartingRef.current = false
        landmarker.close()
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      landmarkerRef.current = landmarker
      cameraStartingRef.current = false
      setCameraStatus('active')
      onInputActiveChangeRef.current?.(true)
      setFeedback('ثبّت وجهك في منتصف الإطار، ثم عاير وضعك المحايد.')
      announce('بدأت الكاميرا. انتظر ثبات الوجه ثم عاير الوضع المحايد.')

      const processFrame = () => {
        if (generation !== generationRef.current) return
        const currentVideo = videoRef.current
        const activeLandmarker = landmarkerRef.current
        const now = performance.now()
        if (currentVideo && activeLandmarker && currentVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
          && currentVideo.currentTime !== lastVideoTimeRef.current
          && now - lastInferenceAtRef.current >= INFERENCE_INTERVAL_MS) {
          lastVideoTimeRef.current = currentVideo.currentTime
          lastInferenceAtRef.current = now
          try {
            const result = activeLandmarker.detectForVideo(currentVideo, now)
            const pose = faceLandmarksToPose(result.faceLandmarks[0] ?? [])
            poseRef.current = pose
            if (!pose) {
              const wasDetected = faceWasDetectedRef.current
              faceWasDetectedRef.current = false
              detectedFramesRef.current = 0
              navigatorRef.current.setFaceStable(false)
              smootherRef.current.reset()
              setFaceStatus((current) => current === 'not-detected' ? current : 'not-detected')
              setFaceStable(false)
              setDirection('neutral')
              setDwellProgress(0)
              if (wasDetected) {
                setFeedback('لم يُكتشف وجه. أعد وضع وجهك أمام الكاميرا؛ سيتوقف الاختيار حتى يستقر التتبع.')
                announce('فُقد الوجه. أُوقف الاختيار حتى يستقر التتبع مجددًا.')
              }
            } else {
              faceWasDetectedRef.current = true
              detectedFramesRef.current += 1
              setFaceStatus((current) => current === 'detected' ? current : 'detected')
              const nowStable = detectedFramesRef.current >= FACE_STABILITY_FRAMES
              if (nowStable !== navigatorRef.current.isFaceStable) {
                navigatorRef.current.setFaceStable(nowStable)
                setFaceStable(nowStable)
                if (nowStable) {
                  const resumed = navigatorRef.current.isCalibrated
                  setFeedback(resumed ? 'عاد الوجه واستقر. انتظر الوضع المحايد لاستئناف التنقل.' : 'تم تثبيت الوجه. عاير الوضع المحايد لبدء التنقل.')
                  announce(resumed ? 'استُعيد ثبات الوجه. عُد إلى الوضع المحايد لاستئناف التنقل.' : 'ثبت الوجه. عاير الوضع المحايد لبدء التنقل.')
                }
              }
              if (nowStable && navigatorRef.current.isCalibrated && navigatorRef.current.neutral) {
                const elements = visibleTargets(targetScopeSelector)
                const ids = elements.map((element, index) => targetId(element, index))
                targetElementsRef.current = elements
                navigatorRef.current.setTargets(ids, now)
                setTargetCount(ids.length)
                const targetIdBeforeMovement = lastFocusedTargetIdRef.current
                const headDirection = smootherRef.current.update(pose, navigatorRef.current.neutral, sensitivityRef.current)
                const selectedTargetId = navigatorRef.current.observeDirection(headDirection, now)
                setDirection(headDirection)
                const targetIndex = navigatorRef.current.focusIndex
                const focusedElement = elements.find((_, index) => ids[index] === navigatorRef.current.focusedTargetId)
                setFocusedIndex(targetIndex)
                if (focusedElement) setFocusedTargetLabel(targetLabel(focusedElement))
                if (targetIdBeforeMovement !== navigatorRef.current.focusedTargetId && focusedElement) {
                  dwellReadyRef.current = false
                  lastFocusedTargetIdRef.current = navigatorRef.current.focusedTargetId
                  document.querySelector('.head-target-focus')?.classList.remove('head-target-focus')
                  focusedElement.classList.add('head-target-focus')
                  focusedElement.focus({ preventScroll: true })
                  focusedElement.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
                  setFeedback(`التركيز على: ${targetLabel(focusedElement)}. انتظر الثبات ثم أمل الرأس لأسفل للتفعيل.`)
                  announce(`تم التركيز على ${targetLabel(focusedElement)}.`)
                }
                const dwell = navigatorRef.current.updateDwell(now)
                setDwellProgress(dwell.progress)
                if (dwell.progress >= 1 && !dwellReadyRef.current) {
                  dwellReadyRef.current = true
                  announce('اكتمل الثبات. أمل الرأس لأسفل لتفعيل العنصر المركّز.')
                }
                if (selectedTargetId) {
                  const selectedElement = elements.find((_, index) => ids[index] === selectedTargetId)
                  const label = selectedElement ? targetLabel(selectedElement) : 'العنصر المحدد'
                  if (selectedElement?.isConnected && !selectedElement.matches(':disabled, [aria-disabled="true"]')) {
                    selectedElement.classList.remove('head-target-focus')
                    const stillEligible = visibleTargets(targetScopeSelector).includes(selectedElement)
                    const result = stillEligible ? onActivateTargetRef.current?.(selectedElement, `head:${selectedTargetId}:${Date.now()}`) : undefined
                    if (result?.status === 'executed') setFeedback(`تم تفعيل «${label}» مرة واحدة.`)
                    else setFeedback(result?.message ?? 'هذا العنصر غير مربوط بإجراء مسموح للتتبع.')
                  }
                }
              } else {
                setDirection('neutral')
                setDwellProgress(0)
              }
            }
          } catch {
            if (generation === generationRef.current) {
              stopCamera('حدث خطأ أثناء تحليل إطار الكاميرا. أُوقفت الكاميرا؛ أعد التشغيل يدويًا بعد التحقق.')
              setCameraStatus('error')
              setError('حدث خطأ أثناء تحليل إطار الكاميرا. أوقف الكاميرا ثم حاول مرة أخرى.')
              announce('حدث خطأ أثناء تحليل إطار الكاميرا، وأُوقفت الجلسة.')
            }
            return
          }
        }
        animationFrameRef.current = requestAnimationFrame(processFrame)
      }
      animationFrameRef.current = requestAnimationFrame(processFrame)
    } catch (cause) {
      cameraStartingRef.current = false
      if (generation !== generationRef.current) return
      const message = cause instanceof Error ? cause.message : ''
      setCameraStatus('error')
      setError(`تعذّر تهيئة MediaPipe أو تحميل ملفات النموذج. تحقق من الاتصال ثم أعد المحاولة.${message ? ` (${message})` : ''}`)
      releaseHeadTrackingResources({ stream: streamRef, landmarker: landmarkerRef, animationFrame: animationFrameRef, video: videoRef }, cancelAnimationFrame)
      announce('تعذرت تهيئة أداة التتبع. أُوقفت الكاميرا.')
    }
  }

  const calibrate = () => {
    if (!faceStable || !poseRef.current) return
    navigatorRef.current.calibrate(poseRef.current)
    navigatorRef.current.setFaceStable(true)
    smootherRef.current.reset()
    setCalibrated(true)
    setDirection('neutral')
    setFocusedIndex(navigatorRef.current.focusIndex)
    setDwellProgress(0)
    dwellReadyRef.current = false
    setFeedback('تم حفظ الوضع المحايد لهذه الجلسة. سيبدأ الترتيب من أول عنصر ظاهر بعد عودتك للمنتصف.')
    announce('اكتملت معايرة الوضع المحايد.')
  }

  const resetFocus = () => {
    navigatorRef.current.resetFocus()
    smootherRef.current.reset()
    const elements = visibleTargets(targetScopeSelector)
    targetElementsRef.current = elements
    const first = elements[0]
    if (first) {
      const id = targetId(first, 0)
      lastFocusedTargetIdRef.current = id
      first.classList.add('head-target-focus')
      first.focus({ preventScroll: true })
      setFocusedTargetLabel(targetLabel(first))
    }
    setFocusedIndex(0)
    setDwellProgress(0)
    dwellReadyRef.current = false
    setDirection('neutral')
    setFeedback('أُعيد التركيز إلى أول عنصر ظاهر. عُد إلى الوضع المحايد لاستئناف الاختيار.')
  }

  const changeDwellDuration = (duration: number) => {
    setDwellDuration(duration)
    navigatorRef.current.setDwellDuration(duration)
    setDwellProgress(0)
    dwellReadyRef.current = false
  }

  return (
    <section className={`head-tracking-page${workspaceMode ? ' head-tracking-workspace-mode' : ''}`} aria-labelledby="head-tracking-title" dir="rtl">
      <header className="head-tracking-heading">
        <div>
          <p className="section-kicker">{workspaceMode ? 'إدخال مساعد اختياري' : 'نموذج أولي مستقل'}</p>
          <h1 id="head-tracking-title">{workspaceMode ? 'التنقل بتتبّع الرأس' : 'اختبار تتبّع الرأس'}</h1>
          <p>تحريك التركيز بالتفاتة صغيرة، ثم الاختيار بعد الثبات. لن تتحرك المؤشرة على الشاشة.</p>
        </div>
        <button className="head-tracking-close" data-head-target="head-close" type="button" onClick={() => { stopCamera(); onClose() }}>{workspaceMode ? 'إيقاف وإخفاء' : 'إغلاق الاختبار'}</button>
      </header>

      <div className="head-tracking-grid">
        <section className="head-tracking-card camera-card" aria-labelledby="camera-panel-title">
          <div className="head-card-heading"><div><p className="section-kicker">الكاميرا والوجه</p><h2 id="camera-panel-title">حالة التتبّع</h2></div><span className={`head-status-dot ${cameraStatus}`} /></div>
          <div className="head-video-frame">
            <video ref={videoRef} autoPlay muted playsInline aria-label="معاينة الكاميرا المحلية" />
            {cameraStatus !== 'active' && <div className="head-video-placeholder"><span aria-hidden="true">◉</span><strong>{cameraLabels[cameraStatus]}</strong><small>لن تعمل الكاميرا إلا بعد الضغط على زر البدء.</small></div>}
            {cameraStatus === 'active' && !faceStable && <div className="head-video-hint">{faceStatus === 'detected' ? 'ثبّت وجهك للحظات…' : 'ضع وجهك داخل الإطار'}</div>}
          </div>
          <div className="head-status-list">
            <p><span>الكاميرا</span><strong>{cameraLabels[cameraStatus]}</strong></p>
            <p><span>اكتشاف الوجه</span><strong>{faceStatus === 'detected' ? (faceStable ? 'تم اكتشاف وجه ثابت' : 'تم اكتشاف الوجه — جارٍ التثبيت') : faceStatus === 'not-detected' ? 'لم يتم اكتشاف وجه' : 'بانتظار تشغيل الكاميرا'}</strong></p>
          </div>
          {workspaceMode && <p className="head-session-state" role="status">{cameraStatus === 'requesting' ? 'جارٍ طلب الإذن وتحضير التتبّع.' : cameraStatus !== 'active' ? 'تتبّع الرأس متوقف.' : !faceStable ? 'التنقل متوقف مؤقتًا حتى يثبت الوجه مجددًا.' : calibrated ? 'تتبّع الرأس نشط. عُد إلى الوضع المحايد بين الحركات.' : 'الكاميرا نشطة؛ عاير الوضع المحايد لبدء التنقل.'}</p>}
          {error && <p className="head-error" role="alert">{error}</p>}
          <div className="head-camera-actions">
            <button type="button" className="head-start-button" onClick={startCamera} disabled={cameraStatus === 'requesting' || cameraStatus === 'active'}>بدء الكاميرا</button>
            <button type="button" data-head-target="head-stop-camera" className="head-stop-button" onClick={() => stopCamera()} disabled={cameraStatus === 'off'}>إيقاف الكاميرا الآن</button>
          </div>
          <p className="head-privacy-note">إطارات الفيديو وملامح الوجه لا تُرفع أو تُحفظ بواسطة التطبيق؛ التحليل يعمل داخل المتصفح. يتم تحميل ملفات MediaPipe والنموذج من خدمات Google عند بدء الاختبار، وقد يعتمد ذلك على اتصال الإنترنت. قد ترسل المكتبة مؤشرات استخدام وأداء عامة وفق إشعار الخصوصية الخاص بها.</p>
        </section>

        <section className="head-tracking-card controls-card" aria-labelledby="movement-title">
          <div className="head-card-heading"><div><p className="section-kicker">حركة الرأس</p><h2 id="movement-title">المعايرة والحساسية</h2></div><span className={`head-direction-badge direction-${direction}`}>{directionLabels[direction]}</span></div>
          <p className="head-instructions">١. ابدأ الكاميرا واسمح بالوصول. ٢. اجلس بوضع مريح وعاير الوضع المحايد. ٣. حرّك رأسك يمينًا أو يسارًا للتنقل خطوة واحدة ثم عُد للمنتصف. ٤. انتظر اكتمال الثبات، ثم أمل رأسك لأسفل للتأكيد. العودة إلى المنتصف تطلق الإيماءة التالية.</p>
          <div className="head-calibration-row">
            <div><strong>{calibrated ? 'تمت المعايرة' : 'لم تتم المعايرة'}</strong><span>{calibrated ? 'التنقل مفعّل بعد ثبات الوجه.' : 'التنقل متوقف حتى تعاير وضعك.'}</span></div>
            <button type="button" data-head-target="head-calibrate" onClick={calibrate} disabled={!faceStable}>معايرة / إعادة المعايرة</button>
          </div>
          <label className="head-slider-label" htmlFor="head-sensitivity">الحساسية <strong>{sensitivity} / ٥</strong></label>
          <input id="head-sensitivity" type="range" min="1" max="5" step="1" value={sensitivity} onChange={(event) => { const nextSensitivity = Number(event.target.value); sensitivityRef.current = nextSensitivity; setSensitivity(nextSensitivity); smootherRef.current.reset() }} disabled={!calibrated} />
          <p className="head-slider-hint">قيمة أقل تتطلب حركة أكبر. تبدأ الحركة بعد تجاوز المنطقة المحايدة مع ثبات الاتجاه لعدة إطارات.</p>
          <label className="head-slider-label" htmlFor="head-dwell">مدة الثبات للاختيار <strong>{(dwellDuration / 1000).toFixed(1)} ث</strong></label>
          <input id="head-dwell" type="range" min="800" max="4000" step="200" value={dwellDuration} onChange={(event) => changeDwellDuration(Number(event.target.value))} disabled={!calibrated} />
          <div className="head-dwell-track" role="progressbar" aria-label="تقدم الثبات لاختيار الوجهة" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(dwellProgress * 100)}><span style={{ width: `${dwellProgress * 100}%` }} /></div>
          <div className="head-focus-readout"><span>العنصر المركّز · {targetCount ? focusedIndex + 1 : 0} من {targetCount}</span><strong>{focusedTargetLabel}</strong><small>{calibrated && faceStable ? (dwellProgress >= 1 ? 'جاهز للتفعيل: أمل رأسك لأسفل' : `مدة الثبات قبل التفعيل ${Math.round(dwellProgress * 100)}٪`) : 'أوقفنا الاختيار حتى يثبت الوجه وتتم المعايرة'}</small></div>
          <button type="button" data-head-target="head-reset-focus" className="head-reset-button" onClick={resetFocus} disabled={!calibrated}>إلغاء التحديد وإعادة التركيز</button>
          <p className="head-feedback">{feedback}</p>
        </section>

        <section className="head-tracking-card head-navigation-card" aria-labelledby="head-navigation-title">
          <div className="head-card-heading"><div><p className="section-kicker">اختيار آمن</p><h2 id="head-navigation-title">التنقل بين عناصر الصفحة</h2></div><span className="head-nav-hint">يمين/يسار للتركيز · أسفل للتفعيل</span></div>
          <div className="head-target-sequence"><span>التركيز الحالي · {targetCount ? focusedIndex + 1 : 0} من {targetCount}</span><strong>{focusedTargetLabel}</strong><p>يمرّ الترتيب على الأزرار والروابط وخيارات الإجابة الظاهرة. حرّك الرأس يمينًا أو يسارًا خطوة واحدة، انتظر اكتمال مدة الثبات، ثم أمل الرأس لأسفل لتفعيل العنصر.</p></div>
          <p className="head-keyboard-hint">يمكن استخدام Tab وEnter أو الماوس في أي وقت. التركيز بالرأس لا يحرك مؤشر الماوس، والإيقاف الطارئ متاح من مركز التحكم.</p>
        </section>
      </div>
      <p className="head-sr-only" role="status" aria-live="polite" aria-atomic="true">{announcement}</p>
    </section>
  )
}

