# Authentication Backend Architecture

## Scope

This phase adds a Supabase Auth service boundary and local integration coverage. It does not add registration or sign-in UI, OAuth, or an application server. The frontend service uses the Supabase publishable/anon key only; all authorization remains in PostgreSQL grants, RLS, checked RPCs, and Supabase Auth.

## Identity and student signup

`auth.users` is the identity source. The existing `private.sync_auth_user_profile()` trigger creates the matching `profiles` row and a single active `student` role. It deliberately ignores every role field in user metadata. Signup submits only `display_name`; it does not ask for disability or health information. Auth email confirmation is enabled in `supabase/config.toml`, and the database authorization helpers require `profiles.email_verified_at` and a non-disabled profile for ordinary student/teacher capabilities.

The Auth service provides email/password signup and sign-in, global sign-out, session access/change notifications, password reset, and password update. `@supabase/supabase-js` owns session persistence and refresh; application code does not copy passwords or tokens into local storage, database rows, or logs. The client is configured only from `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

## Teacher application lifecycle

A teacher applicant first signs up through the same student-only path and verifies the email. After sign-in, the service calls `public.request_teacher_application`; the RPC derives the applicant from `auth.uid()` and the database confirms the verified student role. The client cannot submit `applicant_id`, status, reviewer, or a teacher role.

The application is visible only to its owner and an AAL2 administrator. A pending application does not grant teaching permissions. `private.is_approved_teacher()` additionally requires an active teacher role and an approved application. Only the administrator review RPC can approve the application and grant the teacher role, and that RPC requires AAL2.

A rejected applicant can edit and resubmit the same row through `public.resubmit_teacher_application`. The forward migration updates only the authenticated applicant's rejected application, clears the old decision, and returns it to pending. It never grants a role. The unique pending index prevents parallel duplicate applications. A pending or approved application cannot be resubmitted through this function.

## Administrator and MFA boundary

Public signup always creates a student. Direct role table writes are not granted to authenticated users. Role changes and teacher approvals require an active database administrator role and an `aal2` JWT; a password-only `aal1` session remains insufficient. The service exposes Supabase TOTP enrollment, challenge, verification, factor listing/removal, and current/next AAL inspection for a future UI. TOTP factor verification does not itself grant administrator status.

The backend exposes Supabase TOTP and recovery-code methods. Recovery-code generation is an experimental Supabase JS feature: it requires an AAL2 session plus a verified TOTP factor, returns plaintext codes once, and must only be surfaced to the user once by the future UI. The recovery-code verification path upgrades the session to AAL2 and each code is single-use. The test suite checks the local Auth server supports these endpoints. Never log codes or TOTP secrets, and never store them in the application database or source control. A second independent TOTP factor is also a useful backup.

## Access and account state

The service never accepts a caller-supplied user ID for its own profile, role, or application reads. Its account snapshot filters by the ID returned from `auth.getUser()`, while RLS remains the actual enforcement boundary. Other users' profiles and applications are hidden by RLS. Profile `disabled_at` is checked by database authorization helpers; a disabled profile may still authenticate at the Auth layer, but protected database and Storage operations are denied. Supabase Auth bans also prevent normal sign-in.

## Local integration testing

`scripts/auth-api.integration.mjs` talks to local Auth, PostgREST, and Mailpit over HTTP. It creates uniquely named, temporary student accounts only, confirms email through Mailpit, exercises a real TOTP factor, password recovery, role/RLS checks, and a rejected-application retry, then removes only identities and records it created. Its service-role key is accepted only when the configured API URL and Mailpit host are loopback addresses and is never printed or written to a file.

The existing pgTAP behavior suite uses database-only identities inside a transaction and rolls the transaction back. Those fixtures do not create persistent Auth accounts or credentials.