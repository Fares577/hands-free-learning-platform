# Codex Engineering Context

## Purpose and stack
- Arabic, RTL-first hands-free learning platform for students with motor disabilities; supports student, teacher, and administrator workflows with keyboard/pointer, voice, and experimental head tracking.
- React 19, TypeScript 6, Vite 8; Supabase JS 2 (PostgreSQL, Auth, Storage); MediaPipe Tasks Vision. See `package.json` for exact versions.

## Architecture and entry points
- Production entry: `src/main.tsx` lazy-loads `src/auth/AuthApp.tsx`. The separate `src/App.tsx` is a demo; keep it out of production.
- Authenticated shell, role routing, sign-in/session handling, MFA gate, and persistent voice control: `src/auth/AuthApp.tsx`; shell styles in `src/auth/AppShell.css`.
- Feature UI is mainly under `src/education/`; Supabase-backed data access/providers are under `src/data/`; assistive input and role command registry are under `src/assistive/`.
- Prefer existing feature providers and command/action registries. Keep changes local to the requested feature; avoid broad refactors.

## Roles and feature status
- Student: courses/progress, course lessons, assessments/attempts, and classes are implemented in the authenticated workspace. Relevant screens include `StudentCoursesScreen.tsx`, `StudentCourseLessonsScreen.tsx`, and `StudentAssessmentsScreen.tsx`.
- Teacher: course/version workflow, draft content and assessment authoring, and class management are implemented. Main screens include `TeacherDashboard.tsx` and `ClassManagementPanel.tsx`.
- Administrator: teacher application and course review workspace exists in `AdminReviewDashboard.tsx`; administrator access requires server-confirmed AAL2.
- These are implemented workflows, not evidence that a configured live Supabase environment or production deployment has been verified. Check feature-specific tests and providers before changing behavior.
- Head tracking has an adapter/experimental integration; do not treat it as a completed, production-validated input mode.

## Supabase, database, and security
- Local browser config uses `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; never expose a service-role key in frontend code or commit secrets.
- `supabase/migrations/` is the authoritative schema/security history. Current schema naming is versioned (for example, course versions/modules, assessments, enrollments/invitations); do not assume older conceptual entity names match it.
- Preserve existing migrations, RLS policies, RPC contracts, provider behavior, and role checks. Do not access or expose private assessment answer keys from student-facing code. Do not invent tables/RPCs or bypass server authorization.
- Authenticated administrator features require MFA/AAL2; role membership alone is insufficient.

## Accessibility and RTL requirements
- Preserve Arabic content and RTL layout; use logical CSS properties for direction-aware spacing/layout.
- Maintain visible labels and focus, keyboard and pointer operation without camera/microphone, and reduced-motion support. Keep primary targets at least 56px and secondary targets at least 48px where established; body text should remain readable (18px where practical).
- Voice is opt-in and must act only on registered, currently available actions. Preserve confirmation steps. Emergency stop must stop assistive inputs. Camera processing is local; do not add upload/retention behavior.

## Commands and verification
- `npm run dev` — local Vite server.
- `npm run build` — TypeScript build, Vite production build, and check that demo code is excluded.
- `npm run lint` — ESLint.
- `npm test` — Node unit tests; `npm run test:e2e` — Playwright browser suite.
- Optional local integration suites: `npm run test:auth`, `npm run test:storage`; voice tests: `npm run test:voice`.
- In the latest recorded teacher-workflow verification, build, unit tests, browser tests, and lint completed; lint reported two existing hook-dependency warnings in demo `src/App.tsx`. Re-run relevant checks after changes; these results are not a guarantee about the current environment.

## Known cautions
- The root README is still generic Vite starter text; rely on source, providers, migrations, tests, and this file for project-specific context.
- A prior end-to-end rerun encountered a transient network error before the full suite passed. Distinguish environment flakiness from reproducible product failures.
- Worktree may contain untracked audit reports, artifacts, or temporary test files. Inspect `git status` before staging; do not delete unrelated files.

## Token-efficient task rules
- Read this context first.
- Inspect only files directly related to the current task; do not rediscover or summarize the whole architecture or reread unrelated features.
- Avoid unnecessary refactoring and repeated reports of completed work. Keep narration brief and implement directly.
- Run targeted tests first, expanding coverage when risk requires it.
- Never trade correctness, security, or accessibility for fewer tokens.
