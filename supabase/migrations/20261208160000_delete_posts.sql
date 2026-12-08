-- Every post is deleted, and a car can no longer be followed (PRD 2026-12
-- W-8, D-5, D-6, §5; build plan step 5, findings A5, B2, B3, B4, B10, D7).
-- Neil's rulings, 7 December 2026: old posts and their photos are deleted
-- after a copy is taken; only a member can be followed.
--
-- THIS FILE DELETES DATA AND CANNOT BE UNDONE. Before it is applied to a
-- database, the five post tables, the car follows and the post-photo bucket
-- are copied into a dated folder outside the repo, the copy is opened and
-- counted, and Neil confirms the apply (supabase/MIGRATIONS.md).
--
-- The five post tables stay, empty, with their read rules and the four
-- helpers built into them: thirty-three kept functions still name them. They
-- go in step 6, after the app has stopped naming them.
--
--   1. The search queue stops knowing what a post is.
--   2. Every post is deleted. The tables' own rules remove its replies,
--      reactions, photos rows, tagged parts, saves and notices, and queue its
--      photo files for the cleanup job.
--   3. What those rules miss: reply and reaction notices, notices about a
--      removed post, reports on posts and replies, and the photo quarantine's
--      copies of post rows.
--   4. Following a car ends: the follows and their notices are deleted and
--      the table, the follow function, the notice and the read rule take a
--      member only.
--   5. The feed, Explore and post functions and the feed view are dropped.
--   6. The photo signing list loses the two functions dropped here.
--   7. The two Explore ranking timers stop and their tables are dropped.
--
-- Before any of it, (0) stops the file if a row that stays, or a quarantined
-- photo reference on one, still points into the post-photo folder.
--
-- Safe against the app before this file: steps 3 and 4 took every read of a
-- post, the feed, Explore and the rankings out of it, and it no longer offers
-- a follow of a car.

