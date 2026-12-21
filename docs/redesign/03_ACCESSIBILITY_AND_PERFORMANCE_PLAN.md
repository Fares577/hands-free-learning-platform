# 03. Accessibility & Performance Optimization Plan

---

## 1. Accessibility Improvement Plan (Phase 5 — Mandatory Compliance)

Every redesign change MUST satisfy **WCAG 2.1 Level AA** (targeting AAA for body readability and motor-impaired target sizes):

| Requirement | Current Status / Gap | Target Implementation Specification |
|---|---|---|
| **Keyboard Navigation** | Tab order works, but `AppShell` lacks a Skip Link; Auth links are `44px`; `TeacherDashboard` uses `#teacher-courses` anchor links. | 1. Add `<a className="skip-link" href="#app-shell-workspace">تخطي إلى المحتوى الرئيسي</a>` as first focusable element in `AppShell` (visible on `:focus`).<br>2. Ensure every interactive element is reachable via `Tab`/`Shift+Tab`, activatable via `Enter`/`Space`, and dismissible via `Escape` (drawers/confirmations). |
| **Screen Readers** | Good `aria-live`, `role="alert/status"`, `fieldset/legend`; broken `aria-current="location"` on tabs; `.voice-error` uses `role="status"`. | 1. Change `AppShell` nav buttons to `aria-current={active ? 'page' : undefined}` (or proper `role="tablist"`/`role="tab"` if tab-switched).<br>2. Change `.voice-error` to `role="alert"`.<br>3. Ensure decorative Lucide/SVG icons always carry `aria-hidden="true"` and icon-only buttons have explicit `aria-label`. |
| **Reduced Motion** | Global CSS `prefers-reduced-motion` exists in `index.css`; `Motion` not yet installed. | 1. Wrap app root in `<MotionConfig reducedMotion="user">`.<br>2. Disable all CSS transform/shimmer/pulse animations under `@media (prefers-reduced-motion: reduce)` and user `data-reduced-motion="true"`.<br>3. Static SVG fallback for any 3D/Rive centerpiece when reduced motion is active. |
| **Color Contrast** | `.head-focus-readout span, small` (`#71837e` on `#e8f4f2`) = **`3.55:1` (FAIL)**. | 1. Enforce `--ds-ink-muted: #625968` (`>= 5.2:1` on `--ds-assistive-soft`, `>= 6.1:1` on `--ds-bg-surface`).<br>2. Audit every pill/badge/disabled state to guarantee `>= 4.5:1` text contrast and `>= 3:1` UI border/focus contrast.<br>3. Support optional `[data-contrast="high"]` theme preset. |
| **Focus Indicators** | Defined in tokens, overridden inconsistently (`AdminReviewWorkspace.css` L96 uses `--focus` undefined fallback `#155eef`). | Standardize `:focus-visible` globally to `3px solid var(--ds-focus-ring)` with `outline-offset: 3px` + `box-shadow: 0 0 0 5px rgb(255 253 251 / 90%)` so focus rings never vanish against dark buttons or cards. |
| **Accessible Labels** | `AuthApp` `autoFocus` fights `h1.focus()`; `TeacherDashboard` wraps `<label>` without `htmlFor` in some forms. | Pair every `<input>`, `<select>`, `<textarea>` with explicit `id` + `htmlFor`; remove competing `autoFocus` on Auth panel switches so `h1` announcement stays reliable. |
| **No Animation-Dependent UX** | Good baseline (confirmations are static inline panels). | Never gate visibility, validation, or button clickability on animation completion (`onAnimationComplete`). State transitions must remain instant when motion is disabled. |
| **Voice Controls** | 9 student commands + `help`/`cancel` missing in `roleActions.ts`; duplicate `إخفاء التحكم الصوتي` label; dock covers `68svh`. | 1. Register missing safe voice intents in `roleActions.ts` (or align `COMMAND_REGISTRY` & error hints).<br>2. Separate `طيّ اللوحة` (collapse UI) from `إيقاف الميكروفون` (stop mic).<br>3. Convert dock to compact floating pill + non-occluding side drawer.<br>4. Call `onInputActiveChange(false)` on synchronous `recognition.start()` errors. |
| **Camera Controls** | First click fails without `<Suspense>`; collapsing unmounts & stops camera; dock blocks `elementFromPoint`; `pose.x` inverted vs mirrored video. | 1. Wrap `HeadTrackingControl` in local `<Suspense>`.<br>2. Introduce compact corner HUD when active & minimized so camera keeps tracking without covering 68% of the screen.<br>3. Fix horizontal mirror math in `classifyHeadMovement` and exclude HUD from blocking targets.<br>4. Keep explicit opt-in and one-click `إيقاف طارئ`. |
| **Mouse-Free & Touch** | `StudentCoursesScreen` overflows `320px` (`386px`); Auth secondary links are `44px`. | 1. Fix `.student-course-search input` (`width: 100%; min-width: 0;`).<br>2. Maintain `min-height: 56px` (primary) and `min-height: 48px` (secondary) across all desktop, tablet, and mobile viewports. |

