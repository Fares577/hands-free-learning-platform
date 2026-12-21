# Authentication Backend Setup

## Local setup

The current local config enables email confirmations. Supabase Local captures outgoing confirmation and recovery mail in Mailpit at `http://127.0.0.1:54324`; no email leaves the machine. The Auth service requires only:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Use the local API URL and anon/publishable key from `npx.cmd --yes supabase@3.1.0 status`. Do not add a service-role key to a `VITE_` variable, the browser bundle, or a committed `.env` file. The SDK's built-in session persistence and refresh are enabled; do not add a second token store.

Before allowing signups, configure a valid local redirect in `[auth].site_url` / `additional_redirect_urls`. For a hosted project, configure a real SMTP provider, sender identity, production site URL, and explicit reset/confirmation redirect allowlist. Do not use broad wildcard redirects. The built-in local Mailpit SMTP is for development only.

The source Supabase configuration is for repository development, not the destructive integration-test reset path. For integration tests, prepare a fresh isolated test project and run them only through:

```powershell
npm.cmd run prepare:test:supabase
# Set SUPABASE_TEST_WORKDIR to the temporary path printed above.
npx.cmd --yes supabase@3.1.0 start --workdir $env:SUPABASE_TEST_WORKDIR
npx.cmd --yes supabase@3.1.0 db reset --workdir $env:SUPABASE_TEST_WORKDIR
npm.cmd run test:auth
npm.cmd run test:db
```

See [`SETUP_SUPABASE.md`](./SETUP_SUPABASE.md) for the disposable workdir guard, Storage suite, cleanup, and troubleshooting. The generated test copy contains the current migration; no production credential or hosted project is used.

Auth and Storage test accounts are random per-run identities and are cleaned up by the local integration harness. No fixed passwords are checked into the repository. Do not manually export a service-role key or run these tests against the repository's default stack.

`test:db` executes pgTAP fixtures transactionally; the explicit reset above applies only to the isolated test copy.

## First administrator provisioning

There is intentionally no public admin-signup path, seed admin, fixed password, or callable bootstrap RPC. An authorized operator must use a controlled Auth Admin channel to create and confirm the dedicated account, enroll and verify a TOTP factor, and then provision its role through a direct database operator session. Use a managed password vault for the account password; never place it in source or a test fixture.

After replacing `<verified-auth-user-uuid>` with the operator-created identity, run this SQL as the database owner in a reviewed maintenance session:

```sql
begin;
select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hands-free-learning-platform:first-administrator', 0));
do $bootstrap$
declare
  v_user_id uuid := '<verified-auth-user-uuid>'::uuid;
begin
  if exists (select 1 from public.user_roles where role = 'administrator' and revoked_at is null) then
    raise exception 'An active administrator already exists.';
  end if;
  if not exists (
    select 1
    from auth.users u
    join public.profiles p on p.id = u.id
    where u.id = v_user_id
      and u.email_confirmed_at is not null
      and p.email_verified_at is not null
      and p.disabled_at is null
      and exists (
        select 1 from auth.mfa_factors f
        where f.user_id = u.id and f.status = 'verified' and f.factor_type = 'totp'
      )
  ) then
    raise exception 'A verified, enabled Auth user with verified TOTP is required.';
  end if;
  insert into public.user_roles(user_id, role) values (v_user_id, 'administrator');
end;
$bootstrap$;
commit;
```

Review and retain the operator-session audit trail. After provisioning, verify that an `aal1` administrator session is denied and an `aal2` session can use only the intended administrative RPCs. Do not execute this snippet for application tests. It is a one-time operator procedure, not a migration.

## Production checks before launch

- Configure SMTP, redirect allowlists, password policy, and Auth rate limits for the deployed project.
- Require the administrator account to enroll TOTP before granting its database role.
- Test challenge/verification and backup-factor recovery with the operator.
- Keep the service-role key exclusively in a trusted operations environment.
- Confirm database backup, account deletion/retention, and email change procedures separately.
