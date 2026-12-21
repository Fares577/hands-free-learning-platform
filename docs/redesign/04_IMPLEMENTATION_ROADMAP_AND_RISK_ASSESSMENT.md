# 04. Risk Assessment & Phased Redesign Implementation Roadmap

---

## 1. Risk Assessment — Components & Contracts That MUST NOT Be Broken

Before any redesign code is written, the engineering team must treat the following modules, security invariants, DOM contracts, and test selectors as **protected invariants**:

### A. Security, Auth & Database Contracts (Zero Regression Allowed)
- **`src/auth/authRouting.ts` (`resolveAccountRoute`, `resolveAccountDestination`, `accountRouteForDestination`)**: Governs `/student`, `/teacher`, `/teacher/pending`, `/admin`, `/account/disabled`, `/access-denied`, `/reset-password`. Do not alter role precedence or disabled-account priority.
- **`src/auth/authService.ts` & `src/auth/supabaseClient.ts`**: Preserve `persistSession: true`, `autoRefreshToken: true`, `detectSessionInUrl: true`, publishable anon key only, and HTTPS remote enforcement.
- **Admin AAL2 Gate (`AuthApp.tsx` + `src/data/adminReviewProvider.ts`)**: Never mount `AdminReviewDashboard` or execute admin queries unless live `assurance.currentLevel === 'aal2'` is verified. Keep `assertAdministratorAal2()` before every queue read, detail load, decision, and role change.
- **Assessment Answer-Key Secrecy (`studentAssessmentsProvider.ts` & `teacherManagementProvider.ts`)**: Student-facing code must NEVER query `private.assessment_answer_keys`; teachers must continue writing keys only via `set_assessment_answer_key` RPC.
- **Production Demo Isolation (`scripts/assert-production-demo-excluded.mjs`)**: `demo.html`, `src/demo.tsx`, `src/App.tsx`, and `src/data/demoData.ts` must NEVER be imported into `src/main.tsx` or production chunks.

### B. Assistive & Accessibility Contracts
- **`src/assistive/assistiveControl.ts` (`AssistiveActionRegistry`, `AssistiveActionDispatcher`)**: Every voice/head/keyboard/pointer action in production MUST continue passing through role, page, source, and deduplication validation.
- **`src/voice/interpretCommand.ts` & `src/voice/commandExecution.ts`**: Preserve Arabic normalization, negation guards (`isNegated`), stop priority (`stop-listening`), and `CommandExecutionGuard` cooldown.
- **`src/voice/voicePageActions.ts` (`VoicePageActionController`)**: Preserve destructive-word confirmation gating (`confirm-voice-action`), modal scope priority (`scopeInfo()`), password/file input exclusion, and continuous-scroll cleanup on navigation/visibility change.
- **`src/voice/assessmentDictationSession.ts`**: Preserve single-recognizer mutual exclusion with `VoiceControl`, generation-token invalidation, and emergency-stop abort.
- **`src/headTracking/headTracking.ts`**: Preserve explicit opt-in camera start, `releaseHeadTrackingResources`, `stopHeadTrackingWhenHidden`, and zero mouse-cursor hijacking.
- **Test & E2E Selectors**: Preserve `aria-label`, `role`, `id` hooks, `data-head-target`, and `demo.html` Playwright selectors tested in `tests/e2e/routes.spec.ts` and `tests/*.test.mjs`.

---

## 2. Prioritized Phased Implementation Roadmap

### Phase 0: Stabilization & Pre-Redesign Hygiene (Blockers First)
- **Files Affected:**
  - `src/auth/AuthApp.tsx`
  - `src/education/AssessmentDictation.tsx`
  - `src/auth/AppShell.css`
  - `src/education/StudentExperience.css`
  - `src/HeadTrackingTester.css`
  - `src/education/TeacherDashboard.tsx`, `src/data/teacherManagementProvider.ts`
- **Expected Result:**
  - Add local `<Suspense>` boundaries around `HeadTrackingControl`, `StudentCoursesScreen`, `TeacherDashboard`, and `AdminReviewDashboard` (fixes first-click failure).
  - Resolve all 21 ESLint errors (`set-state-in-effect` in `AuthApp.tsx`, `react-hooks/refs` in `AssessmentDictation.tsx`).
  - Fix `aria-current="page"` vs CSS selector mismatch in `AppShell.css`, 320px search input overflow in `StudentExperience.css`, and `#71837e` contrast failure (`3.55:1` -> `>= 5.2:1`) in `HeadTrackingTester.css`.
  - Add missing Teacher Assessment list & `publish_assessment_version` UI flow (fixes P0 functional blocker before visual polish).
