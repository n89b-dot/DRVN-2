-- A member's region is no longer public (PRD 2026-12 §8; build plan step 7,
-- finding F7; migration 20261208200000). This proves what that migration
-- leaves: the region kept, written by its member, read by the server only.
begin;

do $$
declare
  member uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  seen text; refused boolean;
begin
  insert into auth.users(id, email, raw_user_meta_data) values
    (member, 'region-not-public@drvn.test', '{}'),
    (other, 'region-not-public-other@drvn.test', '{}');
  update public.profiles set country = 'US', region = 'California' where id = member;

  -- 1. The right itself.
  if has_column_privilege('anon', 'public.profiles', 'region', 'select')
     or has_column_privilege('authenticated', 'public.profiles', 'region', 'select') then
    raise exception 'FAIL 1a: a visitor or a member can still read profiles.region';
  end if;
  if not has_column_privilege('authenticated', 'public.profiles', 'region', 'update')
     or not has_column_privilege('service_role', 'public.profiles', 'region', 'select') then
    raise exception 'FAIL 1b: the member can no longer clear their region, or the server can no longer read it';
  end if;
  if not has_column_privilege('anon', 'public.profiles', 'country', 'select')
     or not has_column_privilege('authenticated', 'public.profiles', 'username', 'select') then
    raise exception 'FAIL 1c: the profile lost a column it still shows';
  end if;

  -- 2. As the roles themselves: a visitor and another member are refused
  --    the column and still read the rest of the row.
  perform set_config('role', 'anon', true);
  refused := false;
  begin
    execute 'select region from public.profiles where id = $1' into seen using member;
  exception when insufficient_privilege then refused := true;
  end;
  if not refused then raise exception 'FAIL 2a: a visitor read a region'; end if;
  execute 'select country from public.profiles where id = $1' into seen using member;
  if seen is distinct from 'US' then raise exception 'FAIL 2b: a visitor can no longer read the country'; end if;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
  refused := false;
  begin
    execute 'select region from public.profiles where id = $1' into seen using member;
  exception when insufficient_privilege then refused := true;
  end;
  if not refused then raise exception 'FAIL 2c: another member read a region'; end if;

  -- 3. The member cannot read their own through the API either, and can
  --    still clear it with a change of country, as Settings does.
  perform set_config('request.jwt.claims', json_build_object('sub', member, 'role', 'authenticated')::text, true);
  refused := false;
  begin
    execute 'select region from public.profiles where id = $1' into seen using member;
  exception when insufficient_privilege then refused := true;
  end;
  if not refused then raise exception 'FAIL 3a: the column is readable by its member through the API'; end if;
  update public.profiles set country = 'GB', region = null where id = member;

  -- 4. The server still reads it (the account export), and it was cleared.
  perform set_config('role', 'service_role', true);
  execute 'select coalesce(region, ''(none)'') from public.profiles where id = $1' into seen using member;
  if seen <> '(none)' then raise exception 'FAIL 4: the member''s change of country did not clear the region (%)', seen; end if;
  reset role;

  raise notice 'all region-not-public checks passed';
end $$;
rollback;
