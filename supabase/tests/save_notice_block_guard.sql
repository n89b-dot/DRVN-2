-- Round 9: a save tells the owner nothing across a block, either way round,
-- as a like doesn't (20261220190000_save_notice_not_across_block.sql). The
-- save itself still stands, and a save from anyone else is still told.
begin;

do $$
declare
  member uuid := gen_random_uuid();
  owner uuid := gen_random_uuid();
  blocked uuid := gen_random_uuid();
  blocker uuid := gen_random_uuid();
  car uuid := gen_random_uuid();
  part uuid := gen_random_uuid();
  n int;
begin
  insert into auth.users(id, email, raw_user_meta_data) values
    (member, 'save-block-member@drvn.test', '{}'),
    (owner, 'save-block-owner@drvn.test', '{}'),
    (blocked, 'save-block-blocked@drvn.test', '{}'),
    (blocker, 'save-block-blocker@drvn.test', '{}');
  insert into public.cars(id, owner_id, slug, make, is_public)
    values (car, owner, 'save-block-guard-car', 'Save block guard build', true);
  insert into public.listings(id, seller_id, title, category, price_cents, status, source_car_id)
    values (part, owner, 'Save block guard part', 'performance', 5000, 'active', car);
  insert into public.member_blocks(blocker_id, blocked_id) values (owner, blocked), (blocker, owner);

  -- A save from someone else is still told.
  insert into public.saves(user_id, target_type, target_id) values (member, 'listing', part);
  select count(*) into n from public.notifications where user_id = owner and actor_id = member and kind = 'listing_save';
  if n <> 1 then raise exception 'FAIL 1: a save on a part sent % notices, not 1', n; end if;

  -- A member the owner blocked: the save stands, and nothing is told.
  insert into public.saves(user_id, target_type, target_id) values
    (blocked, 'listing', part), (blocked, 'car', car), (blocked, 'profile', owner);
  select count(*) into n from public.saves where user_id = blocked;
  if n <> 3 then raise exception 'FAIL 2: % of the 3 saves across a block stood', n; end if;
  select count(*) into n from public.notifications where user_id = owner and actor_id = blocked;
  if n <> 0 then raise exception 'FAIL 3: saves from a member the owner blocked sent % notices', n; end if;

  -- A member who blocked the owner: nothing is told either.
  insert into public.saves(user_id, target_type, target_id) values (blocker, 'listing', part);
  select count(*) into n from public.notifications where user_id = owner and actor_id = blocker;
  if n <> 0 then raise exception 'FAIL 4: a save from a member who blocked the owner sent % notices', n; end if;

  -- Run as a trigger only: no member can call it.
  if has_function_privilege('anon', 'public.notify_on_save()', 'execute')
     or has_function_privilege('authenticated', 'public.notify_on_save()', 'execute') then
    raise exception 'FAIL 5: notify_on_save can be called by a member';
  end if;

  raise notice 'all save notice block checks passed';
end $$;

rollback;