- **Dependencies:** None (pure bugfix & hygiene baseline).
- **Risks:** Refactoring `AssessmentDictation.tsx` refs could affect `AssessmentDictationSession` callback freshness; changing `AuthApp.tsx` effects could alter MFA/session redirect timing.
- **Testing Requirements:** `npm run lint` (0 errors), `npm test` (357/357), `npm run build`, targeted unit tests in `tests/assessmentDictation.test.mjs`, `tests/authUi.test.mjs`, `tests/teacherWorkflows.test.mjs`, live browser check on `320px` + first-click HeadTracking.
- **Completion Criteria:** `npm run lint` exits `0`; zero P0 functional blockers; first-click HeadTracking opens reliably; `320px` has `scrollWidth <= 320`.

---

### Phase 1: Design System Foundation & Decoupled CSS Architecture
- **Files Affected:**
  - New: `src/styles/tokens.css`, `src/styles/base.css`, `src/styles/components.css`, `src/components/ui/` (`DsButton.tsx`, `DsCard.tsx`, `DsField.tsx`, `DsAlert.tsx`, `DsSkeleton.tsx`, `DsConfirmPanel.tsx`, `DsEmptyState.tsx`)
  - Modified: `src/index.css`, `src/main.tsx`, `package.json` (install `motion` + `lucide-react` ONLY after explicit user approval)
- **Expected Result:**
  - Single source of truth for `--ds-*` tokens, typography (`>= 14px` floor, `18px` workspace body), accessible focus rings, and reusable UI primitives.
  - Complete removal of `import '../App.css'` from all production education components (eliminating 51 kB legacy demo CSS from production).
  - Global `<LazyMotion features={domAnimation}>` and `<MotionConfig reducedMotion="user">` wired at app root.
- **Dependencies:** Phase 0 complete; explicit approval for `motion` and `lucide-react` packages.
- **Risks:** Removing `import '../App.css'` may briefly leave unstyled legacy class names (`.destination-page`, `.exam-card`, `.action-confirmation`) if not migrated simultaneously into `components.css`.
- **Testing Requirements:** `npm run build` (verify CSS bundle reduction & `assert-production-demo-excluded.mjs`), contrast audit script on all `--ds-*` pairs, `npm test`, `npm run test:e2e`.
- **Completion Criteria:** Zero production imports of `App.css`; CSS layers deduplicated; all shared UI primitives documented and WCAG AA verified.

---

### Phase 2: AppShell, Navigation, Settings & Authentication Redesign (Areas A & L)
- **Files Affected:**
  - `src/auth/AuthApp.tsx`, `src/auth/AuthApp.css`, `src/auth/AppShell.css`
  - New: `src/components/AccountSettingsDrawer.tsx` (or section)
- **Expected Result:**
  - Modern SaaS split Auth layout with progressive SVG/CSS 3D aside, clean 2-step Admin MFA gate, accessible `48px+` links, and non-conflicting focus management.
  - Unified RTL `AppShell` with skip-to-content link, responsive desktop sidebar / mobile `inert` drawer, subtle glassmorphic sticky header, animated `layoutId` active nav indicator (`aria-current="page"`), and Account Settings drawer (display name update via `authService.updateDisplayName`, font scale, high-contrast, reduced-motion toggles).
- **Dependencies:** Phase 1 UI primitives & tokens.
- **Risks:** Changing `AppShell` DOM hierarchy could break `targetScopeSelector="#app-shell-navigation, #app-shell-workspace"` for `HeadTrackingTester` or `scopeInfo()` in `voicePageActions.ts`.
- **Testing Requirements:** `tests/authUi.test.mjs`, `tests/authRouting.test.mjs`, `tests/voiceProductionWiring.test.mjs`, `tests/headTrackingAppShell.test.mjs`, keyboard-only & `320px–1440px` Playwright verification.
- **Completion Criteria:** Auth & AppShell pass keyboard/screen-reader/responsive checks with zero horizontal overflow and preserved `AppShell` assistive scope selectors.

---

### Phase 3: Student Experience Redesign (Areas B, C, D, E)
- **Files Affected:**
  - `src/education/StudentCoursesScreen.tsx`, `src/education/StudentCourseLessonsScreen.tsx`, `src/education/StudentAssessmentsScreen.tsx`, `src/education/StudentExperience.css`
  - New: `src/education/StudentDashboardOverview.tsx` (optional overview card block inside student workspace)
- **Expected Result:**
  - Student Dashboard hero ("متابعة التعلّم") + KPI Bento strip + Classes/Invitations clean layout.
  - Dual-action course cards (`فهرس المقرر` + `متابعة الدرس`), distraction-free `72ch` lesson reader with rich attachment cards, and focused exam mode with `60px` numbered option cards matching voice indices.
- **Dependencies:** Phase 1 & Phase 2.
- **Risks:** Altering button accessible names or element hierarchy inside Student screens could affect `VoicePageActionController` or `student.open-course-by-name` / `student.open-lesson-by-name`.
- **Testing Requirements:** `tests/studentDestinations.test.mjs`, `tests/studentCoursesProvider.test.mjs`, `tests/studentLessonsProvider.test.mjs`, `tests/studentAssessmentsProvider.test.mjs`, `tests/assessmentDictation.test.mjs`, live Playwright student journey suite.
- **Completion Criteria:** Full student journey (Dashboard -> Courses -> Lesson -> Complete -> Exam -> Dictation -> Review -> Classes) verified across desktop/tablet/mobile.

