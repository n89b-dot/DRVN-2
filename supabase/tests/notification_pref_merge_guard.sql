-- Round 9, finding 19: one switch's save sets its own preference and leaves
-- the others, including another tab's change, as they stand. Rolls back.
begin;

do $$
declare
  m uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  prefs jsonb;
begin
  insert into auth.users(id, email) values (m, 'prefs-member@example.test'), (other, 'prefs-other@example.test');
  update public.profiles set notification_prefs = '{"reviews": true, "questions": true}'::jsonb where id in (m, other);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', m, 'role', 'authenticated')::text, true);
  -- Tab one turns reviews off; tab two, opened before, turns questions off.
  if public.set_my_notification_pref('reviews', false) is not true
     or public.set_my_notification_pref('questions', false) is not true then
    raise exception 'FAIL 1: a member could not set their own preference';
  end if;
  if public.set_my_notification_pref('Not A Key', false) is not null then
    raise exception 'FAIL 2: a malformed key was written';
  end if;
  perform set_config('role', 'none', true);

  select notification_prefs into prefs from public.profiles where id = m;
  if prefs is distinct from '{"reviews": false, "questions": false}'::jsonb then
    raise exception 'FAIL 3: one switch''s save changed another: %', prefs;
  end if;
  select notification_prefs into prefs from public.profiles where id = other;
  if prefs is distinct from '{"reviews": true, "questions": true}'::jsonb then
    raise exception 'FAIL 4: a member''s save reached someone else: %', prefs;
  end if;
  if has_function_privilege('anon', 'public.set_my_notification_pref(text, boolean)', 'execute') then
    raise exception 'FAIL 5: a signed-out caller can run set_my_notification_pref';
  end if;
  raise notice 'all notification preference checks passed';
end $$;

rollback;
