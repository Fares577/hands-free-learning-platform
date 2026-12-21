# 00. Executive UI/UX Audit, Route & Component Inventory

**Project:** Hands-Free Learning Platform (`مساحة تعلّم`)  
**Audit Type:** Complete Frontend Architecture, Design System & UI/UX Redesign Assessment (Read-Only)  
**Baseline Verified:** 2026-12-05

---

## 1. Verified Project Architecture & Tech Baseline

| Aspect | Verified Fact (from `package.json`, `vite.config.ts`, `tsconfig.json`, `dist/assets/`) |
|---|---|
| **Framework & Runtime** | React `^19.3.1`, React DOM `^19.3.1`, TypeScript `~6.0.3`, Vite `^8.3.6` (`@vitejs/plugin-react ^6.1.2`) |
| **Backend & Assistive SDKs** | `@supabase/supabase-js ^2.119.0`, `@mediapipe/tasks-vision ^1.2.2` |
| **UI / Animation / Icon Libraries** | **None installed.** Zero Tailwind, zero component library, zero animation library, zero icon package. |
| **Production Entry** | `index.html` -> `src/main.tsx` -> lazy `src/auth/AuthApp.tsx` |
| **Demo Entry (Dev Only)** | `demo.html` -> `src/demo.tsx` -> `src/App.tsx` (verified excluded from `dist/` by `scripts/assert-production-demo-excluded.mjs`) |
| **Build Output (`npm run build`)** | 103 modules transformed; 6 production JS chunks + 8 CSS chunks emitted. |
| **ESLint Status (`npm run lint`)** | **Failing (Exit 1):** 21 errors (`react-hooks/set-state-in-effect` in `AuthApp.tsx`, `react-hooks/refs` in `AssessmentDictation.tsx`), 2 warnings (`App.tsx`). |
| **Automated Tests** | `npm test`: 357/357 pass; `npm run test:voice`: 186/186 pass; `npm run test:e2e`: 12/12 pass (11 target `/demo.html`, 1 targets `/`). |

### Current Production Bundle Baseline (`dist/assets/`)
- **JavaScript:**
  - `AuthApp-*.js`: **323.30 kB** (82.37 kB gzip)
  - `index-*.js`: **221.74 kB** (69.63 kB gzip)
  - `HeadTrackingTester-*.js`: **179.45 kB** (53.36 kB gzip) — lazy-loaded
  - `StudentCoursesScreen-*.js`: **55.63 kB** (14.47 kB gzip) — lazy-loaded
  - `TeacherDashboard-*.js`: **52.92 kB** (12.69 kB gzip) — lazy-loaded
  - `AdminReviewDashboard-*.js`: **36.34 kB** (8.76 kB gzip) — lazy-loaded
- **CSS:**
  - `App-*.css`: **51.07 kB** (9.44 kB gzip) — **pulled into production** via `import '../App.css'` in student/teacher/admin screens!
  - `AuthApp-*.css`: **36.36 kB** (6.58 kB gzip)
  - `StudentCoursesScreen-*.css`: **17.07 kB** (2.82 kB gzip)
  - `TeacherDashboard-*.css`: **15.17 kB** (2.66 kB gzip)
  - `AdminReviewDashboard-*.css`: **13.16 kB** (2.30 kB gzip)
  - `HeadTrackingTester-*.css`: **10.14 kB** (2.45 kB gzip)
  - `index-*.css`: **5.28 kB** (2.01 kB gzip)

---

## 2. Complete Route, Role & Component Inventory

### A. Production Routes (`src/auth/authRouting.ts` & `src/auth/AuthApp.tsx`)

