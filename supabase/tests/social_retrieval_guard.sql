-- OS-W22 (20261107180000, 20261107180100): social reads are complete past
-- every cap they used to stop at, and what pointed at a deleted thing goes
-- with it.
--
--   N30  counts past 1,000 rows: likes, questions, reviews
--   N31  Saved's sections and totals without an id list, for a member
--        following 1,100 people
--   N61  saves, follows, likes and notifications of deleted things go
--   N68  130 saved builds, each Saved section paged on its own
--
-- The Following feed (N31), reply and reaction pages (N56) and a build's
-- update page (N60) were proved here until their functions were dropped with
-- the posts, and a car could be followed until then (20261208160000).
begin;

do $$
declare
  v_owner uuid := gen_random_uuid();
  viewer uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  car uuid := gen_random_uuid();
  hidden_car uuid := gen_random_uuid();
  part uuid := gen_random_uuid();
  draft_part uuid := gen_random_uuid();
  busy_post uuid := gen_random_uuid();
  hidden_post uuid := gen_random_uuid();
  fans uuid[];
  saved_cars uuid[];
  saved_parts uuid[];
  seen uuid[];
  page_ids uuid[];
  r record;
  n integer;
  v_total integer;
  pages integer;
  v_at timestamptz;
  last_id uuid;
  gone uuid := gen_random_uuid();
  note uuid;
  refused boolean;
  avg_expected numeric;
