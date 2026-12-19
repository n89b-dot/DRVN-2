-- A profile no longer has a bio (20261228120000).
--   1. the column is gone, and no function names it
--   2. the display name and the location keep their length limits
--   3. a member still reads and edits the rest of their profile
-- That account deletion still clears a profile is account_deletion_scrub_guard.
-- Disposable database only; one transaction, rolled back.
begin;

do $$
declare
  m uuid := gen_random_uuid(); n int; names text; refused boolean; field text; fails text[] := '{}';
begin
  insert into auth.users(id, email, raw_user_meta_data) values (m, 'no-bio@drvn.test', '{}');

  -- 1.
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'bio') then
    fails := fails || 'FAIL 1: public.profiles still has a bio'::text;
  end if;
  select string_agg(p.oid::regprocedure::text, ', ') into names from pg_proc p
   where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and p.prosrc ~* '\mbio\M';
  if names is not null then fails := fails || format('FAIL 1: still named by %s', names); end if;

  -- 2.
  foreach field in array array['display_name', 'location'] loop
    refused := false;
    begin
      execute format('update public.profiles set %I = repeat(''x'', 121) where id = $1', field) using m;
    exception when check_violation then refused := true; end;
    if not refused then fails := fails || format('FAIL 2: a %s of 121 characters was accepted', field); end if;
  end loop;

  -- 3.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', m, 'role', 'authenticated')::text, true);
  update public.profiles set display_name = 'Dana', headline = 'One line', location = 'Austin, TX', links = '[]' where id = m;
  select count(*) into n from public.profiles where id = m and display_name = 'Dana' and headline = 'One line' and location = 'Austin, TX';
  perform set_config('role', 'none', true);
  if n <> 1 then fails := fails || 'FAIL 3: a member can''t edit or read the rest of their profile'::text; end if;

  if cardinality(fails) > 0 then raise exception '%', array_to_string(fails, E'\n'); end if;
  raise notice 'all profile bio removed checks passed';
end $$;
rollback;