| Route / State | Access Guard | Primary Component(s) | Sub-views / Sections |
|---|---|---|---|
| `/` (Unauthenticated) | Public | `AuthApp` (`AuthCard`, `Brand`, `Field`, `Notice`, `Button`, `Policy`) | `login`, `register`, `email-pending`, `forgot-password`, `terms`, `privacy` |
| `/reset-password` | Recovery URL / token | `AuthApp` (`reset-password` panel) | New password + confirmation form |
| `/student` | Active `student` role | `AssistiveControlProvider` (`role="student"`) -> `AppShell` -> `StudentCoursesScreen` | Tabs via state: `courses` (`StudentCoursesScreen`), `assessments` (`StudentAssessmentsScreen`), `classes`; Drill-down: `StudentCourseLessonsScreen`; Bottom section: Teacher Application CTA (`/teacher/pending`) |
| `/teacher/pending` | `student` without `teacher`/`admin` | `AuthApp` (`AccountBar` + `role-scaffold`) | Application submission form (`subject`, `qualifications`), `pending` summary, `rejected` resubmission form |
| `/teacher` | Active `teacher` role | `AssistiveControlProvider` (`role="teacher"`) -> `AppShell` -> `TeacherDashboard` | Sections: `#teacher-courses`, draft creation `<details>`, `#teacher-content` (modules, lessons, text editor, attachments, review submission), `#teacher-assessments` (create draft, add question), `#teacher-classes` (`ClassManagementPanel`) |
| `/admin` (AAL1) | `administrator` role, `currentLevel !== 'aal2'` | `AuthApp` (`mfaGate`: `loading`, `enroll`, `challenge`, `error`) | TOTP QR/secret enrollment or 6–8 digit verification challenge |
| `/admin` (AAL2) | `administrator` role + server-verified `aal2` | `AssistiveControlProvider` (`role="administrator"`) -> `AppShell` -> `AdminReviewDashboard` | `#admin-user-management` (`AdminUserManagementPanel`), `#admin-teacher-applications` (`TeacherApplicationsPanel`), `#admin-course-reviews` (queue + detail inspector + approve/reject/publish confirmation) |
| `/account/disabled` | `profile.disabled_at !== null` | `AuthApp` (`AccountBar` + `role-scaffold`) | Disabled notice + Sign out |
| `/access-denied` | Unknown route or no active role | `AuthApp` | Error notice + Sign out |

### B. Persistent Assistive Controls in Production (`AppShell` inside `AuthApp.tsx`)
- **`AccountBar`**: Brand, display name, role + email, `إيقاف طارئ` (`stopAssistiveInputs`), `تسجيل الخروج`.
- **`#app-shell-navigation`**: Role-specific navigation bar (`workspaceNavigation[role]`).
- **`WorkspaceVoiceControl`**: Collapsible panel (`hidden={!expanded}`) wrapping `VoiceControl.tsx` (`workspaceMode`) + `VoicePageActionController` (`src/voice/voicePageActions.ts`).
- **`WorkspaceHeadTracking`**: Conditional panel (`{expanded && ...}`) wrapping lazy `HeadTrackingTester.tsx` (`workspaceMode`).
- **`AssessmentDictation`** (`src/education/AssessmentDictation.tsx`): Embedded inside `StudentAssessmentsScreen` for `short_answer` questions only.

### C. Demo-Only Surface (`/demo.html`, excluded from production build)
- `src/demo.tsx` -> `AssistiveControlProvider` (`role="demo"`) -> `src/App.tsx` -> `NavigationPage.tsx`, `HelpGuide.tsx`, `VoiceControl.tsx`, `HeadTrackingTester.tsx`.
- Pages: `home`, `courses`, `course-detail`, `lesson`, `schedule`, `progress`, `exams`, `exam`, `control-center`, `settings`.

---

## 3. CSS Architecture & Complete Stylesheet Inventory

