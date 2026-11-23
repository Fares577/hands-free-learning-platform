# Authentication Backend Setup

## Local setup

The current local config enables email confirmations. Supabase Local captures outgoing confirmation and recovery mail in Mailpit at `http://127.0.0.1:54324`; no email leaves the machine. The Auth service requires only:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Use the local API URL and anon/publishable key from `npx.cmd supabase status`. Do not add a service-role key to a `VITE_` variable, the browser bundle, or a committed `.env` file. The SDK's built-in session persistence and refresh are enabled; do not add a second token store.

Before allowing signups, configure a valid local redirect in `[auth].site_url` / `additional_redirect_urls`. For a hosted project, configure a real SMTP provider, sender identity, production site URL, and explicit reset/confirmation redirect allowlist. Do not use broad wildcard redirects. The built-in local Mailpit SMTP is for development only.

Apply schema changes without resetting the database:

```powershell
npx.cmd supabase migration up --local
```

This is an additive forward migration that adds `public.resubmit_teacher_application(text,text)`. Do not run `supabase db reset` for it.

## Real local Auth integration

Keep credentials in the current PowerShell process only. Load the values from local `supabase status` without saving them to a file, then run:

```powershell
$env:SUPABASE_URL = 'http://127.0.0.1:54321'
$env:SUPABASE_ANON_KEY = '<local anon key>'
$env:SUPABASE_SERVICE_ROLE_KEY = '<local service-role key>'
$env:MAILPIT_URL = 'http://127.0.0.1:54324'
npm.cmd run test:auth
Remove-Item Env:SUPABASE_URL, Env:SUPABASE_ANON_KEY, Env:SUPABASE_SERVICE_ROLE_KEY, Env:MAILPIT_URL
```

The test refuses non-loopback API/Mailpit URLs. The service-role key is used only by the harness to inspect fixtures, simulate a rejected decision on its own test application, and clean up identities that the same run created. It is never used by `src/auth` and is not emitted in test output. If the test stops unexpectedly, inspect only the unique `auth-*` accounts created during that run before cleaning anything up.

PostgreSQL contract and behavior tests are run separately with:

```powershell
npx.cmd supabase test db --local
```

This executes pgTAP fixtures transactionally. It does not reset the database.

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