---

### Phase 4: Voice & Camera Assistant UX Redesign (Areas F & G)
- **Files Affected:**
  - `src/VoiceControl.tsx`, `src/VoiceControl.css`, `src/assistive/roleActions.ts`, `src/assistive/assistiveControl.css`, `src/voice/interpretCommand.ts`
  - `src/HeadTrackingTester.tsx`, `src/HeadTrackingTester.css`, `src/headTracking/headTracking.ts`
- **Expected Result:**
  - Non-occluding floating glass Voice Command Pill (`~56px`) + side/compact drawer (`<= 45svh`), unambiguous `طيّ اللوحة` vs `إيقاف الميكروفون` controls, synchronized production `roleActions.ts` commands (adding missing student intents + `help`/`available-commands`/`cancel`), and synchronous `start()` error state fix.
  - Experimental Camera Assistant with non-blocking corner HUD when active & minimized, fixed horizontal mirror math, `>= 14px` readable text, and local WASM/model asset strategy.
- **Dependencies:** Phase 1 & Phase 2 (`AppShell` dock layout).
- **Risks:** High sensitivity—refactoring `VoiceControl` or `HeadTrackingTester` lifecycle/cleanup can leak microphone/camera streams or break cooldown/deduplication guards.
- **Testing Requirements:** `npm run test:voice`, `tests/commandExecution.test.mjs`, `tests/voicePageActions.test.mjs`, `tests/voiceProductionWiring.test.mjs`, `tests/headTracking.test.mjs`, `tests/headTrackingAppShell.test.mjs`, plus manual hardware mic/webcam QA sign-off.
- **Completion Criteria:** Zero overlapping dock occlusion of primary workspace controls; mic/camera always release on close/hidden/emergency-stop; all registered voice commands execute cleanly.

---

### Phase 5: Teacher & Administrator Workspace Redesign (Areas H, I, J, K)
- **Files Affected:**
  - `src/education/TeacherDashboard.tsx`, `src/education/ClassManagementPanel.tsx`, `src/education/TeacherWorkspace.css`
  - `src/education/AdminReviewDashboard.tsx`, `src/education/TeacherApplicationsPanel.tsx`, `src/education/AdminUserManagementPanel.tsx`, `src/education/AdminReviewWorkspace.css`
- **Expected Result:**
  - Teacher Studio master-detail curriculum tree, lesson editor, attachment manager, complete Assessment Studio (list + edit + publish), and 2-pane Class Management.
  - Admin AAL2 Workspace with KPI summary, split/drawer Course Review Inspector, Teacher Application queue, and responsive Desktop Table / Mobile Cards User Management.
- **Dependencies:** Phase 1 & Phase 2.
- **Risks:** Preserving `tabIndex={-1}` section focus targets (`#teacher-courses`, `#teacher-content`, `#teacher-assessments`, `#teacher-classes`, `#admin-*`) and return-focus refs when closing inspectors or confirmations.
- **Testing Requirements:** `tests/teacherWorkflows.test.mjs`, `tests/teacherManagementProvider.test.mjs`, `tests/classManagementProvider.test.mjs`, `tests/adminReviewAccessibility.test.mjs`, `tests/adminReviewProvider.test.mjs`, live Playwright Teacher & Admin E2E tests.
- **Completion Criteria:** All Teacher & Admin focus-return invariants pass; no answer keys exposed; full authoring -> review -> publish flow verified.

---

### Phase 6: Progressive 3D Polish, Production E2E Coverage & Performance Sign-Off
- **Files Affected:**
  - `tests/e2e/routes.spec.ts` (and new authenticated E2E specs)
  - Auth/Hero progressive visual component (CSS 3D/SVG or optional lazy Rive/R3F)
- **Expected Result:**
  - Polished progressive-enhanced visual centerpiece with instant static SVG fallback.
  - Full Playwright E2E coverage expanded beyond `/demo.html` to cover `/` Auth, Student, Teacher, Admin, Voice, Camera, `320px–1440px`, and `prefers-reduced-motion`.
- **Dependencies:** Phases 0–5 complete.
- **Risks:** Bundle bloat if heavy 3D/animation chunks are imported eagerly.
- **Testing Requirements:** Full `npm run build`, `npm run lint`, `npm test`, `npm run test:voice`, `npm run test:e2e`, Lighthouse/Web Vitals & bundle-size audit (`initial JS < 160 kB gzip`, `CSS < 20 kB gzip`).
- **Completion Criteria:** All automated suites green, bundle budgets met, zero P0/P1 accessibility or functional defects, and manual assistive-hardware QA sign-off completed.
