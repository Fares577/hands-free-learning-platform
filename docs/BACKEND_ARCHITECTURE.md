# Backend architecture proposal

## Current boundary

The application is still a browser-only demo. `src/data/educationProvider.ts` exposes the current course, assessment, and schedule fixtures through `EducationCatalogProvider`; `src/education/progressStore.ts` still stores learner progress in the browser's `localStorage`. This change creates a Supabase/PostgreSQL design and keeps the seam for a later provider. It does not add the Supabase SDK, auth UI, or network calls.

## Intended request flow

1. Supabase Auth owns identity and verified email state.
2. A database trigger creates a minimal profile and the student role. User metadata cannot assign a privileged role.
3. The app selects a future remote catalog provider after an authenticated backend phase; current screens remain on the local provider.
4. RLS filters every table read by the active user. Workflow RPCs validate roles and ownership, then perform protected multi-row writes atomically.
5. Private Storage objects are served only to an authorized class member, learner with access to a published course, or the owning teacher working on a draft.

## Domain boundaries

- Identity/authorization: profiles, role grants, teacher applications.
- Teaching groups: classes, join-code hashes, invitations, enrollment requests, course assignments.
- Catalog/content: courses and immutable course versions, modules, lessons, lesson blocks, attachments, assessments and immutable assessment versions.
- Learner records: attempts and answers, lesson completions, progress summaries, activity events.
- Governance: reviews, audit log, role/application workflows.

Course and assessment versions are append-only once published. Correct answers live in the unexposed `private` schema. The browser receives only question content/options and may request a review after its own attempt is submitted.

## Deliberately deferred

No client integration, sign-in screens, teacher/admin interface, production project link, migration execution, or production seed is included. Production deployment requires project-specific review of policies, operational backup/retention decisions, and a real PostgreSQL/Supabase validation run.