begin

  -- ── Fixtures ────────────────────────────────────────────────────────────
  insert into auth.users(id, email, raw_user_meta_data) values
    (v_owner, 'swr-owner@drvn.test', '{}'), (viewer, 'swr-viewer@drvn.test', '{}'),
    (stranger, 'swr-stranger@drvn.test', '{}');
  insert into auth.users(id, email, raw_user_meta_data)
    select gen_random_uuid(), 'swr-fan-' || g || '@drvn.test', '{}' from generate_series(1, 1200) g;
  select array_agg(u.id order by u.email) into fans from auth.users u where u.email like 'swr-fan-%@drvn.test';
  if cardinality(fans) <> 1200 then raise exception 'fixture: % fans', cardinality(fans); end if;
  update public.profiles set username = 'swr_owner', display_name = 'Owner Person' where id = v_owner;
  update public.profiles set username = 'swr_stranger' where id = stranger;
  update public.profiles p set display_name = 'Fan ' || f.n
    from unnest(fans) with ordinality f(id, n) where p.id = f.id;

  insert into public.cars(id, owner_id, slug, make, is_public) values
    (car, v_owner, 'swr-build', 'SWR build', true),
    (hidden_car, v_owner, 'swr-hidden', 'SWR hidden', false);
  insert into public.cars(owner_id, slug, make, is_public, created_at)
    select v_owner, 'swr-saved-' || g, 'Saved build ' || g, true, now() - make_interval(mins => g)
    from generate_series(1, 130) g;
  select array_agg(c.id order by c.slug) into saved_cars from public.cars c where c.slug like 'swr-saved-%';

  insert into public.listings(id, seller_id, title, category, price_cents, status, source_car_id) values
    (part, v_owner, 'SWR busy part', 'performance', 5000, 'active', car),
    (draft_part, v_owner, 'SWR draft part', 'performance', 5000, 'draft', null);
  insert into public.listings(seller_id, title, category, price_cents, status, created_at)
    select v_owner, 'SWR saved part ' || g, 'performance', 1000 + (g % 7) * 100, 'active', now() - make_interval(mins => g)
    from generate_series(1, 110) g;
  select array_agg(l.id) into saved_parts from public.listings l where l.title like 'SWR saved part %';

  insert into public.activity_posts(id, car_id, author_id, title, body, published_at) values
    (busy_post, car, v_owner, 'SWR busy update', '{"type":"doc","content":[]}', now() - interval '1 day'),
    (hidden_post, hidden_car, v_owner, 'SWR hidden update', '{"type":"doc","content":[]}', now());

  -- Engagement rows in bulk, past 1,000 each. Replica mode skips the
  -- notification triggers for these (they're not what is tested here) and
  -- lets reviews stand without orders behind them.
  perform set_config('session_replication_role', 'replica', true);
  insert into public.likes(user_id, target_type, target_id) select f, 'listing', part from unnest(fans) f;
  insert into public.listing_questions(listing_id, author_id, body)
    select part, f, 'Does it fit?' from unnest(fans[1:1100]) f;
  insert into public.reviews(order_id, reviewer_id, reviewee_id, rating, body)
    select gen_random_uuid(), f.id, v_owner, 1 + (f.n % 5), null from unnest(fans[1:1050]) with ordinality f(id, n);
  -- The viewer follows 1,100 people, then the owner: the old read stopped
  -- at 1,000 follows.
  insert into public.follows(follower_id, target_type, target_id, created_at)
    select viewer, 'profile', f, now() - interval '1 year' from unnest(fans[1:1100]) f;
  insert into public.saves(user_id, target_type, target_id, created_at)
    select viewer, 'car', c.id, now() - make_interval(mins => c.n::integer) from unnest(saved_cars) with ordinality c(id, n);
  insert into public.saves(user_id, target_type, target_id)
    select viewer, 'listing', l from unnest(saved_parts) l;
  insert into public.saves(user_id, target_type, target_id) values
    (viewer, 'listing', draft_part), (viewer, 'post', busy_post), (viewer, 'post', hidden_post);
  perform set_config('session_replication_role', 'origin', true);
  insert into public.follows(follower_id, target_type, target_id) values (viewer, 'profile', v_owner);

  -- ── Shape and rights ────────────────────────────────────────────────────
  select count(*) into n from pg_proc
   where pronamespace = 'public'::regnamespace and prosecdef
     and proname in ('listing_engagement_counts', 'seller_review_summaries', 'saved_counts',
                     'saved_listing_page', 'saved_page');
  if n <> 0 then raise exception 'Retrieval functions must run with the caller''s rights'; end if;
  if has_function_privilege('anon', 'public.saved_counts()', 'execute')
     or has_function_privilege('anon', 'public.saved_page(text,integer,timestamptz,uuid)', 'execute')
     or has_function_privilege('anon', 'public.saved_listing_page(text,text,integer,integer)', 'execute') then
    raise exception 'A signed-out caller can read a member''s follows or saves';
  end if;
  if has_function_privilege('anon', 'public.notification_href_target(text)', 'execute')
     or has_function_privilege('authenticated', 'public.notification_href_target(text)', 'execute') then
    raise exception 'notification_href_target is callable by a client';
  end if;

  -- ── N30: counts past 1,000 ──────────────────────────────────────────────
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select * into r from public.listing_engagement_counts(array[part, draft_part]) where listing_id = part;
  if r.likes is distinct from 1200 or r.questions is distinct from 1100 then
    raise exception 'N30: part counts % likes, % questions; expected 1200 and 1100', r.likes, r.questions;
  end if;
  select avg(1 + (g % 5))::numeric into avg_expected from generate_series(1, 1050) g;
  select * into r from public.seller_review_summaries(array[v_owner, stranger]);
  if r.seller_id is distinct from v_owner or r.review_count is distinct from 1050 or r.rating_avg <> avg_expected then
    raise exception 'N30: seller summary %, expected 1050 reviews averaging %', row_to_json(r), avg_expected;
  end if;
  select count(*) into n from public.seller_review_summaries(array[v_owner, stranger]);
  if n <> 1 then raise exception 'N30: a seller with no reviews got a summary row'; end if;
  begin
    perform public.listing_engagement_counts(array(select gen_random_uuid() from generate_series(1, 201)));
    raise exception 'N30: listing_engagement_counts took 201 ids';
  exception when invalid_parameter_value then null;
  end;

  -- ── N31 / N61 / N68: Saved ──────────────────────────────────────────────
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', viewer, 'role', 'authenticated')::text, true);
  select * into r from public.saved_counts();
  if r.parts <> 110 or r.unavailable_parts <> 1 or r.builds <> 130 or r.posts <> 1
     or r.followed_sellers <> 1101 then
    raise exception 'Saved counts %', row_to_json(r);
  end if;

  select count(*), max(p.total) into n, v_total from public.saved_listing_page(null, 'newest', 24, 96) p;
  if n <> 14 or v_total <> 110 then raise exception 'Saved parts page 5: % rows of %', n, v_total; end if;
  select max(p.total) into v_total from public.saved_listing_page('part 10', 'price', 24, 0) p;
  -- "part 10" is in parts 10 and 100 to 109.
  if v_total <> 11 then raise exception 'Saved parts search found % (expected 11)', v_total; end if;
  select array_agg(p.listing_id) into page_ids from public.saved_listing_page(null, 'price', 100, 0) p;
  select array_agg(x) into seen from (select listing_id x from public.saved_listing_page(null, 'price', 100, 100)) q;
  if cardinality(page_ids) + cardinality(seen) <> 110 or exists (select 1 from unnest(seen) x where x = any(page_ids)) then
    raise exception 'Saved parts price pages overlap or skip';
  end if;

  for r in select * from (values ('build', 130), ('followed_seller', 1101),
                                 ('post', 1), ('unavailable_part', 1)) v(collection, expected)
  loop
    seen := '{}'; v_at := null; last_id := null; pages := 0;
    loop
      select array_agg(s.target_id order by s.saved_at desc, s.target_id desc) into page_ids
        from public.saved_page(r.collection, 24, v_at, last_id) s;
      exit when page_ids is null;
      pages := pages + 1;
      seen := seen || page_ids;
      select s.saved_at, s.target_id into v_at, last_id
        from public.saved_page(r.collection, 24, v_at, last_id) s
        order by s.saved_at, s.target_id limit 1;
      exit when pages > 60;
    end loop;
    if cardinality(seen) <> r.expected or (select count(distinct x) from unnest(seen) x) <> r.expected then
      raise exception 'Saved %: paged % (expected %)', r.collection, cardinality(seen), r.expected;
    end if;
  end loop;
  if (select array_agg(s.target_id) from public.saved_page('unavailable_part', 24) s) <> array[draft_part] then
    raise exception 'Saved: the hidden part is not the unavailable one';
  end if;
  begin
    perform public.saved_page('everything', 24);
    raise exception 'saved_page took an unknown collection';
  exception when invalid_parameter_value then null;
  end;
  perform set_config('role', 'supabase_admin', true);

  -- ── N61: deleting a thing forgets what pointed at it ────────────────────
  -- Notifications name their subject from their link.
  if public.notification_href_target('/posts/' || busy_post) is distinct from busy_post
     or public.notification_href_target('/cars/swr-build/activity/' || busy_post || '?r=1') is distinct from busy_post
     or public.notification_href_target('/listings/' || part || '#questions') is distinct from part
     or public.notification_href_target('/cars/swr-build') is distinct from car
     or public.notification_href_target('/cars/swr-hidden/') is distinct from hidden_car
     or public.notification_href_target('/u/swr_owner') is distinct from v_owner
     or public.notification_href_target('/orders/' || part) is not null
     or public.notification_href_target('/cars/no-such-build') is not null
     or public.notification_href_target(null) is not null then
    raise exception 'N61: notification_href_target misread a link';
  end if;

  -- Real events, through the real triggers: the stranger saves and follows.
  insert into public.saves(user_id, target_type, target_id) values
    (stranger, 'listing', part), (stranger, 'car', car);
  -- A post can no longer be saved (20261208140000), but posts saved before
  -- that stay until the posts are deleted, and deleting one must still forget
  -- them. So this one is filed as the old triggers left it: the save row, and
  -- the notice its author got.
  perform set_config('session_replication_role', 'replica', true);
  insert into public.saves(user_id, target_type, target_id) values (stranger, 'post', busy_post);
  perform set_config('session_replication_role', 'origin', true);
  insert into public.notifications(user_id, kind, section, title, href, actor_id, target_id)
    values (v_owner, 'save', 'engagement', 'A member saved your update', '/posts/' || busy_post, stranger, busy_post);
  insert into public.follows(follower_id, target_type, target_id) values (stranger, 'profile', v_owner);
  insert into public.likes(user_id, target_type, target_id) values (stranger, 'car', car);
  select count(*) into n from public.notifications where user_id = v_owner and actor_id = stranger and target_id is not null;
  if n < 4 then raise exception 'N61: the stranger''s saves and follow raised % targeted notifications', n; end if;

  delete from public.activity_posts where id = busy_post;
  if exists (select 1 from public.saves where target_type = 'post' and target_id = busy_post)
     or exists (select 1 from public.notifications where target_id = busy_post) then
    raise exception 'N61: a deleted update left saves or notifications behind';
  end if;
  delete from public.listings where id = part;
  if exists (select 1 from public.saves where target_type = 'listing' and target_id = part)
     or exists (select 1 from public.likes where target_type = 'listing' and target_id = part)
     or exists (select 1 from public.notifications where target_id = part) then
    raise exception 'N61: a deleted part left saves, likes or notifications behind';
  end if;
  delete from public.cars where id = car;
  if exists (select 1 from public.saves where target_type = 'car' and target_id = car)
     or exists (select 1 from public.likes where target_type = 'car' and target_id = car)
     or exists (select 1 from public.notifications where target_id = car) then
    raise exception 'N61: a deleted build left saves, likes or notifications behind';
  end if;
  -- A member's own deletion: what pointed at them goes too.
  insert into auth.users(id, email, raw_user_meta_data) values (gone, 'swr-gone@drvn.test', '{}');
  update public.profiles set username = 'swr_gone' where id = gone;
  insert into public.follows(follower_id, target_type, target_id) values (gone, 'profile', v_owner), (viewer, 'profile', gone);
  insert into public.saves(user_id, target_type, target_id) values (viewer, 'profile', gone);
  if not exists (select 1 from public.notifications where user_id = v_owner and target_id = gone) then
    raise exception 'N61: the follow notification did not name the follower';
  end if;
  delete from auth.users where id = gone;
  if exists (select 1 from public.profiles where id = gone) then raise exception 'fixture: profile not deleted'; end if;
  if exists (select 1 from public.follows where target_type = 'profile' and target_id = gone)
     or exists (select 1 from public.saves where target_type = 'profile' and target_id = gone)
     or exists (select 1 from public.notifications where target_id = gone) then
    raise exception 'N61: a deleted member left follows, saves or notifications behind';
  end if;

  -- A stale tab can't put them back: Save, Follow and Like of a deleted
  -- thing are refused, through the action and straight into the table.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', viewer, 'role', 'authenticated')::text, true);
  for r in select * from (values ('save', 'listing', part), ('save', 'car', car),
                                 ('save', 'profile', gone), ('follow', 'profile', gone),
                                 ('like', 'listing', part), ('like', 'car', car)) v(kind, target_type, target_id)
  loop
    refused := false;
    begin
      perform public.set_social_relationship(r.kind, r.target_type, r.target_id, true);
    exception when foreign_key_violation then refused := true;
    end;
    if not refused then raise exception 'N61: a stale % of a deleted % was accepted', r.kind, r.target_type; end if;
  end loop;
  begin
    insert into public.saves(user_id, target_type, target_id) values (viewer, 'listing', part);
    raise exception 'N61: a save of a deleted part went straight into the table';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into public.likes(user_id, target_type, target_id) values (viewer, 'car', car);
    raise exception 'N61: a like of a deleted build went straight into the table';
  exception when foreign_key_violation then null;
  end;
  -- A build is never followed, deleted or not: only a member can be.
  begin
    perform public.set_social_relationship('follow', 'car', saved_cars[1], true);
    raise exception 'N61: a follow of a build was accepted through the action';
  exception when invalid_parameter_value then null;
  end;
  begin
    insert into public.follows(follower_id, target_type, target_id) values (viewer, 'car', saved_cars[1]);
    raise exception 'N61: a follow of a build went straight into the table';
  exception when check_violation then null;
  end;
  -- A post is never saved again, deleted or not: posting is off.
  begin
    perform public.set_social_relationship('save', 'post', hidden_post, true);
    raise exception 'N61: a save of a post was accepted through the action';
  exception when invalid_parameter_value then null;
  end;
  begin
    insert into public.saves(user_id, target_type, target_id) values (viewer, 'post', gen_random_uuid());
    raise exception 'N61: a save of a post went straight into the table';
  exception when invalid_parameter_value then null;
  end;
  -- Things that exist are still saved as before.
  perform public.set_social_relationship('save', 'car', saved_cars[1], false);
  perform public.set_social_relationship('save', 'car', saved_cars[1], true);
  perform set_config('role', 'supabase_admin', true);

  -- A member can mark a notification read, and nothing else: the link and
  -- its subject are the server's, so a private build can't be probed by
  -- pointing a notification at a guessed slug.
  insert into public.notifications(user_id, kind, section, title, href)
    values (v_owner, 'policy_updated', 'engagement', 'Guard', '/orders/' || gen_random_uuid()) returning id into note;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  update public.notifications set read_at = now() where id = note;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'N61: a member could not mark their notification read'; end if;
  begin
    update public.notifications set href = '/cars/swr-hidden' where id = note;
    raise exception 'N61: a member rewrote a notification''s link';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.notifications set target_id = hidden_car where id = note;
    raise exception 'N61: a member rewrote a notification''s subject';
  exception when insufficient_privilege then null;
  end;
  perform set_config('role', 'supabase_admin', true);
  if (select target_id from public.notifications where id = note) is not null then
    raise exception 'N61: the notification''s subject changed';
  end if;

  -- What is left for the viewer is what still exists.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', viewer, 'role', 'authenticated')::text, true);
  select * into r from public.saved_counts();
  if r.posts <> 0 or r.followed_sellers <> 1101 then
    raise exception 'N61: Saved still counts deleted things: %', row_to_json(r);
  end if;
  perform set_config('role', 'supabase_admin', true);

  raise notice 'all social retrieval checks passed';
end $$;

rollback;
