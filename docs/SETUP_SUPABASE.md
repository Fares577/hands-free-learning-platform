# Isolated Supabase integration tests

This repository has a disposable local Supabase test project. It copies the current migrations and SQL tests into a new directory under the operating system temporary directory. It uses project id `hands-free-learning-platform-disposable-test`, dedicated local ports, a safety marker, byte-for-byte migration/test checks, and disables automatic seed data. The test runners refuse the repository's Supabase directory, stale SQL copies, non-loopback API URLs, and non-dedicated API ports.

No hosted project reference, account, or production credential is required. Do not link this repository to a hosted project. Never pass `--remote`, a remote database URL, or production environment variables to these tests.

## Prerequisites

- Node.js/npm from the project setup.
- Docker Desktop using Linux containers and Docker Engine available to the current shell.
- Available local ports: API `55431`, database `55432`, shadow database `55430`, Studio `55433`, local mail web UI `55434`, local SMTP `55435`, analytics `55437`.
- Supabase CLI **3.1.0**, invoked through `npx.cmd`; the runner pins this version without adding a package to the application dependencies. CLI v3 requires the `[local_smtp]` config section used by the generated test project. See the [official v3.1.0 release](https://github.com/supabase/cli/releases/tag/v3.1.0).

The repository itself has no linked project metadata. Its integration runner creates the test copy separately and passes only sanitized process environment variables to the CLI, removing inherited `SUPABASE_*` values that could redirect or alter configuration.

## Prepare and start the isolated project

From PowerShell at the repository root:

```powershell
npm.cmd run prepare:test:supabase
$env:SUPABASE_TEST_WORKDIR = '<copy the temporary path printed by the preparation command>'
npx.cmd --yes supabase@3.1.0 start --workdir $env:SUPABASE_TEST_WORKDIR
```

Preparation does not change migrations or the source `supabase/seed.sql`. The generated config disables seed execution, uses only the dedicated ports, and contains copies of migrations and pgTAP tests. Keep the printed temporary path for the remaining commands.

### Database reset

Only reset the generated temporary project. First check the path and marker:

```powershell
$env:SUPABASE_TEST_WORKDIR
Test-Path (Join-Path $env:SUPABASE_TEST_WORKDIR '.hands-free-learning-platform-disposable-test')
npx.cmd --yes supabase@3.1.0 db reset --workdir $env:SUPABASE_TEST_WORKDIR
```

`db reset` destroys and rebuilds the selected local test database, applies its copied migrations, and leaves automatic seed data disabled. Do not run `db reset` from the repository root. Starting a fresh test copy and resetting that copy is the reproducible baseline.

## Run database, Auth, and Storage tests

```powershell
npm.cmd run test:db
npm.cmd run test:auth
npm.cmd run test:storage
```

The PostgreSQL suite runs `schema_contract.test.sql`, `seed_contract.test.sql`, and `rls_behavior.test.sql` through pgTAP. It checks schemas, RLS, course/lesson access, assessment attempts and private answer keys, student progress, role/RPC boundaries, and administrator AAL2 requirements, including unauthorized cases. Each pgTAP file runs transactionally and rolls back its fixtures.

Auth and Storage suites create random, per-run test users and records; there are no fixed test accounts or stored passwords. Auth checks email confirmation, student role assignment, TOTP/AAL2, and denied unauthorized actions. Storage checks private bucket and object access, upload validation, and unauthorized read/write rejection. Cleanup targets only random IDs, object paths, and email messages created by that run. The runner restricts the API and Mailpit to loopback and supplies only the local service key to the test process; it never prints the key. If a process is forcibly terminated, use the run's random fixture prefix/IDs from its output to review only those local test records before cleanup.

The storage integration's SQL fixtures run with the generated test directory as the CLI working directory. The runner rejects missing workdir before starting any CLI command and checks SQL copies before connecting.

## Browser coverage and required authenticated journeys

Run the current browser suite with:

```powershell
npm.cmd run test:e2e
```

Playwright uses one local Chromium worker and an allocated loopback Vite port. The current suite verifies the production authentication entry and demo isolation, accessible navigation, microphone/camera opt-in, denial and recovery, emergency stop, and responsive navigation. **It does not sign into seeded Supabase accounts and does not verify authenticated role journeys.** Do not count its demo flows as database-backed success.

The next browser integration work requires a disposable Auth/data fixture provisioner and must cover:

- Student: sign in, open a published course and lesson, complete the learning activity, submit a published assessment, and observe saved progress.
- Teacher: sign in, open the teacher workspace, create/manage a draft course and lesson, then view student progress for an authorized class.
- Administrator: sign in at AAL1 and confirm administrative actions are blocked; enroll/verify TOTP, confirm AAL2, perform an authorized review, and confirm an unauthorized role cannot do so.

No persistent credentials or real passwords belong in this repository. Until the fixture provisioner and journeys exist, the above are a coverage plan, not executed tests.

## Stop and clean up

Stop only the disposable project by using its temporary workdir:

```powershell
npx.cmd --yes supabase@3.1.0 stop --workdir $env:SUPABASE_TEST_WORKDIR
```

Stopping normally preserves local volumes for a later run. To discard this disposable project's local database volumes, first verify the workdir and marker again, then run:

```powershell
npx.cmd --yes supabase@3.1.0 stop --no-backup --workdir $env:SUPABASE_TEST_WORKDIR
```

Do not use `stop --all`. The CLI documents `--no-backup` as deleting local data volumes, so use it only for this marked disposable project. Do not remove arbitrary files from the system temp directory.

## Troubleshooting

- **Docker not found / daemon unavailable:** start Docker Desktop, ensure Linux containers are selected, then open a shell that can run `docker info`. Do not attempt database reset until the local engine is available.
- **Port already in use:** stop the specific disposable project or resolve the conflicting local service; do not change ports in a copied config because the preflight intentionally refuses other ports.
- **No test workdir:** rerun `npm.cmd run prepare:test:supabase`, then set `SUPABASE_TEST_WORKDIR` to the newly printed path in the same PowerShell session.
- **Stale migration/test copy:** prepare a new workdir. The runner checks exact filenames and bytes against current tracked SQL.
- **Auth email not received:** check that the isolated local stack is running and use its local Mailpit service. The test runners refuse non-loopback Mailpit/API URLs.
- **CLI config rejects `[inbucket]`:** use the generated `[local_smtp]` configuration and pinned CLI version; do not copy the repository config by hand.
- **Browser sign-in integration is missing:** expected for now. The current Playwright suite is not authenticated; do not supply production credentials to make it pass.
