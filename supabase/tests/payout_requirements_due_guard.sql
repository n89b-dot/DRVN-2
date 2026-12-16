-- Whether Stripe still needs something from a seller (20261218100000, Tuner
-- build 7.2b). This proves what that migration leaves: the column is
-- written and read by the server only. A visitor and a signed-in member can
-- neither read nor change it, and the profile guard refuses a change from
-- anyone who is not a trusted writer even if a grant were ever added.
begin;

do $$
declare
  member uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  seen boolean;
  refused boolean;
  message text;
begin
  insert into auth.users(id, email, raw_user_meta_data) values
    (member, 'payout-requirements-due@drvn.test', '{}'),
    (other, 'payout-requirements-due-other@drvn.test', '{}');

  -- 1. The rights themselves.
  if has_column_privilege('anon', 'public.profiles', 'payout_requirements_due', 'select')
     or has_column_privilege('authenticated', 'public.profiles', 'payout_requirements_due', 'select') then
    raise exception 'FAIL 1a: a visitor or a member can read profiles.payout_requirements_due';
  end if;
  if has_column_privilege('anon', 'public.profiles', 'payout_requirements_due', 'update')
     or has_column_privilege('authenticated', 'public.profiles', 'payout_requirements_due', 'update') then
    raise exception 'FAIL 1b: a visitor or a member can update profiles.payout_requirements_due';
  end if;
  if not has_column_privilege('service_role', 'public.profiles', 'payout_requirements_due', 'select')
     or not has_column_privilege('service_role', 'public.profiles', 'payout_requirements_due', 'update') then
    raise exception 'FAIL 1c: the server can no longer read or write the column';
  end if;

  -- 2. Nothing is known until Stripe is read: a new profile holds null.
  select payout_requirements_due into seen from public.profiles where id = member;
  if seen is not null then raise exception 'FAIL 2: a new profile already says something is due (%)', seen; end if;

  -- 3. As the roles themselves.
  perform set_config('role', 'anon', true);
  refused := false;
  begin
    execute 'select payout_requirements_due from public.profiles where id = $1' into seen using member;
  exception when insufficient_privilege then refused := true;
  end;
  if not refused then raise exception 'FAIL 3a: a visitor read the column'; end if;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', member, 'role', 'authenticated')::text, true);
  refused := false;
  begin
    execute 'select payout_requirements_due from public.profiles where id = $1' into seen using member;
  exception when insufficient_privilege then refused := true;
  end;
  if not refused then raise exception 'FAIL 3b: the member read their own column through the API'; end if;
  refused := false;
  begin
    execute 'update public.profiles set payout_requirements_due = false where id = $1' using member;
  exception when insufficient_privilege then refused := true;
  end;
  if not refused then raise exception 'FAIL 3c: the member changed their own column'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
  refused := false;
  begin
    execute 'select payout_requirements_due from public.profiles where id = $1' into seen using member;
  exception when insufficient_privilege then refused := true;
  end;
  if not refused then raise exception 'FAIL 3d: another member read the column'; end if;
  reset role;

  -- 4. The guard refuses it too: with an update grant added for this test
  --    only, the member's change is still refused by guard_profile_columns.
  execute 'grant update (payout_requirements_due) on table public.profiles to authenticated';
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', member, 'role', 'authenticated')::text, true);
  refused := false;
  begin
    execute 'update public.profiles set payout_requirements_due = false where id = $1' using member;
  exception when insufficient_privilege then
    refused := true;
    get stacked diagnostics message = message_text;
  end;
  if not refused or message not like 'payout setup state is set by Stripe onboarding%' then
    raise exception 'FAIL 4: the profile guard let a member change the column (%)', message;
  end if;
  reset role;
  execute 'revoke update (payout_requirements_due) on table public.profiles from authenticated';

  -- 5. The server writes it.
  perform set_config('request.jwt.claims', '', true);
  update public.profiles set payout_requirements_due = true where id = member;
  select payout_requirements_due into seen from public.profiles where id = member;
  if seen is distinct from true then raise exception 'FAIL 5: the server could not store the column'; end if;

  raise notice 'all payout-requirements-due checks passed';
end $$;
rollback;