| File | Lines | Bytes | Role & Findings |
|---|---|---|---|
| `src/index.css` | 181 | 6,524 | Global design tokens (`:root`), base reset, reduced-motion global rule, demo banner. Cleanest file, but tokens are overridden downstream. |
| `src/App.css` | 466 | 57,567 | Demo shell + shared legacy education classes (`.destination-page`, `.exam-card`, `.action-confirmation`). **Imported into production screens, bloating CSS bundle by ~51 kB.** |
| `src/auth/AuthApp.css` | 361 | 27,261 | Auth + shared management styles. Contains **3 stacked override layers** (original, Phase 1, Phase 2) redefining the same selectors multiple times. |
| `src/auth/AppShell.css` | 129 | 4,985 | Authenticated shell, sticky bar, nav tabs, fixed bottom assistive dock (`max-height: min(68svh, 620px)`). Contains `[aria-current='page']` bug. |
| `src/education/StudentExperience.css` | 352 | 19,360 | Student workspace styles; ends with global `!important` font-size overrides (`L351–352`). |
| `src/education/TeacherWorkspace.css` | 133 | 16,654 | Teacher dashboard & class management styles; inherits/overrides `AuthApp.css` & `App.css`. |
| `src/education/AdminReviewWorkspace.css` | 125 | 14,550 | Admin review & user management styles; uses undefined `--focus` fallback (`var(--focus, #155eef)` on L96, inconsistent with `--focus-ring: #694888`). |
| `src/VoiceControl.css` | 90 | 8,509 | Voice panel styles with **3 stacked override layers** and small `10px–12px` labels. |
| `src/HeadTrackingTester.css` | 118 | 11,546 | Head tracking UI with **3 stacked override layers**, `10px` helper text, and `#71837e` on `#e8f4f2` (`3.55:1` contrast failure). |
| `src/assistive/assistiveControl.css` | 42 | 1,578 | Workspace voice dock heading/panel rules; reused accidentally by `WorkspaceHeadTracking`. |
| `src/HelpGuide.css` | 28 | 2,370 | Demo help modal styles with 3 stacked override layers. |

---

## 4. Current Design, UX & Technical Debt Report

### Visual & UX Problems
1. **Fragmented Identity Between Demo & Production:** Demo (`App.tsx`) looks like a cohesive modern SaaS learning dashboard (fixed sidebar, sticky frosted topbar, hero continue-learning card with subtle code illustration, weekly progress chart, upcoming quizzes, right assistive rail). Production (`AuthApp.tsx`) drops all of that into a plain flat vertical page with a heavy bottom-pinned bar (`app-shell-assistive-dock`).
2. **Broken Active Navigation State:** `AuthApp.tsx` sets `aria-current="location"`, while `AppShell.css` styles `[aria-current='page']`. Live verified: active tab looks identical to inactive tabs.
3. **Intrusive Bottom Assistive Dock:** Expanding Voice or Head Tracking covers **68% of viewport height (`612px / 900px`)** over the workspace, obscuring content and blocking `HeadTrackingTester`'s `elementFromPoint` target discovery.
4. **Confusing Duplicate Control Labels:** Expanding voice shows two buttons labeled `إخفاء التحكم الصوتي`—one keeps the mic on, one disables it.
5. **Missing Student Dashboard & Account Settings:** Students land straight in the course list with no greeting/overview, no schedule, no consolidated progress/exam history view, and no UI for `authService.updateDisplayName` or MFA recovery codes.
6. **Incomplete Teacher Authoring UX:** No list of existing draft assessments, no assessment publish button (`publish_assessment_version` RPC unused in UI), no way to create `v2` of a published/rejected course, and locked placeholder cards appear even when scrolling to `#teacher-content`.
7. **Absence of Visual Hierarchy & Iconography in Production:** Production dashboards rely almost exclusively on stacked white bordered rectangles (`management-panel`, `exam-card`) with minimal visual anchors, no empty-state illustrations, and raw Unicode fallback `'◇'`.

### Technical & Accessibility Debt
- **Missing `<Suspense>` Boundaries:** Lazy components (`HeadTrackingControl`, `StudentCoursesScreen`, `TeacherDashboard`, `AdminReviewDashboard`) suspend up to `src/main.tsx`. Live verified: first click on `إعداد تتبّع الرأس` flashes the full-screen loader and resets `expanded` to `false`.
- **Voice Registry Drift:** 9 student intents in `COMMAND_REGISTRY` plus `help`, `available-commands`, `cancel` are unregistered in `src/assistive/roleActions.ts`.
- **320px Horizontal Overflow:** `.student-course-search input` overflows `320px` viewports (`scrollWidth: 386px`) due to missing `width: 100%; min-width: 0;`.
- **Contrast & Typography Violations:** `.head-focus-readout span, small` fails WCAG 2.1 AA (`3.55:1`); `AuthApp`, `VoiceControl`, and `HeadTrackingTester` contain `10px–14px` text despite the `18px` platform readability standard.
- **ESLint Failures:** 21 React 19 compiler/hooks errors (`set-state-in-effect` and `react-hooks/refs`).
- **Missing Skip Link:** `AppShell` has no "تخطي إلى المحتوى الرئيسي" link for keyboard/switch users.
