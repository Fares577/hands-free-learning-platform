# Browser progress migration strategy

## Existing data

The current demo stores progress under `hands-free-learning-platform.learning-progress.v1` in browser `localStorage`. The object includes completed lesson IDs, exam attempts (answers and score), and up to 20 activity summaries. It has no authenticated user ID, server timestamp guarantee, or cross-device identity. It must be treated as untrusted client data.

## Proposed opt-in import

1. Add an explicit, authenticated migration screen only after auth is implemented. Show which browser data will be imported and offer skip/export/clear choices.
2. Validate the existing version and allowlisted demo IDs in the client for clear feedback, then revalidate every value on the server. Never trust client percentages, total scores, timestamps, or activity descriptions.
3. Map known lesson IDs and exam IDs through `source_key`. Import valid lesson completions as `source='legacy_import'`. Preserve each submitted attempt with `origin='legacy_import'` and an idempotency key scoped to the new account; retain the submitted answers but mark imported score as unverified unless it is recomputed against the mapped immutable assessment version.
4. Do not create enrollment, class membership, teacher identity, review decisions, or completion for unknown content. Do not merge data between browser profiles or accounts.
5. Make retries idempotent with a server-side unique import key and return row-level counts/errors. Keep the browser copy until the user confirms a successful import; only then offer local clearing.
6. Give the user an export and deletion path. Define retention and support procedures before production migration.

There is no import RPC/client implementation in this phase. The schema includes source and origin markers to support a later reviewed workflow. Local demo data is not sent anywhere today.
