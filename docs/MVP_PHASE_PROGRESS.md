# MVP delivery phase progress

**Last updated:** 12 November 2026 (Africa/Cairo)  
**Current gate:** Phase 4 — authenticated student, teacher, and administrator journeys.  
**Readiness:** Not ready for a pilot yet. Phases 1–3 are accepted from combined user-reported and repository evidence. Phase 4 has not met its end-to-end UI acceptance gate, so phases 5–7 are not declared complete.

## Phase gates and status

The repository previously listed phase names but did not define detailed acceptance criteria. The criteria below make those gates explicit from the phase names, security model, and MVP scope; they are not presented as verbatim text from a separate original plan.

| Phase | Acceptance gate | Status | Evidence and remaining work |
| --- | --- | --- | --- |
| 1. Local Supabase setup and app connection | Local Auth, REST, Storage, and app configuration respond; local versus hosted target is established. | **Passed (combined evidence)** | Prior workspace report recorded Auth/REST/Storage/Studio/Mailpit checks and a private-bucket upload/download/delete smoke test. User confirmed the local PostgreSQL container was working. The Storage smoke test used service-role authorization and does not prove Storage RLS. |
| 2. Database and RLS | Latest migrations are applied locally; schema, seed, and RLS/role tests all pass; answer keys stay private; admin operations require AAL2. | **Passed (user-reported)** | User reports migration `20261112000000_freeze_assessments_on_submitted_courses.sql` applied successfully and `schema_contract`, `seed_contract`, and `rls_behavior` passed **119/119**. This session did not re-run PostgreSQL/pgTAP. The SQL files wrap fixtures in transactions and roll back. Source and Node contract tests also pass here. |
| 3. Isolated test environment | Database verification runs only against the local stack; pgTAP fixtures are rolled back; no hosted project or real account data is used. | **Passed for database suite** | User-reported runs targeted local Supabase. Each SQL contract file begins a transaction, calls `finish()`, and rolls back; the behavior suite creates test identities inside that transaction. No cloud deployment or reset was used. A separate disposable browser-journey tenant/account set has not been verified. |
| 4. Student, teacher, and administrator journeys | Actual authenticated UI flows work against local Supabase: student browse/lesson/assessment/review; teacher application, approval, authoring and submission; administrator AAL2 review/publish; denied roles remain denied. | **In progress — acceptance not met** | Current `npm.cmd test` passes **179/179** and covers providers, routing, UI source contracts, RLS contract source, and AAL2 provider checks. It does not exercise the complete role journeys in a browser. Computer-use browser access returned `The browser access host is unavailable`. Local integration scripts were not run because their cleanup deletes the temporary identities they create, conflicting with the no-delete constraint. No real messages were sent. |
| 5. Voice, head tracking, and accessibility | Keyboard-only operation and screen-reader announcements work across role flows; WCAG 2.2 AA checks include focus, labels, contrast, and reduced motion; camera/microphone paths are exercised where available. | **Not started — gated by Phase 4** | Source inspection shows semantic controls, visible focus rules, status announcements, and reduced-motion CSS. These are not an accessibility audit. No browser keyboard session, screen reader, contrast measurement, microphone, or camera session was completed in this turn. |
| 6. Error and performance fixes | User-visible failures recover safely; production build has no oversized-chunk warning; answer-key fixtures are absent from production assets. | **Implementation done; phase gate not evaluated** | Lazy loading and a development-only demo entry were added. The latest build completed with no Vite chunk warning; largest emitted JavaScript chunks are `AuthApp` **252.46 kB** and the shared entry **221.74 kB**; MediaPipe is **175.04 kB** and is only reachable from the local demo entry. A search of the generated production JS for `prog-q1`, `correctAnswer`, and `answer key` returned no matches. This is build artifact evidence, not browser performance measurement. Phase acceptance remains gated until Phase 5. |
| 7. MVP demo readiness | Repeatable role-based pilot demonstration, isolated demo identities/data, security checks, and accessibility/performance gates are all complete. | **Not started — gated by prior phases** | No final end-to-end role demonstration or pilot account setup was performed. |

## Verification performed in this session

- `npm.cmd test`: **179 passed, 0 failed** after the application-entry and code-splitting changes.
- `npm.cmd run lint`: **passed** after adding a targeted entrypoint suppression for `react-refresh/only-export-components`.
- `npm.cmd run build`: passed after splitting. No bundle-size warning. Output sizes are recorded in the Phase 6 row above.
- Production asset scan: no JavaScript asset contained the demo question marker `prog-q1`, `correctAnswer`, or `answer key` after moving the demo app to `demo.html` / `src/demo.tsx`.
- User-reported database verification: migration applied and `schema_contract`, `seed_contract`, `rls_behavior` **119/119 PASS**. Exact per-file counts were not supplied in the user message; source currently plans 12 schema + 12 seed + 95 behavior assertions.
- No `db reset`, database deletion, file deletion, Docker volume operation, cloud deployment, or real message was performed.

## Concurrency review: assessment editing versus course submission

The migration serializes assessment writes and course workflow transitions with the same transaction-scoped advisory lock. `set_assessment_answer_key` takes the lock before reading/locking its parent course version. `submit_course_version_for_review`, review, and publish RPCs take the same lock before acquiring workflow row locks. Statement and row triggers cover direct table writes, and parent version rows are locked in UUID order when a write can move content between parents. This ordering is designed to make the edit and submission transactions serialize and avoid inconsistent review content.

The current pgTAP assertions verify that writes are rejected after submission and the Node contract test checks lock statements and ordering. **Neither test starts two concurrent PostgreSQL sessions.** Therefore a real edit-versus-submit race has not been tested and is not claimed as covered. Acceptance requires a disposable local database test with two sessions and both possible lock orderings, confirming either the edit commits before submission or is rejected after submission, with no partial or post-submission key change.

## Security and accessibility notes

- The production browser app uses the authenticated Supabase provider; answer keys remain in the private schema and feedback is returned only after a submitted owned attempt (or AAL2 admin review), according to the RLS design and passing user-reported pgTAP suite.
- Demo assessments intentionally contain answer keys for local practice. They now load only through the separate local `demo.html` entry and are absent from the production build assets. Keep that entry out of any deployment artifact.
- Admin UI/provider paths check the live AAL2 level before privileged reads and decisions; server RPCs also enforce AAL2. End-to-end admin login/challenge was not exercised here.
- Existing semantic markup and focus styles are evidence of implementation intent only. WCAG 2.2 AA conformance has not been established.

## Files changed in this continuation

- `src/main.tsx` — lazy-loaded authenticated entry and accessible loading state.
- `src/auth/AuthApp.tsx` — lazy-loaded student, teacher, and admin role screens.
- `src/App.tsx` — lazy-load the optional head-tracking tester.
- `src/demo.tsx`, `demo.html` — isolate local demo content from production entry.
- `tests/authUi.test.mjs` — assert the demo entry is separate from authenticated production entry.
- `docs/MVP_PHASE_PROGRESS.md` — phase gates, evidence, and limitations.

## Next gate

Phase 4 is the active gate. The browser automation bridge was unavailable in this session, and integration-script cleanup would delete temporary Auth identities. Continue only when an isolated local browser-test setup can run the role journeys without deleting user data. Then run the actual concurrency test, complete the WCAG 2.2 AA keyboard/screen-reader checks, measure browser startup/performance, and perform the final demo-readiness review in order.