-- 0. Stop if a row that stays still points at a post photo -------------------
-- Deleting the posts queues every post photo for the cleanup job, which
-- removes the file. A row that stays and points into the post-photo folder
-- would be left pointing at nothing, and so would a photo reference set
-- aside in the quarantine that can still be put back on its row (the
-- cleanup job does not read the quarantine; Codex's check, 8 December 2026).
-- Each is moved or settled by hand first; this stops the file until then.
do $$
declare
  n bigint;
begin
  select count(*) into n from private.storage_reference_rows()
   where bucket in ('activity-images', 'public-activity-images')
     and source not in ('activity_images', 'activity_posts.body');
  if n > 0 then
    raise exception '% row(s) that stay point into the post-photo folder: move each file first (remap_public_media)', n;
  end if;
  select count(*) into n from private.photo_refs_quarantined
   where relation not in ('activity_posts', 'activity_images')
     and (value like '%activity-images%' or row_data::text like '%activity-images%');
  if n > 0 then
    raise exception '% quarantined photo reference(s) on rows that stay name the post-photo folder: settle each by hand first', n;
  end if;
end $$;

-- 1. The search queue ---------------------------------------------------------
drop trigger search_post on public.activity_posts;
drop trigger search_post_update on public.activity_posts;

create or replace function public.queue_search_change()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare r jsonb; entity text; target uuid;
begin
 r:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 entity:=tg_argv[0]; target:=(r->>tg_argv[1])::uuid;
 insert into public.remediation_jobs(kind,dedup_key,payload) values('search','search:'||entity||':'||target||':'||txid_current(),jsonb_build_object('entity',entity,'id',target)) on conflict(dedup_key) do nothing;
 if entity='profile' then
   insert into public.remediation_jobs(kind,dedup_key,payload)
   select 'search','search:listing:'||id||':'||txid_current(),jsonb_build_object('entity','listing','id',id) from public.listings where seller_id=target on conflict(dedup_key) do nothing;
   insert into public.remediation_jobs(kind,dedup_key,payload)
   select 'search','search:car:'||id||':'||txid_current(),jsonb_build_object('entity','car','id',id) from public.cars where owner_id=target on conflict(dedup_key) do nothing;
 end if;
 return coalesce(new,old);
end $function$;

create or replace function public.queue_search_profile_change()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  target uuid := coalesce(new.id, old.id);
begin
  insert into public.remediation_jobs(kind, dedup_key, payload)
  values ('search', 'search:profile:' || target || ':' || txid_current(), jsonb_build_object('entity', 'profile', 'id', target))
  on conflict (dedup_key) do nothing;
  if tg_op = 'UPDATE' and (old.suspended_at is null) <> (new.suspended_at is null) then
    insert into public.remediation_jobs(kind, dedup_key, payload)
    select 'search', 'search:listing:' || id || ':' || txid_current(), jsonb_build_object('entity', 'listing', 'id', id)
    from public.listings where seller_id = target
    on conflict (dedup_key) do nothing;
    insert into public.remediation_jobs(kind, dedup_key, payload)
    select 'search', 'search:car:' || id || ':' || txid_current(), jsonb_build_object('entity', 'car', 'id', id)
    from public.cars where owner_id = target
    on conflict (dedup_key) do nothing;
  end if;
  return null;
end;
$function$;

create or replace function public.enqueue_search_document(p_entity text, p_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
begin
 if p_entity not in ('listing','car','profile') then raise exception 'Unknown search family'; end if;
 insert into public.remediation_jobs(kind,dedup_key,payload) values('search','search:explicit:'||p_entity||':'||p_id||':'||txid_current(),jsonb_build_object('entity',p_entity,'id',p_id)) on conflict(dedup_key) do nothing;
end $function$;

-- A rebuild of a family that no longer exists is closed, not failed: the
-- search job advances the oldest unfinished rebuild before any other work and
-- would stall on one that raised. The table's own check still lists 'update'
-- until step 6.
create or replace function public.advance_search_rebuild(p_run uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare r public.search_rebuilds; target text; ids uuid[]; item uuid;
begin
 select * into r from public.search_rebuilds where id=p_run for update;
 if not found then raise exception 'Unknown rebuild'; end if;
 if r.status='completed' then return jsonb_build_object('completed',true,'queued',0); end if;
 target:=case r.entity when 'listing' then 'listings' when 'car' then 'cars' when 'profile' then 'profiles' end;
 if target is null then
   update public.search_rebuilds set status='completed' where id=p_run;
   return jsonb_build_object('completed',true,'queued',0);
 end if;
 execute format('select array_agg(id order by id) from (select id from public.%I where ($1 is null or id>$1) order by id limit 500) page',target) into ids using r.cursor;
 foreach item in array coalesce(ids,'{}'::uuid[]) loop
   insert into public.remediation_jobs(kind,dedup_key,payload) values('search','rebuild:'||r.id||':'||item,jsonb_build_object('entity',r.entity,'id',item)) on conflict(dedup_key) do nothing;
 end loop;
 update public.search_rebuilds set cursor=coalesce(ids[cardinality(ids)],cursor),status=case when coalesce(cardinality(ids),0)<500 then 'completed' else 'pending' end where id=p_run;
 return jsonb_build_object('completed',coalesce(cardinality(ids),0)<500,'queued',coalesce(cardinality(ids),0));
end $function$;

-- Work already queued for a post, and any rebuild of the post index.
delete from public.remediation_jobs where kind = 'search' and payload ->> 'entity' = 'update';
delete from public.search_rebuilds where entity = 'update';

-- 2. The posts ----------------------------------------------------------------
-- Each row's delete queues its photo files (enqueue_deleted_media) and
-- removes the saves and notices that name it (forget_deleted_social_target);
-- the foreign keys remove its replies, reactions, photo rows and tagged
-- parts.
delete from public.activity_posts;

-- 3. What the rules above miss ------------------------------------------------
delete from public.saves where target_type = 'post';

-- A reply or reaction notice carries the post's id only when its address
-- named the post, so they are cleared by kind and by address as well.
delete from public.notifications
 where kind in ('comment', 'reaction', 'post_removed', 'comment_removed')
    or href ~ '^/posts/'
    or href ~ '^/cars/[^/]+/activity/';

-- Each report's operations case goes with it (ops_cases_report_id_fkey).
delete from public.reports where subject_type in ('post', 'comment');

-- The quarantine's whole-row copies of posts and post photos.
delete from private.photo_refs_quarantined where relation in ('activity_posts', 'activity_images');

do $$
declare
  n bigint;
begin
  select (select count(*) from public.activity_posts)
       + (select count(*) from public.activity_comments)
       + (select count(*) from public.activity_reactions)
       + (select count(*) from public.activity_images)
       + (select count(*) from public.activity_post_listings) into n;
  if n <> 0 then
    raise exception 'The post tables still hold % rows', n;
  end if;
end;
$$;

-- 4. Following a car ----------------------------------------------------------
delete from public.notifications where kind = 'car_follow';
delete from public.follows where target_type = 'car';

alter table public.follows drop constraint follows_target_type_check;
alter table public.follows add constraint follows_target_type_check check (target_type = 'profile');

create or replace function public.set_social_relationship(p_kind text, p_target_type text, p_target_id uuid, p_active boolean)
 returns boolean
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if p_target_id is null or p_active is null then
    raise exception 'Target and desired state are required' using errcode = '22023';
  end if;

  if p_kind = 'save' and p_target_type in ('listing', 'car', 'profile') then
    if p_active then
      insert into public.saves(user_id, target_type, target_id)
      values(uid, p_target_type, p_target_id)
      on conflict(user_id, target_type, target_id) do nothing;
    else
      delete from public.saves
      where user_id = uid and target_type = p_target_type and target_id = p_target_id;
    end if;
  elsif p_kind = 'like' and p_target_type in ('listing', 'car') then
    if p_active then
      insert into public.likes(user_id, target_type, target_id)
      values(uid, p_target_type, p_target_id)
      on conflict(user_id, target_type, target_id) do nothing;
    else
      delete from public.likes
      where user_id = uid and target_type = p_target_type and target_id = p_target_id;
    end if;
  elsif p_kind = 'follow' and p_target_type = 'profile' then
    if p_active then
      insert into public.follows(follower_id, target_type, target_id)
      values(uid, p_target_type, p_target_id)
      on conflict(follower_id, target_type, target_id) do nothing;
    else
      delete from public.follows
      where follower_id = uid and target_type = p_target_type and target_id = p_target_id;
    end if;
  else
    raise exception 'Unsupported social relationship' using errcode = '22023';
  end if;

  return p_active;
end;
$function$;

create or replace function public.notify_on_follow()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_href text;
begin
  -- Only a member can be followed (follows_target_type_check).
  select '/u/' || username into v_href from public.profiles where id = new.follower_id;
  perform public.notify(
    new.target_id, 'follow', 'engagement',
    public.actor_name(new.follower_id) || ' followed you', null, v_href, new.follower_id
  );
  return new;
end;
$function$;

create or replace function private.block_ends_follows()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
begin
  perform private.lock_member_pair(new.blocker_id, new.blocked_id);
  delete from public.follows f
   where (f.follower_id = new.blocker_id and f.target_type = 'profile' and f.target_id = new.blocked_id)
      or (f.follower_id = new.blocked_id and f.target_type = 'profile' and f.target_id = new.blocker_id);
  return new;
end;
$function$;

drop policy "target owners read follows" on public.follows;
create policy "target owners read follows" on public.follows
  as permissive
  for select
  to public
  using (target_type = 'profile' and target_id = (select auth.uid()));

-- 5. The feed, Explore and post functions -------------------------------------
-- Nothing kept calls any of them. activity_post_visible, post_search_doc,
-- activity_post_search_text and the post tables' trigger functions stay until
-- the tables go: a read rule, an index, a generated column and the triggers
-- are built on them.
drop view public.feed_events;

drop function public.car_update_page(uuid, integer, timestamp with time zone, uuid);
drop function public.explore_build_rows(text);
drop function public.explore_update_page(text, text, integer, integer, integer, integer, timestamp with time zone, uuid, integer, integer, integer);
drop function public.explore_update_rows(text, text, text, integer, integer, integer, integer);
drop function public.explore_update_search_rows(text, text, text, integer, integer, integer, integer);
drop function public.feed_event_page(text[], integer, integer, uuid, timestamp with time zone, uuid);
drop function public.feed_hydration(uuid[], uuid[], uuid[], uuid);
drop function public.followed_feed_rows(integer, integer, timestamp with time zone, uuid);
drop function public.local_feed_rows(text, text);
drop function public.post_comment_page(uuid, integer, timestamp with time zone, uuid);
drop function public.post_href(uuid);
drop function public.post_reaction_counts(uuid);
drop function public.search_update_ids(text);
drop function public.sitemap_post_page(integer, integer);
drop function public.suggested_builders(uuid, integer);
drop function public.take_down_reported_content(uuid, uuid, text);
drop function public.trending_models(integer, integer);
drop function public.trending_models_live(integer, integer);

-- 6. The photo signing list ---------------------------------------------------
-- Without feed_hydration and car_update_page. The post table entries stay
-- until step 6 takes the tables.
create or replace function private.photo_signable_positions()
 returns table(kind text, relation text, field text, source text)
 language sql
 immutable
 set search_path to 'pg_catalog', 'pg_temp'
as $function$
  values
    ('column', 'cars', 'cover_image_url', null::text),
    ('column', 'car_images', 'url', null::text),
    ('column', 'car_hotspots', 'image_url', null::text),
    ('column', 'mod_items', 'image_url', null::text),
    ('column', 'listing_images', 'url', null::text),
    ('column', 'activity_images', 'url', null::text),
    ('column', 'order_item_snapshot_images', 'url', null::text),
    ('body', 'activity_posts', 'body', null::text),
    ('rpc', 'garage_car_stats', 'latest_update.cover_url', 'activity_images.url'),
    ('rpc', 'garage_car_stats', 'latest_update.body', 'activity_posts.body'),
    ('rpc', 'seller_listing_stats', 'cover_url', 'listing_images.url')
$function$;

-- 7. The Explore ranking timers -----------------------------------------------
-- Each only where it exists: cron.unschedule raises on a name it does not
-- know, and a database that never scheduled one of these must not stop the
-- whole file for it. The names are written out in the call so the timer
-- test (src/lib/job-inventory.test.ts) reads them as unscheduled.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'drvn-explore-builders') then
    perform cron.unschedule('drvn-explore-builders');
  end if;
  if exists (select 1 from cron.job where jobname = 'drvn-explore-trending') then
    perform cron.unschedule('drvn-explore-trending');
  end if;
end $$;

drop function public.refresh_explore_rankings();
drop function public.refresh_explore_builders();
drop function public.refresh_explore_trending();

create or replace function private.scheduled_job_inventory()
 returns table(job text, schedule text, command text, families text[], budget interval)
 language sql
 immutable
 set search_path to 'public', 'pg_temp'
as $function$
  values
    ('drvn-agent-worker', '*/5 * * * *', 'select public.invoke_remediation_worker(''agent'');', array['agent'], interval '30 minutes'),
    ('drvn-cron-history-prune', '27 4 * * *', 'select private.prune_cron_history();', array[]::text[], interval '26 hours'),
    ('drvn-deletion-worker', '*/5 * * * *', 'select public.invoke_remediation_worker(''account-deletions'');', array['deletions'], interval '30 minutes'),
    ('drvn-delivery-auto-confirm', '23 * * * *', 'select public.auto_confirm_untracked_deliveries();', array['deliveryAutoConfirm'], interval '3 hours'),
    ('drvn-dispute-sla', '5 8 * * *', 'select public.escalate_stale_disputes();', array[]::text[], interval '26 hours'),
    ('drvn-grow-products', '17 * * * *', 'select public.grow_products()', array[]::text[], interval '3 hours'),
    ('drvn-grow-products-full', '47 4 * * *', 'select public.grow_products(true)', array[]::text[], interval '26 hours'),
    ('drvn-ledger-reconciliation', '50 5 * * *', 'select public.invoke_remediation_worker(''ledger-reconciliation'');', array['ledgerReconciliation'], interval '26 hours'),
    ('drvn-listing-edit-sweep', '45 3 * * *', 'select public.prune_listing_edit_requests();', array[]::text[], interval '26 hours'),
    ('drvn-listing-import-sweep', '37 3 * * *', 'select public.invoke_remediation_worker(''listing-imports'');', array['listingImports'], interval '26 hours'),
    ('drvn-marketplace-counts', '30 seconds', 'select public.refresh_marketplace_facet_counts();', array[]::text[], interval '10 minutes'),
    ('drvn-media-gc', '*/10 * * * *', 'select public.invoke_remediation_worker(''media-gc'');', array['media'], interval '45 minutes'),
    ('drvn-prune-rate-limits', '15 3 * * *', 'select public.prune_rate_limits();', array[]::text[], interval '26 hours'),
    ('drvn-release-reservations', '*/5 * * * *', 'select public.release_expired_reservations();', array[]::text[], interval '30 minutes'),
    ('drvn-saved-search-digests', '41 * * * *', 'select public.invoke_remediation_worker(''saved-search-digests'');', array['savedSearchDigests'], interval '3 hours'),
    ('drvn-saved-search-worker', '*/30 * * * *', 'select public.invoke_remediation_worker(''saved-searches'');', array['savedSearches'], interval '90 minutes'),
    ('drvn-search-words', '23 * * * *', 'select public.refresh_search_words();', array[]::text[], interval '3 hours'),
    ('drvn-search-worker', '*/2 * * * *', 'select public.invoke_remediation_worker(''search'');', array['search'], interval '30 minutes'),
    ('drvn-transfer-worker', '*/10 * * * *', 'select public.mark_due_transfer_intents(); select public.invoke_transfer_worker();',
      array['expiries','captures','transfers','transferReconciliation','refunds','labelVoids','returns','disputes','payoutDeadlines','alerts','receipts','analytics','orderEmails'],
      interval '30 minutes')
$function$;

drop table public.explore_builder_rankings;
drop table public.explore_trending_models;
