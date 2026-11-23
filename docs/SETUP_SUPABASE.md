# Local Supabase setup

## Environment needed

- Docker Desktop running Linux containers. A per-user installation is the narrower Windows setup; first-time WSL 2 activation can still require administrator action/restart. Check Docker's [current Windows prerequisites and installation modes](https://docs.docker.com/desktop/setup/install/windows-install/) before changing system settings.
- Node.js/npm is already present in this workspace. `npx` can invoke the Supabase CLI without adding it to `package.json` or installing a global binary.
- No hosted project reference or credentials are needed.

The user reports Docker Desktop, Docker Engine, Compose, WSL2, and Ubuntu are installed and working on Windows. In the repository execution session used for verification on 2026-11-09, however, `docker` was not on `PATH`, common Docker Desktop executable paths were absent, and `wsl.exe --status` returned `E_ACCESSDENIED`. `npx --yes supabase@latest --version` did not return a verifiable version. PostgreSQL, `psql`, and pgTAP therefore remain unverified in that session. Supabase CLI's database test command provides pgTAP in the local test runner. See [DATABASE_VERIFICATION_REPORT.md](./DATABASE_VERIFICATION_REPORT.md) for the exact checks and outcomes.

## Safe, local-only run

Open PowerShell in the repository root, start Docker Desktop, then run these commands in order:

```powershell
npx --yes supabase@latest start
npx --yes supabase@latest db reset
npx --yes supabase@latest db lint
npx --yes supabase@latest db query --file supabase/seed.sql
npx --yes supabase@latest test db
npx --yes supabase@latest migration up
npx --yes supabase@latest migration up
npx --yes supabase@latest test db
npx --yes supabase@latest stop
```

The CLI uses the local stack by default; do not add `--remote`, link a hosted project, or provide a database URL. Confirm the CLI reports a local target before database operations. `db reset` intentionally destroys and recreates only this disposable local database, replays all migrations, and runs the configured seed. `db lint` checks the resulting local schema. The following `db query` applies the seed a second time to check duplicate-safe `ON CONFLICT` behavior. Repeating `migration up` should report no pending migration because the migration ledger tracks the applied version. The second `test db` confirms reset/seed results remain stable. Supabase documents `db reset` as a local rebuild and `test db` as a local pgTAP runner; see [CLI reset](https://supabase.com/docs/reference/cli/supabase-db-reset), [CLI database testing](https://supabase.com/docs/reference/cli/supabase-test-db), and [local vs. hosted targets](https://supabase.com/docs/guides/local-development/local-and-hosted-projects).

The SQL suite comprises `schema_contract.test.sql`, `seed_contract.test.sql`, and `rls_behavior.test.sql`. The behavioral file creates the five requested roles (plus a second teacher to test boundaries), sets isolated JWT claims, checks RLS and RPC behavior, and rolls fixtures back. Storage tests exercise `storage.objects` RLS and attachment metadata using a real local database. They do not transfer binary bytes through the Storage HTTP API; after pgTAP passes, an API-level upload/download smoke test is still recommended.

## Admin bootstrap

The migration intentionally creates no administrator identity. Before any admin workflow can be used, an operator must create/verify a dedicated Auth account through a controlled process, configure and require MFA/AAL2, then provision its initial administrator role through a separately reviewed operator-only database procedure. Never add an admin role to public signup metadata, the browser bundle, or development seed.

## Hosted environments

Do not link this checkout or run hosted/remote database commands as part of local validation. Production configuration and credentials must remain outside source control and need a separate reviewed migration and backup plan.
