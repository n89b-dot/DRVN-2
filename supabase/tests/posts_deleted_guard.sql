-- Every post is deleted and a car can no longer be followed (PRD 2026-12 W-8,
-- D-5, D-6; build plan step 5; migration 20261208160000). The feed, Explore
-- and post functions are gone with the two ranking timers; the search queue
-- no longer knows what a post is; a follow names a member or is refused; and
-- deleting a post still clears what pointed at it and queues its photos,
-- which is the rule that migration leaned on. The five post tables stay,
-- empty, until step 6.
begin;
do $$
declare
  owner uuid := gen_random_uuid();
  author uuid := gen_random_uuid();
  member uuid := gen_random_uuid();
  car uuid := gen_random_uuid();
  author_car uuid := gen_random_uuid();
  part uuid := gen_random_uuid();
  post uuid := gen_random_uuid();
  old_post uuid := gen_random_uuid();
  rebuild uuid;
  answer jsonb;
  origin text := 'https://example.supabase.co';
  name text; n int; refused boolean;
begin
  insert into auth.users(id, email, raw_user_meta_data) values
    (owner, 'posts-deleted-owner@drvn.test', '{}'), (author, 'posts-deleted-author@drvn.test', '{}'),
    (member, 'posts-deleted-member@drvn.test', '{}');
  update public.profiles set username = 'posts_deleted_owner' where id = owner;
  update public.profiles set username = 'posts_deleted_author' where id = author;
  update public.profiles set username = 'posts_deleted_member' where id = member;
  insert into public.cars(id, owner_id, slug, make, is_public) values
    (car, owner, 'posts-deleted-car', 'Posts deleted build', true),
    (author_car, author, 'posts-deleted-author-car', 'Posts deleted author build', true);
  insert into public.listings(id, seller_id, title, category, price_cents, status)
    values (part, owner, 'Posts deleted part', 'performance', 5000, 'active');

  -- 1. What the migration dropped is gone: the feed, Explore and post
  --    functions, the feed view, the ranking tables and the post triggers on
  --    the search queue.
  foreach name in array array[
    'car_update_page', 'explore_build_rows', 'explore_update_page', 'explore_update_rows', 'explore_update_search_rows',
    'feed_event_page', 'feed_hydration', 'followed_feed_rows', 'local_feed_rows', 'post_comment_page', 'post_href',
    'post_reaction_counts', 'search_update_ids', 'sitemap_post_page', 'suggested_builders', 'take_down_reported_content',
    'trending_models', 'trending_models_live', 'refresh_explore_rankings', 'refresh_explore_builders', 'refresh_explore_trending']
  loop
    if exists (select 1 from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
                where ns.nspname in ('public', 'private') and p.proname = name) then
      raise exception 'FAIL 1: the function % still exists', name;
    end if;
  end loop;
  if to_regclass('public.feed_events') is not null then raise exception 'FAIL 1b: the feed view still exists'; end if;
  if to_regclass('public.explore_builder_rankings') is not null or to_regclass('public.explore_trending_models') is not null then
    raise exception 'FAIL 1c: an Explore ranking table still exists';
  end if;
  if exists (select 1 from pg_trigger tg where not tg.tgisinternal and tg.tgname in ('search_post', 'search_post_update')) then
    raise exception 'FAIL 1d: a post still queues search work';
  end if;

  -- 2. The two ranking timers are stopped, and the job list no longer asks
  --    for them.
  if exists (select 1 from cron.job where jobname like 'drvn-explore-%') then
    raise exception 'FAIL 2: an Explore timer is still scheduled';
  end if;
  if exists (select 1 from private.scheduled_job_inventory() i where i.job like 'drvn-explore-%' or i.command like '%explore%') then
    raise exception 'FAIL 2b: the job inventory still lists an Explore timer';
  end if;

  -- 3. The search queue does not name a post. A post the server wrote sits
  --    on the car; changing the car and suspending its owner queue work for
  --    the car, the part and the member, and none for the post.
  insert into public.activity_posts(id, car_id, author_id, title, body, published_at)
    values (post, car, owner, 'Posts deleted update', '[]'::jsonb, now());
  update public.cars set about = 'Posts deleted, edited' where id = car;
  update public.profiles set suspended_at = now(), suspended_reason = 'guard' where id = owner;
  if exists (select 1 from public.remediation_jobs where kind = 'search' and payload ->> 'entity' = 'update') then
    raise exception 'FAIL 3: a search job was queued for a post';
  end if;
  if not exists (select 1 from public.remediation_jobs where kind = 'search' and payload ->> 'entity' = 'car' and payload ->> 'id' = car::text)
     or not exists (select 1 from public.remediation_jobs where kind = 'search' and payload ->> 'entity' = 'listing' and payload ->> 'id' = part::text)
     or not exists (select 1 from public.remediation_jobs where kind = 'search' and payload ->> 'entity' = 'profile' and payload ->> 'id' = owner::text) then
    raise exception 'FAIL 3b: the car, the part or the member was not queued for search';
  end if;
  refused := false;
  begin perform public.enqueue_search_document('update', post);
  exception when raise_exception then refused := true; end;
  if not refused then raise exception 'FAIL 3c: a post was queued for search by name'; end if;
  perform public.enqueue_search_document('car', car);
  -- A rebuild of the post index left behind is closed, not failed: the job
  -- advances the oldest unfinished rebuild first and would stall on it.
  insert into public.search_rebuilds(entity) values ('update') returning id into rebuild;
  answer := public.advance_search_rebuild(rebuild);
  if (answer ->> 'completed')::boolean is distinct from true or (answer ->> 'queued')::int <> 0
     or (select status from public.search_rebuilds where id = rebuild) <> 'completed' then
    raise exception 'FAIL 3d: a rebuild of the post index was not closed: %', answer;
  end if;
  if exists (select 1 from public.remediation_jobs where kind = 'search' and payload ->> 'entity' = 'update') then
    raise exception 'FAIL 3e: closing the rebuild queued a post';
  end if;

  -- 4. Only a member can be followed.
  if (select pg_get_constraintdef(c.oid) from pg_constraint c
       where c.conrelid = 'public.follows'::regclass and c.conname = 'follows_target_type_check') like '%car%' then
    raise exception 'FAIL 4: the follows table still accepts a car';
  end if;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', member, 'role', 'authenticated')::text, true);
  refused := false;
  begin perform public.set_social_relationship('follow', 'car', author_car, true);
  exception when invalid_parameter_value then refused := true; end;
  if not refused then raise exception 'FAIL 4b: a member followed a car through the action'; end if;
  refused := false;
  begin insert into public.follows(follower_id, target_type, target_id) values (member, 'car', author_car);
  exception when check_violation then refused := true; end;
  if not refused then raise exception 'FAIL 4c: a member followed a car straight into the table'; end if;
  -- A car is still saved and liked.
  perform public.set_social_relationship('save', 'car', author_car, true);
  perform public.set_social_relationship('like', 'car', author_car, true);
  -- A member is still followed, and told once.
  perform public.set_social_relationship('follow', 'profile', author, true);
  perform set_config('role', 'none', true);
  if not exists (select 1 from public.follows where follower_id = member and target_type = 'profile' and target_id = author) then
    raise exception 'FAIL 4d: a member could not follow a member';
  end if;
  select count(*) into n from public.notifications where user_id = author and actor_id = member and kind = 'follow';
  if n <> 1 then raise exception 'FAIL 4e: following a member sent % follow notices, not 1', n; end if;
  if exists (select 1 from public.notifications where kind = 'car_follow') then
    raise exception 'FAIL 4f: a car-follow notice was written';
  end if;
  -- The follower reads their own follow and the followed member reads it;
  -- nobody else does.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', author, 'role', 'authenticated')::text, true);
  if not exists (select 1 from public.follows where follower_id = member and target_id = author) then
    raise exception 'FAIL 4g: a followed member cannot read who follows them';
  end if;
  perform public.set_social_relationship('follow', 'profile', member, true);
  perform set_config('request.jwt.claims', json_build_object('sub', owner, 'role', 'authenticated')::text, true);
  if exists (select 1 from public.follows where follower_id = member and target_id = author) then
    raise exception 'FAIL 4h: a third member can read a follow between two others';
  end if;
  -- A block ends the follows between the two, both ways.
  perform set_config('request.jwt.claims', json_build_object('sub', author, 'role', 'authenticated')::text, true);
  insert into public.member_blocks(blocker_id, blocked_id) values (author, member);
  perform set_config('role', 'none', true);
  if exists (select 1 from public.follows
              where (follower_id = member and target_id = author) or (follower_id = author and target_id = member)) then
    raise exception 'FAIL 4i: a block left a follow between the two members';
  end if;

  -- 5. The rule the migration leaned on: deleting a post removes its
  --    replies, reactions, photo rows, tagged parts, saves and notices, and
  --    queues its photo files, the attached one and the one only its text
  --    names. The post is filed as the old app left it; a post can no longer
  --    be saved, so the save goes in with the triggers off.
  insert into public.job_config(key, value) values ('media_storage_origin', origin)
    on conflict (key) do update set value = excluded.value;
  insert into public.activity_posts(id, car_id, author_id, title, body, published_at)
    values (old_post, author_car, author, 'Posts deleted old update',
            jsonb_build_array(jsonb_build_object('type', 'image', 'url',
              origin || '/storage/v1/object/public/activity-images/' || author || '/body-only.webp')), now());
  insert into public.activity_comments(post_id, author_id, body) values (old_post, owner, 'An old reply');
  insert into public.activity_reactions(post_id, user_id, emoji) values (old_post, owner, '🔥');
  insert into public.activity_images(post_id, url, position)
    values (old_post, origin || '/storage/v1/object/public/activity-images/' || author || '/attached.webp', 0);
  insert into public.activity_post_listings(post_id, listing_id, position) values (old_post, part, 0);
  perform set_config('session_replication_role', 'replica', true);
  insert into public.saves(user_id, target_type, target_id) values (owner, 'post', old_post);
  perform set_config('session_replication_role', 'origin', true);
  insert into public.notifications(user_id, kind, section, title, href, actor_id)
    values (author, 'comment', 'engagement', 'A member commented on your update', '/cars/posts-deleted-author-car/activity/' || old_post, owner);
  if not exists (select 1 from public.notifications where user_id = author and target_id = old_post) then
    raise exception 'FAIL 5: a notice about a post did not record the post it names';
  end if;

  delete from public.activity_posts where id = old_post;
  if exists (select 1 from public.activity_comments where post_id = old_post)
     or exists (select 1 from public.activity_reactions where post_id = old_post)
     or exists (select 1 from public.activity_images where post_id = old_post)
     or exists (select 1 from public.activity_post_listings where post_id = old_post) then
    raise exception 'FAIL 5b: a deleted post left replies, reactions, photo rows or tagged parts';
  end if;
  if exists (select 1 from public.saves where target_type = 'post' and target_id = old_post)
     or exists (select 1 from public.notifications where target_id = old_post) then
    raise exception 'FAIL 5c: a deleted post left a save or a notice';
  end if;
  select count(*) into n from public.media_cleanup_queue q
   where q.bucket = 'activity-images' and q.owner_id = author and q.reason = 'post_deleted'
     and q.path in (author || '/attached.webp', author || '/body-only.webp');
  if n <> 2 then raise exception 'FAIL 5d: a deleted post queued % of its 2 photos for cleanup', n; end if;

  -- 6. The photo signing list no longer names the two functions dropped.
  if exists (select 1 from private.photo_signable_positions() p where p.relation in ('feed_hydration', 'car_update_page')) then
    raise exception 'FAIL 6: the photo signing list still names a dropped function';
  end if;

  raise notice 'all posts-deleted checks passed';
end $$;
rollback;