---

## 2. Performance Optimization Plan (Phase 6)

### A. Bundle Size & Asset Strategy
| Asset Area | Current Baseline | Optimization Target & Technique |
|---|---|---|
| **CSS Bundle** | ~170 kB raw (~38 kB gzip across chunks), including `App.css` (`51 kB` raw / `9.44 kB` gzip) leaked into production! | **Remove `import '../App.css'` from all production files** (`StudentCoursesScreen`, `StudentCourseLessonsScreen`, `StudentAssessmentsScreen`, `TeacherDashboard`, `AdminReviewDashboard`). Deduplicate stacked CSS layers in `AuthApp.css`, `VoiceControl.css`, `HeadTrackingTester.css`. Target **< 18 kB gzip total CSS**. |
| **Initial JS (`index` + `AuthApp`)** | `index` 69.63 kB gzip + `AuthApp` 82.37 kB gzip = **152 kB gzip** before role chunks. | Keep `AuthApp` split cleanly; keep `StudentCoursesScreen`, `TeacherDashboard`, `AdminReviewDashboard`, `HeadTrackingTester` lazy-loaded, **each wrapped in its own `<Suspense>` boundary** so switching/opening never suspends `src/main.tsx`. |
| **Animation Library Budget** | `0 kB` currently. | Use `Motion` with `<LazyMotion features={domAnimation} strict>` (**~16 kB gzip**) instead of full `motion` bundle (~35 kB) or GSAP (~28 kB). Reject Spline/Drei completely. |
| **3D Progressive Enhancement** | CSS orbit only. | Default to crisp **CSS 3D / SVG layered illustration (`0 kB` extra)**; if an optional WebGL scene is ever added on Auth Hero, lazy-load it ONLY when `(prefers-reduced-motion: no-preference)`, `navigator.deviceMemory >= 4` (when available), and WebGL2 is supported—rendering static SVG immediately as fallback. |
| **MediaPipe & Fonts** | MediaPipe loaded from `cdn.jsdelivr.net` & `storage.googleapis.com`; Google Font fetched externally (`@import` in `index.css`). | 1. Self-host `IBM Plex Sans Arabic` woff2 subsets or use `<link rel="preconnect">` + `font-display: swap` to avoid render-blocking CSS `@import`.<br>2. Plan self-hosting MediaPipe WASM/model assets in `public/mediapipe/` (or Vite asset copy) for offline/school-network reliability. |

### B. Runtime, Rendering & Mobile Performance
1. **GPU-Only Animations:** Animate **only `transform`, `opacity`, and `clip-path`**; forbid animating `width`, `height`, `top`, `margin`, or `box-shadow` on scroll/hover.
2. **Glassmorphism Cost Control on Mobile:** Restrict `backdrop-filter: blur(12px)` to at most **1–2 small surfaces** (sticky topbar + compact floating voice pill). Use `@supports (backdrop-filter: blur(1px))` with solid `--ds-bg-surface` fallback, and disable blur under `@media (prefers-reduced-transparency: reduce)` or small viewports if GPU overdraw is observed.
3. **Eliminate React 19 Re-render & Lint Issues:**
   - Fix `AuthApp.tsx` lines `428, 473` (`set-state-in-effect`) by deriving initial route/busy state or running route sync inside event/async callbacks rather than synchronous effect `setState`.
   - Fix `AssessmentDictation.tsx` lines `38–81` (`react-hooks/refs`) by initializing `AssessmentDictationSession` lazily via `useState(() => ...)` or `useEffect` and syncing props via `useEffect`, avoiding ref reads/writes during render.
   - Memoize context values and stable callbacks in `AssistiveControlProvider` (`availableVoiceIntents` is currently recomputed as a new array reference on every render of `AssistiveControlProvider`!).
4. **Head Tracking Memory & CPU Hygiene:** Preserve existing `INFERENCE_INTERVAL_MS = 100` (10 FPS cap) and `releaseHeadTrackingResources` cleanup, and ensure `visibleTargets()` caches/throttles DOM geometry reads rather than calling `getComputedStyle` + `elementFromPoint` on every `requestAnimationFrame` tick unnecessarily.
