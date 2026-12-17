-- Round 9, finding 8: actor_name reads any profile's name past the profile
-- rules, so only DRVN's own notice functions may call it, never a member.
begin;

do $$
declare
  hidden uuid := gen_random_uuid();
  fan uuid := gen_random_uuid();
  title text;
begin
  if has_function_privilege('anon', 'public.actor_name(uuid)', 'execute') then
    raise exception 'FAIL 1: a signed-out caller can run actor_name';
  end if;
  if has_function_privilege('authenticated', 'public.actor_name(uuid)', 'execute') then
    raise exception 'FAIL 2: a member can run actor_name';
  end if;

  insert into auth.users (id, email) values
    (hidden, 'actor-hidden@example.test'), (fan, 'actor-fan@example.test');
  update public.profiles set username = 'actor_hidden', display_name = 'Hidden Seller' where id = hidden;
  update public.profiles set username = 'actor_fan', display_name = 'Fan Member' where id = fan;

  -- A notice still names who did it: the trigger runs as the owner.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', fan, 'role', 'authenticated')::text, true);
  insert into public.follows (follower_id, target_type, target_id) values (fan, 'profile', hidden);
  perform set_config('role', 'none', true);
  select n.title into title from public.notifications n where n.user_id = hidden and n.kind = 'follow';
  if title is distinct from 'Fan Member followed you' then
    raise exception 'FAIL 3: a follow notice no longer names the follower: %', title;
  end if;

  raise notice 'all actor_name checks passed';
end $$;

rollback;
