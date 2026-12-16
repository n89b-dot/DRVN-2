-- 6.2c: the owner is told when someone likes their car or their part
-- (20261216110000_like_notices.sql). Once a day per member and target, never
-- their own, never a car that is not public, never across a block, and the
-- notice loses the liker's name when they leave DRVN.
begin;

do $$
declare
  member uuid := gen_random_uuid();
  owner uuid := gen_random_uuid();
  blocked uuid := gen_random_uuid();
  car uuid := gen_random_uuid();
  hidden_car uuid := gen_random_uuid();
  part uuid := gen_random_uuid();
  n int;
  t text;
  h text;
  s text;
begin
  insert into auth.users(id, email, raw_user_meta_data) values
    (member, 'like-member@drvn.test', '{}'),
    (owner, 'like-owner@drvn.test', '{}'),
    (blocked, 'like-blocked@drvn.test', '{}');
  insert into public.cars(id, owner_id, slug, make, is_public) values
    (car, owner, 'like-guard-car', 'Like guard build', true),
    (hidden_car, owner, 'like-guard-hidden-car', 'Like guard private build', false);
  insert into public.listings(id, seller_id, title, category, price_cents, status, source_car_id)
    values (part, owner, 'Like guard part', 'performance', 5000, 'active', car);

  -- A car: "{name} liked your car", to its page, in the Profile column.
  insert into public.likes(user_id, target_type, target_id) values (member, 'car', car);
  select count(*), max(title), max(href), max(section) into n, t, h, s
    from public.notifications where user_id = owner and actor_id = member and kind = 'like';
  if n <> 1 then raise exception 'FAIL 1: a like on a car sent % notices, not 1', n; end if;
  if t not like '% liked your car' or h <> '/cars/like-guard-car' or s <> 'engagement' then
    raise exception 'FAIL 2: the car notice reads "%", links "%", in "%"', t, h, s;
  end if;

  -- Unliking and liking again the same day tells them once.
  delete from public.likes where user_id = member and target_type = 'car' and target_id = car;
  insert into public.likes(user_id, target_type, target_id) values (member, 'car', car);
  select count(*) into n from public.notifications where user_id = owner and actor_id = member and kind = 'like';
  if n <> 1 then raise exception 'FAIL 3: liking again the same day sent % notices, not 1', n; end if;

  -- A part: "{name} liked your part", to the part, in the Marketplace column.
  insert into public.likes(user_id, target_type, target_id) values (member, 'listing', part);
  delete from public.likes where user_id = member and target_type = 'listing' and target_id = part;
  insert into public.likes(user_id, target_type, target_id) values (member, 'listing', part);
  select count(*), max(title), max(href), max(section) into n, t, h, s
    from public.notifications where user_id = owner and actor_id = member and kind = 'listing_like';
  if n <> 1 then raise exception 'FAIL 4: a like on a part sent % notices, not 1 (liking again included)', n; end if;
  if t not like '% liked your part' or h <> '/listings/' || part or s <> 'marketplace' then
    raise exception 'FAIL 5: the part notice reads "%", links "%", in "%"', t, h, s;
  end if;

  -- Never your own car or part.
  insert into public.likes(user_id, target_type, target_id) values (owner, 'car', car), (owner, 'listing', part);
  select count(*) into n from public.notifications where user_id = owner and actor_id = owner;
  if n <> 0 then raise exception 'FAIL 6: liking your own car or part sent % notices', n; end if;

  -- Never a car that is not public.
  insert into public.likes(user_id, target_type, target_id) values (member, 'car', hidden_car);
  select count(*) into n from public.notifications where user_id = owner and href = '/cars/like-guard-hidden-car';
  if n <> 0 then raise exception 'FAIL 7: a like on a private car sent % notices', n; end if;

  -- Never across a block, either way round.
  insert into public.member_blocks(blocker_id, blocked_id) values (owner, blocked);
  insert into public.likes(user_id, target_type, target_id) values (blocked, 'car', car);
  select count(*) into n from public.notifications where user_id = owner and actor_id = blocked;
  if n <> 0 then raise exception 'FAIL 8: a like from a member the owner blocked sent % notices', n; end if;

  -- The notices carry the liker's name: when they leave, it goes.
  if private.notification_member_text('like') is distinct from 'actor'
     or private.notification_member_text('listing_like') is distinct from 'actor' then
    raise exception 'FAIL 9: the like kinds are not classified as carrying the liker''s name';
  end if;
  perform private.scrub_member_notices(member, null);
  select count(*) into n from public.notifications
   where user_id = owner and kind in ('like', 'listing_like')
     and title = 'A member who has since left DRVN liked this' and actor_id is null;
  if n <> 2 then raise exception 'FAIL 10: % of the 2 like notices lost the liker''s name', n; end if;

  raise notice 'all like notice checks passed';
end $$;

rollback;
