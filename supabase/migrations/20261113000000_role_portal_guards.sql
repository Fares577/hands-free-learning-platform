-- Expose only the account-disabled marker needed by the authenticated route guard.
grant select(disabled_at) on public.profiles to authenticated;

-- A disabled or unverified account must not retain administrative authority through
-- an already-issued AAL2 token.
create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_verified_user()
    and private.current_user_has_role('administrator'::public.app_role)
    and coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2'
$$;
