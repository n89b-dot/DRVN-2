-- The five post tables and the two post-photo buckets are dropped, and no
-- function, rule or check that stays names a post (build plan step 6, second
-- pull request; PRD W-8, §5; findings B8, B9, B11, B12, B15, F5).
--
-- THIS FILE DROPS TABLES AND CANNOT BE UNDONE. It is applied to a database
-- only when (a) 20261208160000_delete_posts.sql is on it, so the tables are
-- empty, (b) the two post-photo folders have been checked empty in storage,
-- (c) the app that reads no post table (step 6, first pull request) is what
-- is running and no account export or deletion job is mid-run, and (d) Neil
-- has confirmed that database. It checks (a) and (b) itself and stops if
-- either is not so.
--
-- The order is the reverse of the repo's usual rule (app first, then the
-- file) and the order inside it matters (finding B12):
--
--   0. It stops unless the five tables hold no row, storage holds no file in
--      either post-photo bucket, no kept row points into the post-photo
--      folder, and no post photo is still waiting in the cleanup queue.
--   1. Leftover bookkeeping rows that name the post-photo folder are deleted,
--      so the checks narrowed in (4) accept what remains.
--   2. Every kept function that named a post table or the post-photo folder
--      is re-created without it. Each is the function as it stood with the
--      post branch cut out and nothing else changed, except where noted.
--      private.photo_signable_positions is one of them: the two post tables
--      leave the list before they are dropped, or photo_signing_ready would
--      answer false and no photo anywhere would be signed (finding B8).
--   3. garage_car_stats and saved_counts change shape, so each is dropped,
--      created and has its access set again (finding B9). saved_page loses
--      its 'post' and 'followed_build' sections.
--   4. The checks that listed a post value are narrowed: saved posts, reports
--      on posts and replies, the post search index, the post-photo folder in
--      three bucket checks, the 'stripped' quarantine action and the
--      'post_deleted' cleanup reason.
--   5. The five storage rules that named the post-photo folder are re-created
--      without it.
--   6. The five tables are dropped, children first. No cascade: nothing
--      outside them points at them.
--   7. The functions only the post tables used are dropped.
--   8. The two buckets are removed. Hosted storage refuses a delete from its
--      tables unless storage.allow_delete_query is set; it is set for that
--      one statement, and (0) has already proved the buckets hold nothing.
--
-- Closed by default, as everywhere: each re-created function keeps its
-- owner's rights and pinned search_path, has execute revoked from everyone
-- and granted back by name to exactly the roles that had it.

-- ── 0. Stop unless there is nothing left to lose ─────────────────────────
do $$
declare
  n bigint;
begin
  -- First, before this file touches anything else: every table that can hold
  -- a photo address is held against writes to the end of the transaction, so
  -- nothing checked below can change under it. Taken before the cleanup
  -- queue is touched in (1), which is the order the app takes them in (a
  -- car deletion writes the car, then queues its photos), so the two cannot
  -- wait on each other. A hold that cannot be had in five seconds stops the
  -- file, changing nothing: apply again when the database is quieter.
  perform set_config('lock_timeout', '5s', true);
  lock table public.profiles, public.cars, public.car_images, public.car_hotspots, public.mod_items,
             public.listing_images, public.order_items, public.order_item_snapshot_images,
             public.messages, public.agent_messages, public.dispute_evidence, private.photo_refs_quarantined
    in share row exclusive mode;
  select (select count(*) from public.activity_posts) + (select count(*) from public.activity_images)
       + (select count(*) from public.activity_post_listings) + (select count(*) from public.activity_comments)
       + (select count(*) from public.activity_reactions) into n;
  if n > 0 then
    raise exception 'The post tables still hold % row(s): apply 20261208160000_delete_posts.sql first', n;
  end if;
  select count(*) into n from storage.objects where bucket_id in ('activity-images', 'public-activity-images');
  if n > 0 then
    raise exception 'Storage still holds % file(s) in the post-photo buckets: empty them through the Storage API first', n;
  end if;
  select count(*) into n from private.storage_reference_rows() where bucket in ('activity-images', 'public-activity-images');
  if n > 0 then
    raise exception '% kept row(s) still point into the post-photo folder: move each file first (remap_public_media)', n;
  end if;
  -- Two places that inventory does not read (Codex's review, 8 December
  -- 2026): a photo reference set aside in the quarantine, which can be put
  -- back on its row, and an order's frozen snapshot naming the folder in any
  -- spelling.
  select (select count(*) from private.photo_refs_quarantined
           where value like '%activity-images%' or row_data::text like '%activity-images%')
       + (select count(*) from public.order_items where commercial_snapshot::text like '%activity-images%') into n;
  if n > 0 then
    raise exception '% quarantined photo reference(s) or order snapshot(s) still name the post-photo folder: settle each by hand first', n;
  end if;
  select count(*) into n from public.media_cleanup_queue where reason = 'post_deleted';
  if n > 0 then
    raise exception '% post photo(s) are still waiting in the cleanup queue: let the media job finish first', n;
  end if;
  select (select count(*) from public.saves where target_type = 'post')
       + (select count(*) from public.reports where subject_type in ('post', 'comment'))
       + (select count(*) from public.search_rebuilds where entity = 'update') into n;
  if n > 0 then
    raise exception '% saved post(s), post report(s) or post index rebuild(s) remain: apply 20261208160000_delete_posts.sql first', n;
  end if;
end $$;

-- ── 1. Bookkeeping rows that name the post-photo folder ──────────────────
-- None of these is a member's content. The files they describe are gone
-- (checked above): the record of a public copy, a cached signed address, a
-- finished account deletion's storage task, an upload never attached, a
-- cleanup entry, and the media job's own notes on a path.
delete from public.public_photo_copies where bucket = 'activity-images';
delete from private.photo_signatures where bucket = 'activity-images';
delete from public.deletion_storage_tasks where bucket = 'activity-images';
delete from public.staged_uploads where bucket = 'activity-images';
delete from public.media_cleanup_queue where bucket = 'activity-images';
delete from private.media_deletion_claims where bucket in ('activity-images', 'public-activity-images');
delete from private.media_rewrite_claims where bucket in ('activity-images', 'public-activity-images');
delete from private.photo_metadata_scrubs where bucket in ('activity-images', 'public-activity-images');

-- ── 2. Kept functions, without posts ─────────────────────────────────────

CREATE OR REPLACE FUNCTION private.copyright_blocked_media_purge()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_keys text[];
  k text;
begin
  select coalesce(array_agg(distinct a.object_key order by a.object_key), '{}') into v_keys from added a;
  -- Waits for any write that is checking these objects right now, in key
  -- order; anything it committed is visible to the statements below, and
  -- anything after sees the rows and is refused.
  foreach k in array v_keys loop
    perform pg_advisory_xact_lock(hashtextextended('drvn-media:' || k, 0));
  end loop;
  delete from public.order_item_snapshot_images where private.media_object_key(url) = any(v_keys);
  delete from public.listing_images where private.media_object_key(url) = any(v_keys);
  delete from public.car_images where private.media_object_key(url) = any(v_keys);
  delete from public.car_hotspots where private.media_object_key(image_url) = any(v_keys);
  update public.mod_items set image_url = null where private.media_object_key(image_url) = any(v_keys);
  update public.cars set cover_image_url = null where private.media_object_key(cover_image_url) = any(v_keys);
  update public.profiles set avatar_url = null where private.media_object_key(avatar_url) = any(v_keys);
  return null;
end;
$function$;
revoke all on function private.copyright_blocked_media_purge() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.foreign_photo_ref_counts()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (
    select case when owner_id is null then 'owner_unknown'
                when relation in ('cars', 'mod_items') then relation || '.' || field
                else relation end as k,
           count(*) as n
      from private.photo_ref_candidates()
     group by 1
  ) x;
$function$;
revoke all on function private.foreign_photo_ref_counts() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.enqueue_deleted_media()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_urls text[];
  v_reason text;
  v_owner uuid;
  v_origin text;
  v_prefix text;
begin
  -- Cleanup authority comes from the deleted row's real owner, never from a
  -- URL: a row could name anyone's upload. Only objects in that
  -- owner's own folder, on our own storage origin, are queued; with no
  -- recorded origin nothing is (fail closed, like member writes).
  select value into v_origin from public.job_config where key = 'media_storage_origin';
  if v_origin is null or v_origin !~ '^https?://[^/?#@]+/?$' then return old; end if;
  v_prefix := rtrim(v_origin, '/') || '/storage/v1/';

  if tg_table_name = 'cars' then
    v_reason := 'car_deleted';
    v_owner := old.owner_id;
    select array_agg(u) into v_urls from (
      select old.cover_image_url as u
      union all select url from public.car_images where car_id = old.id
      union all select image_url from public.mod_items where car_id = old.id
      -- A pin's photo can outlive its gallery row (removed from the gallery,
      -- pins left on it); the cascade would drop it unqueued.
      union all select image_url from public.car_hotspots where car_id = old.id
    ) s;
  elsif tg_table_name = 'listings' then
    v_reason := 'listing_deleted';
    v_owner := old.seller_id;
    select array_agg(url) into v_urls from public.listing_images where listing_id = old.id;
  end if;
  if v_owner is null then return old; end if;

  insert into public.media_cleanup_queue (bucket, path, owner_id, reason)
  select split_part(k, '/', 1), substr(k, length(split_part(k, '/', 1)) + 2), v_owner, v_reason
    from (
      select distinct private.media_object_key(u) as k
        from unnest(coalesce(v_urls, '{}')) u
       where left(u, length(v_prefix)) = v_prefix
    ) keys
   where k is not null
     and split_part(k, '/', 1) in ('avatars', 'car-images', 'listing-images')
     and split_part(k, '/', 2) = v_owner::text
  on conflict (bucket, path) do update
    set enqueued_at = now(), attempts = 0, next_attempt_at = now(), last_error = null, reason = excluded.reason,
        generation = gen_random_uuid()
    where media_cleanup_queue.owner_id = excluded.owner_id;
  return old;
end;
$function$;
revoke all on function private.enqueue_deleted_media() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.guard_member_media_ref()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_new jsonb := to_jsonb(new);
  v_url text := v_new ->> tg_argv[0];
  v_owner uuid;
begin
  if v_url is null then return new; end if;
  if tg_op = 'UPDATE' and v_url is not distinct from (to_jsonb(old) ->> tg_argv[0]) then return new; end if;
  -- 20261110120000: every writer, whatever its role.
  if private.media_url_blocked(v_url) then
    raise exception 'This photo was removed after a copyright notice and can''t be used again' using errcode = '42501';
  end if;
  if coalesce(auth.role(), '') <> 'authenticated' then return new; end if;
  case
    when tg_argv[1] like 'self:%' then v_owner := (v_new ->> substr(tg_argv[1], 6))::uuid;
    when tg_argv[1] = 'car' then select c.owner_id into v_owner from public.cars c where c.id = (v_new ->> 'car_id')::uuid;
    when tg_argv[1] = 'listing' then select l.seller_id into v_owner from public.listings l where l.id = (v_new ->> 'listing_id')::uuid;
    else v_owner := null;
  end case;
  if not private.member_media_ref_ok(v_url, v_owner) then
    raise exception 'Photos must be your own uploads to DRVN' using errcode = '42501';
  end if;
  return new;
end;
$function$;
revoke all on function private.guard_member_media_ref() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.guard_staged_upload()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if tg_op = 'UPDATE' then
    if new.owner_id is distinct from old.owner_id or new.bucket is distinct from old.bucket
       or new.path is distinct from old.path or new.url is distinct from old.url then
      raise exception 'A staged upload''s object cannot change' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.bucket not in ('avatars', 'car-images', 'listing-images', 'dispute-evidence', 'message-photos')
     or not coalesce(private.media_path_ok(new.path), false)
     or split_part(new.path, '/', 1) <> new.owner_id::text
     or private.media_object_key(new.url) is distinct from new.bucket || '/' || new.path then
    raise exception 'A staged upload must name an object in its owner''s own folder' using errcode = '42501';
  end if;
  return new;
end;
$function$;
revoke all on function private.guard_staged_upload() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.member_media_ref_ok(p_url text, p_owner uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  k text;
  v_origin text;
  v_prefix text;
begin
  if p_url is null then return true; end if;
  if p_owner is null or length(p_url) > 2000 or p_url ~ '[?#%@\\[:space:][:cntrl:]]' then return false; end if;
  if p_url !~ '^https?://[^/]+/storage/v1/object/public/' then return false; end if;
  k := private.media_object_key(p_url);
  if k is null
     or split_part(k, '/', 1) not in ('avatars', 'car-images', 'listing-images')
     or split_part(k, '/', 2) <> p_owner::text then
    return false;
  end if;
  -- Fail closed: until the deployment records its storage origin (see
  -- docs/production-runbook.md), no new member photo reference is accepted —
  -- otherwise one saved on another host before then would never be
  -- revalidated.
  select value into v_origin from public.job_config where key = 'media_storage_origin';
  if v_origin is null or v_origin !~ '^https?://[^/?#@]+/?$' then return false; end if;
  v_prefix := rtrim(v_origin, '/') || '/storage/v1/object/public/';
  if left(p_url, length(v_prefix)) <> v_prefix then return false; end if;
  -- 20261110120000: taken down means never attached again.
  if private.media_url_blocked(p_url) then return false; end if;
  return true;
end;
$function$;
revoke all on function private.member_media_ref_ok(p_url text, p_owner uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.photo_ref_candidates()
 RETURNS TABLE(relation text, field text, row_id uuid, value text, owner_id uuid, row_data jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select 'car_images', 'url', ci.id, ci.url, c.owner_id, to_jsonb(ci)
    from public.car_images ci left join public.cars c on c.id = ci.car_id
   where private.photo_names_member_object(ci.url) and (c.owner_id is null or not private.photo_in_owner_folder(ci.url, c.owner_id))
  union all
  select 'car_hotspots', 'image_url', h.id, h.image_url, c.owner_id, to_jsonb(h)
    from public.car_hotspots h left join public.cars c on c.id = h.car_id
   where private.photo_names_member_object(h.image_url) and (c.owner_id is null or not private.photo_in_owner_folder(h.image_url, c.owner_id))
  union all
  select 'listing_images', 'url', li.id, li.url, l.seller_id, to_jsonb(li)
    from public.listing_images li left join public.listings l on l.id = li.listing_id
   where private.photo_names_member_object(li.url) and (l.seller_id is null or not private.photo_in_owner_folder(li.url, l.seller_id))
  union all
  select 'order_item_snapshot_images', 'url', s.id, s.url, o.seller_id, to_jsonb(s)
    from public.order_item_snapshot_images s
    left join public.order_items oi on oi.id = s.order_item_id
    left join public.orders o on o.id = oi.order_id
   where private.photo_names_member_object(s.url) and (o.seller_id is null or not private.photo_in_owner_folder(s.url, o.seller_id))
  union all
  select 'cars', 'cover_image_url', c.id, c.cover_image_url, c.owner_id, to_jsonb(c)
    from public.cars c
   where private.photo_names_member_object(c.cover_image_url) and (c.owner_id is null or not private.photo_in_owner_folder(c.cover_image_url, c.owner_id))
  union all
  select 'mod_items', 'image_url', m.id, m.image_url, c.owner_id, to_jsonb(m)
    from public.mod_items m left join public.cars c on c.id = m.car_id
   where private.photo_names_member_object(m.image_url) and (c.owner_id is null or not private.photo_in_owner_folder(m.image_url, c.owner_id));
$function$;
revoke all on function private.photo_ref_candidates() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.photo_names_member_object(p_url text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  select coalesce(split_part(private.media_object_key(p_url), '/', 1) in ('car-images', 'listing-images'), false);
$function$;
revoke all on function private.photo_names_member_object(p_url text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.photo_in_owner_folder(p_url text, p_owner uuid)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  select case
    when p_url is null then true
    when private.media_object_key(p_url) is null then true
    when split_part(private.media_object_key(p_url), '/', 1) not in ('car-images', 'listing-images') then true
    else p_owner is not null and split_part(private.media_object_key(p_url), '/', 2) = p_owner::text
  end;
$function$;
revoke all on function private.photo_in_owner_folder(p_url text, p_owner uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.photo_signable_positions()
 RETURNS TABLE(kind text, relation text, field text, source text)
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  values
    ('column', 'cars', 'cover_image_url', null::text),
    ('column', 'car_images', 'url', null::text),
    ('column', 'car_hotspots', 'image_url', null::text),
    ('column', 'mod_items', 'image_url', null::text),
    ('column', 'listing_images', 'url', null::text),
    ('column', 'order_item_snapshot_images', 'url', null::text),
    ('rpc', 'seller_listing_stats', 'cover_url', 'listing_images.url')
$function$;
revoke all on function private.photo_signable_positions() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.public_photo_refs(p_owner uuid DEFAULT NULL::uuid)
 RETURNS TABLE(bucket text, path text, owner_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with shown(k, owner) as (
    -- A part for sale, held, sold or paused. Paused keeps its copy: pausing
    -- is meant to be undone.
    select private.media_object_key(li.url), l.seller_id
      from public.listing_images li join public.listings l on l.id = li.listing_id
     where l.status in ('active', 'reserved', 'sold', 'paused') and (p_owner is null or l.seller_id = p_owner)
    -- A public car: its cover, gallery, pins and the parts on its sheet.
    union all select private.media_object_key(c.cover_image_url), c.owner_id
      from public.cars c where c.is_public and (p_owner is null or c.owner_id = p_owner)
    union all select private.media_object_key(ci.url), c.owner_id
      from public.car_images ci join public.cars c on c.id = ci.car_id
     where c.is_public and (p_owner is null or c.owner_id = p_owner)
    union all select private.media_object_key(h.image_url), c.owner_id
      from public.car_hotspots h join public.cars c on c.id = h.car_id
     where c.is_public and (p_owner is null or c.owner_id = p_owner)
    union all select private.media_object_key(m.image_url), c.owner_id
      from public.mod_items m join public.cars c on c.id = m.car_id
     where c.is_public and (p_owner is null or c.owner_id = p_owner)
  )
  select distinct split_part(s.k, '/', 1), substr(s.k, length(split_part(s.k, '/', 1)) + 2), s.owner
    from shown s
   where s.k is not null
     and split_part(s.k, '/', 1) in ('car-images', 'listing-images')
     -- Only a photo in its owner's own folder is copied on their account.
     and split_part(s.k, '/', 2) = s.owner::text
     -- A path the copy's address can carry as it is.
     and substr(s.k, length(split_part(s.k, '/', 1)) + 2) ~ '^[A-Za-z0-9][A-Za-z0-9/_.-]+$'
     -- Taken down means no copy, ever.
     and not exists (select 1 from public.copyright_blocked_media b where b.object_key = s.k);
$function$;
revoke all on function private.public_photo_refs(p_owner uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.quarantine_foreign_photo_refs()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  n integer;
begin
  create temp table photo_ref_moving on commit drop as
    select * from private.photo_ref_candidates() where owner_id is not null;
  insert into private.photo_refs_quarantined (relation, field, value, row_data, action, owner_id, folder_owner)
  select m.relation, m.field, m.value, m.row_data,
         case when m.relation in ('cars', 'mod_items') then 'cleared' else 'deleted' end,
         m.owner_id, split_part(private.media_object_key(m.value), '/', 2)
    from photo_ref_moving m;
  get diagnostics n = row_count;

  delete from public.car_images where id in (select row_id from photo_ref_moving where relation = 'car_images');
  delete from public.car_hotspots where id in (select row_id from photo_ref_moving where relation = 'car_hotspots');
  delete from public.listing_images where id in (select row_id from photo_ref_moving where relation = 'listing_images');
  delete from public.order_item_snapshot_images where id in (select row_id from photo_ref_moving where relation = 'order_item_snapshot_images');
  update public.cars set cover_image_url = null where id in (select row_id from photo_ref_moving where relation = 'cars');
  update public.mod_items set image_url = null where id in (select row_id from photo_ref_moving where relation = 'mod_items');
  drop table photo_ref_moving;
  return n;
end;
$function$;
revoke all on function private.quarantine_foreign_photo_refs() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.photo_row_owner(p_kind text, p_row jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_owner uuid;
begin
  if p_kind like 'self:%' then
    return (p_row ->> substr(p_kind, 6))::uuid;
  elsif p_kind = 'car' then
    select c.owner_id into v_owner from public.cars c where c.id = (p_row ->> 'car_id')::uuid;
  elsif p_kind = 'listing' then
    select l.seller_id into v_owner from public.listings l where l.id = (p_row ->> 'listing_id')::uuid;
  elsif p_kind = 'order_item' then
    select o.seller_id into v_owner
      from public.order_items oi join public.orders o on o.id = oi.order_id
     where oi.id = (p_row ->> 'order_item_id')::uuid;
  else
    raise exception 'Unknown photo owner kind % (N940)', p_kind;
  end if;
  return v_owner;
end;
$function$;
revoke all on function private.photo_row_owner(p_kind text, p_row jsonb) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.refuse_blocked_contact()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_actor uuid;
  v_other uuid;
  v_seller uuid;
begin
  case tg_table_name
    when 'messages' then
      -- Lifecycle events are DRVN's, not the member's. Only a trusted
      -- writer can get here with one: messages_00_member_events refuses a
      -- member's.
      if new.kind = 'event' then return new; end if;
      v_actor := new.sender_id;
      v_other := new.recipient_id;
      -- The order exception: only communication attached to an order the
      -- two of them share, so an open order can still be finished.
      if new.order_id is not null and exists (
        select 1 from public.orders o
         where o.id = new.order_id
           and ((o.buyer_id = v_actor and o.seller_id = v_other) or (o.seller_id = v_actor and o.buyer_id = v_other))
      ) then
        return new;
      end if;
    when 'offers' then
      select l.seller_id into v_seller from public.listings l where l.id = new.listing_id;
      v_actor := new.buyer_id;
      v_other := v_seller;
    when 'offer_rounds' then
      -- Moves that end a negotiation only reduce contact, so a block never
      -- stops them: DRVN's own moves (a lapsed offer expiring, rival offers
      -- expiring when the part sells — purchase_finalize, after the payment
      -- succeeded — a withdrawal DRVN makes), any expiry, a decline by
      -- either party, and the offer's maker withdrawing it. Refusing them
      -- would roll back the work they're part of, or leave the blocked
      -- offer stuck open. New proposals and agreement — an offer, a
      -- counter, an accept, a below-minimum attempt — by a member or the
      -- agent are still refused.
      if new.actor_role = 'system'
         or new.kind in ('expire', 'decline')
         or (new.kind = 'withdraw' and new.actor_role = 'buyer') then
        return new;
      end if;
      select l.seller_id into v_seller from public.listings l where l.id = new.listing_id;
      v_actor := new.buyer_id;
      v_other := v_seller;
    when 'listing_questions' then
      select l.seller_id into v_seller from public.listings l where l.id = new.listing_id;
      v_actor := new.author_id;
      if v_actor = v_seller and new.parent_id is not null then
        select q.author_id into v_other from public.listing_questions q where q.id = new.parent_id;
      else
        v_other := v_seller;
      end if;
    when 'follows' then
      v_actor := new.follower_id;
      v_other := new.target_id;
    else
      return new;
  end case;
  if v_actor is null or v_other is null or v_actor = v_other then
    return new;
  end if;
  -- Serialise with a concurrent block between the two, then check: this
  -- statement runs after the lock, so it sees a block that committed while
  -- this write waited.
  perform private.lock_member_pair(v_actor, v_other);
  if private.either_blocked(v_actor, v_other) then
    raise exception 'You can''t contact this member.' using errcode = 'BL403';
  end if;
  return new;
end;
$function$;
revoke all on function private.refuse_blocked_contact() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.restore_quarantined_photo_ref(p_id bigint)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  q private.photo_refs_quarantined%rowtype;
  v_rows integer;
begin
  select * into strict q from private.photo_refs_quarantined where id = p_id for update;
  if q.action = 'deleted' then
    execute format('insert into public.%I select * from jsonb_populate_record(null::public.%I, $1)', q.relation, q.relation) using q.row_data;
  elsif q.action = 'cleared' then
    execute format('update public.%I set %I = $1 where id = ($2 ->> ''id'')::uuid and %I is null', q.relation, q.field, q.field)
      using q.value, q.row_data;
    get diagnostics v_rows = row_count;  -- EXECUTE does not set FOUND
    if v_rows = 0 then
      raise exception 'Not restored: %.% on that row was changed or removed since it was moved aside (N940)', q.relation, q.field
        using errcode = '55000';
    end if;
  else
    raise exception 'Not restored: % is not a way a photo is moved aside (N940)', q.action using errcode = '55000';
  end if;
  delete from private.photo_refs_quarantined where id = p_id;
  return q.relation || '.' || q.field || ' ' || q.action || ' reference restored';
end;
$function$;
revoke all on function private.restore_quarantined_photo_ref(p_id bigint) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.storage_reference_rows()
 RETURNS TABLE(source text, bucket text, path text, retention_expired boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with refs(source, k, expired) as (
    select 'car_images', private.media_object_key(url), false from public.car_images
    union all select 'listing_images', private.media_object_key(url), false from public.listing_images
    union all select 'order_item_snapshot_images', private.media_object_key(url), false from public.order_item_snapshot_images
    union all select 'profiles.avatar_url', private.media_object_key(avatar_url), false from public.profiles
    union all select 'cars.cover_image_url', private.media_object_key(cover_image_url), false from public.cars
    union all select 'mod_items.image_url', private.media_object_key(image_url), false from public.mod_items
    union all select 'car_hotspots.image_url', private.media_object_key(image_url), false from public.car_hotspots
    -- Evidence by bare path (0027), legacy rows by URL or by bare path in url.
    union all select 'dispute_evidence', 'dispute-evidence/' || storage_path, false from public.dispute_evidence
      where private.media_path_ok(storage_path)
    union all select 'dispute_evidence',
      coalesce(private.media_object_key(url), case when private.media_path_ok(url) then 'dispute-evidence/' || url end), false
      from public.dispute_evidence
    union all select 'messages.attachments', 'message-photos/' || a, false
      from public.messages m cross join lateral unnest(m.attachments) a where private.media_path_ok(a)
    union all select 'agent_messages.images', private.media_object_key(i), private.agent_chat_photo_swept(am.created_at)
      from public.agent_messages am cross join lateral unnest(am.images) i
    union all select 'order_items.commercial_snapshot', unnest(private.json_media_keys(commercial_snapshot)), false
      from public.order_items where strpos(commercial_snapshot::text, '/storage/v1/') > 0
  )
  select r.source, split_part(r.k, '/', 1), substr(r.k, length(split_part(r.k, '/', 1)) + 2), bool_and(r.expired)
    from refs r
   where r.k is not null
   group by 1, 2, 3;
$function$;
revoke all on function private.storage_reference_rows() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.has_embedded_media_reference(p_url text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
 select exists(select 1 from public.car_hotspots where image_url=p_url)
 or exists(select 1 from public.dispute_evidence where url=p_url)
 or exists(select 1 from public.order_items where position(trim(both '"' from to_jsonb(p_url)::text) in commercial_snapshot::text)>0);
$function$;
revoke all on function public.has_embedded_media_reference(p_url text) from public, anon, authenticated;
grant execute on function public.has_embedded_media_reference(p_url text) to service_role;

CREATE OR REPLACE FUNCTION public.media_object_referenced(p_bucket text, p_path text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  k text;
begin
  if p_bucket is null or p_bucket !~ '^[a-z0-9_-]{1,63}$' or not coalesce(private.media_path_ok(p_path), false) then
    return true;
  end if;
  k := p_bucket || '/' || p_path;
  -- 20261110120000: a taken-down object is referenced only where a guard
  -- would have refused it (the photo columns the purge clears). A mention in
  -- an order's commercial snapshot can't pin it: the media worker deletes it,
  -- and the proxy refuses it meanwhile.
  if exists (select 1 from public.copyright_blocked_media b where b.object_key = k) then
    return exists (select 1 from public.car_images where private.media_object_key(url) = k)
      or exists (select 1 from public.listing_images where private.media_object_key(url) = k)
      or exists (select 1 from public.order_item_snapshot_images where private.media_object_key(url) = k)
      or exists (select 1 from public.profiles where private.media_object_key(avatar_url) = k)
      or exists (select 1 from public.cars where private.media_object_key(cover_image_url) = k)
      or exists (select 1 from public.mod_items where private.media_object_key(image_url) = k)
      or exists (select 1 from public.car_hotspots where private.media_object_key(image_url) = k);
  end if;
  return exists (select 1 from public.car_images where private.media_object_key(url) = k)
    or exists (select 1 from public.listing_images where private.media_object_key(url) = k)
    -- Purchase evidence (0049): the gallery frozen onto an order.
    or exists (select 1 from public.order_item_snapshot_images where private.media_object_key(url) = k)
    or exists (select 1 from public.profiles where private.media_object_key(avatar_url) = k)
    or exists (select 1 from public.cars where private.media_object_key(cover_image_url) = k)
    or exists (select 1 from public.mod_items where private.media_object_key(image_url) = k)
    or exists (select 1 from public.car_hotspots where private.media_object_key(image_url) = k)
    -- Dispute evidence is stored by bare path (0027); legacy rows by URL.
    or (p_bucket = 'dispute-evidence' and exists (
      select 1 from public.dispute_evidence de
       where de.storage_path = p_path or de.url = p_path or private.media_object_key(de.url) = k))
    -- Message photos are stored on the message by path (20260928140000).
    or (p_bucket = 'message-photos' and exists (
      select 1 from public.messages where attachments @> array[p_path]))
    -- Embedded references: the commercial snapshot. Every URL string in it
    -- is canonicalised (an escaped spelling still names its object); the
    -- substring test also keeps any bare path.
    or exists (select 1 from public.order_items
                where position(p_path in commercial_snapshot::text) > 0
                   or (strpos(commercial_snapshot::text, '/storage/v1/') > 0 and k = any(private.json_media_keys(commercial_snapshot))));
end;
$function$;
revoke all on function public.media_object_referenced(p_bucket text, p_path text) from public, anon, authenticated;
grant execute on function public.media_object_referenced(p_bucket text, p_path text) to service_role;

CREATE OR REPLACE FUNCTION public.photo_signatures_offer(p_window bigint, p_signed jsonb)
 RETURNS TABLE(bucket text, path text, signed_url text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- In key order, so two instances offering overlapping photos in different
  -- orders take the keys in the same order and never deadlock. Paths the
  -- table would refuse are left out, so one bad path can't fail the batch.
  insert into private.photo_signatures (bucket, path, signing_window, signed_url)
  select distinct on (o.bucket, o.path) o.bucket, o.path, p_window, o.signed_url
    from jsonb_to_recordset(coalesce(p_signed, '[]'::jsonb)) as o(bucket text, path text, signed_url text)
   where o.bucket in ('car-images', 'listing-images')
     and o.path is not null and length(o.path) between 3 and 512 and o.signed_url is not null
   order by o.bucket, o.path
  on conflict on constraint photo_signatures_pkey do nothing;

  -- Windows before the previous one can never be served again. Rows another
  -- offer is already removing are skipped, not waited for.
  delete from private.photo_signatures d
   where d.ctid in (
     select x.ctid from private.photo_signatures x
      where x.signing_window < p_window - 1
      limit 1000
      for update skip locked
   );

  return query
  select s.bucket, s.path, s.signed_url
    from jsonb_to_recordset(coalesce(p_signed, '[]'::jsonb)) as o(bucket text, path text)
    join private.photo_signatures s
      on s.bucket = o.bucket and s.path = o.path and s.signing_window = p_window;
end;
$function$;
revoke all on function public.photo_signatures_offer(p_window bigint, p_signed jsonb) from public, anon, authenticated;
grant execute on function public.photo_signatures_offer(p_window bigint, p_signed jsonb) to service_role;

CREATE OR REPLACE FUNCTION public.public_photo_copy_orphans(p_limit integer DEFAULT 100)
 RETURNS TABLE(bucket text, path text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- An object in a public bucket with no row saying why it is there: a copy
  -- whose making was interrupted between the write and the record. Fifteen
  -- minutes' grace, so a copy being made right now is not one.
  select substr(o.bucket_id, 8), o.name::text
    from storage.objects o
   where o.bucket_id in ('public-car-images', 'public-listing-images')
     and o.created_at < now() - interval '15 minutes'
     and not exists (select 1 from public.public_photo_copies c
                      where c.bucket = substr(o.bucket_id, 8) and c.path = o.name)
   order by o.created_at
   limit greatest(least(coalesce(p_limit, 100), 1000), 1);
$function$;
revoke all on function public.public_photo_copy_orphans(p_limit integer) from public, anon, authenticated;
grant execute on function public.public_photo_copy_orphans(p_limit integer) to service_role;

CREATE OR REPLACE FUNCTION public.remap_public_media(p_old text, p_new text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare changed int:=0; n int;
begin
 if p_old=p_new or length(p_old)>2000 or length(p_new)>2000 or position('/storage/v1/object/public/' in p_old)=0 or split_part(p_old,'/storage/v1/object/public/',1)<>split_part(p_new,'/storage/v1/object/public/',1) then raise exception 'Invalid media remap'; end if;
 -- Immutable financial evidence and embedded content require explicit review.
 if exists(select 1 from public.order_item_snapshot_images where url=p_old)
 or exists(select 1 from public.dispute_evidence where url=p_old)
 or exists(select 1 from public.order_items where position(p_old in commercial_snapshot::text)>0) then return jsonb_build_object('outcome','retained_for_review'); end if;
 update public.car_images set url=p_new where url=p_old; get diagnostics n=row_count; changed:=changed+n;
 update public.listing_images set url=p_new where url=p_old; get diagnostics n=row_count; changed:=changed+n;
 update public.profiles set avatar_url=p_new where avatar_url=p_old; get diagnostics n=row_count; changed:=changed+n;
 update public.cars set cover_image_url=p_new where cover_image_url=p_old; get diagnostics n=row_count; changed:=changed+n;
 update public.car_hotspots set image_url=p_new where image_url=p_old; get diagnostics n=row_count; changed:=changed+n;
 update public.staged_uploads set consumed_at=coalesce(consumed_at,now()) where url=p_old;
 return jsonb_build_object('outcome','remapped','references',changed);
end $function$;
revoke all on function public.remap_public_media(p_old text, p_new text) from public, anon, authenticated;
grant execute on function public.remap_public_media(p_old text, p_new text) to service_role;

CREATE OR REPLACE FUNCTION public.copyright_takedown(p_notice uuid, p_listing_ids uuid[], p_media_urls text[], p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_actor uuid := private.copyright_admin_step_up();
  v_notice public.copyright_notices;
  v_listings uuid[] := coalesce((select array_agg(distinct x) from unnest(coalesce(p_listing_ids, '{}')) x where x is not null), '{}');
  v_urls text[] := coalesce((select array_agg(distinct btrim(u)) from unnest(coalesce(p_media_urls, '{}')) u where btrim(coalesce(u, '')) <> ''), '{}');
  v_keys text[];
  v_removed uuid[];
  v_kept uuid[];
  v_owners uuid[];
  v_still text[];
  v_n int;
  v_counts jsonb := '{}'::jsonb;
  v_result jsonb;
begin
  if p_note is null or length(btrim(p_note)) < 1 or length(p_note) > 4000 then
    raise exception 'A note of 1–4000 characters is required' using errcode = '22023';
  end if;
  if cardinality(v_listings) + cardinality(v_urls) = 0 then
    raise exception 'Name at least one listing or photo to take down' using errcode = '22023';
  end if;
  if cardinality(v_listings) > 50 or cardinality(v_urls) > 200 then
    raise exception 'Take down at most 50 listings and 200 photos at a time' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(v_urls) u where private.media_object_key(u) is null) then
    raise exception 'Every photo must be a DRVN storage URL' using errcode = '22023';
  end if;

  select * into v_notice from public.copyright_notices where id = p_notice for update;
  if not found then
    raise exception 'Notice not found' using errcode = 'P0002';
  end if;
  if v_notice.status <> 'received' then
    raise exception 'This notice is already closed (%)', v_notice.status using errcode = '55000';
  end if;
  if (select count(*) from public.listings where id = any(v_listings)) <> cardinality(v_listings) then
    raise exception 'A listing named here does not exist' using errcode = 'P0002';
  end if;

  -- Listings: off the marketplace. One a checkout holds, or one already sold,
  -- keeps its status (the order owns it); its photos are purged regardless.
  perform 1 from public.listings where id = any(v_listings) order by id for update;
  with taken as (
    update public.listings
       set status = 'removed', removed_at = now(),
           removed_reason = left('Copyright notice: ' || btrim(p_note), 500)
     where id = any(v_listings) and status not in ('reserved', 'sold', 'removed')
    returning id
  )
  select coalesce(array_agg(id), '{}') into v_removed from taken;
  select coalesce(array_agg(id), '{}') into v_kept
    from public.listings where id = any(v_listings) and not (id = any(v_removed));

  -- Every object: the photos named, and every photo of those listings.
  select coalesce(array_agg(distinct k) filter (where k is not null), '{}') into v_keys
    from (
      select private.media_object_key(u) as k from unnest(v_urls) u
      union all
      select private.media_object_key(li.url) from public.listing_images li where li.listing_id = any(v_listings)
    ) s;

  -- Who held them: told afterwards (the app sends the notices).
  select coalesce(array_agg(distinct o), '{}') into v_owners
    from (
      select seller_id as o from public.listings where id = any(v_listings)
      union all
      select case when split_part(k, '/', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                  then split_part(k, '/', 2)::uuid end
        from unnest(v_keys) k
    ) s
   where o is not null and exists (select 1 from public.profiles p where p.id = o);

  -- Purge every place the object is held. The order snapshot first: it is
  -- the copy a buyer's order would otherwise keep showing for ever.
  delete from public.order_item_snapshot_images where private.media_object_key(url) = any(v_keys);
  get diagnostics v_n = row_count; v_counts := v_counts || jsonb_build_object('order_snapshot_photos', v_n);
  delete from public.listing_images where private.media_object_key(url) = any(v_keys);
  get diagnostics v_n = row_count; v_counts := v_counts || jsonb_build_object('listing_photos', v_n);
  delete from public.car_images where private.media_object_key(url) = any(v_keys);
  get diagnostics v_n = row_count; v_counts := v_counts || jsonb_build_object('car_photos', v_n);
  delete from public.car_hotspots where private.media_object_key(image_url) = any(v_keys);
  get diagnostics v_n = row_count; v_counts := v_counts || jsonb_build_object('hotspots', v_n);
  update public.mod_items set image_url = null where private.media_object_key(image_url) = any(v_keys);
  get diagnostics v_n = row_count; v_counts := v_counts || jsonb_build_object('mod_photos', v_n);
  update public.cars set cover_image_url = null where private.media_object_key(cover_image_url) = any(v_keys);
  get diagnostics v_n = row_count; v_counts := v_counts || jsonb_build_object('car_covers', v_n);
  update public.profiles set avatar_url = null where private.media_object_key(avatar_url) = any(v_keys);
  get diagnostics v_n = row_count; v_counts := v_counts || jsonb_build_object('avatars', v_n);

  insert into public.copyright_blocked_media (object_key, notice_id)
  select k, p_notice from unnest(v_keys) k
  on conflict (object_key) do nothing;

  -- Storage: the media worker deletes each object once nothing references
  -- it (its own check, under a lock). Only member folders are queued; the
  -- folder names the owner, as every member upload path does.
  insert into public.media_cleanup_queue (bucket, path, owner_id, reason)
  select split_part(k, '/', 1), substr(k, length(split_part(k, '/', 1)) + 2), split_part(k, '/', 2)::uuid, 'copyright_takedown'
    from unnest(v_keys) k
   where split_part(k, '/', 1) in ('avatars', 'car-images', 'listing-images')
     and split_part(k, '/', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  on conflict (bucket, path) do update
    set enqueued_at = now(), attempts = 0, next_attempt_at = now(), last_error = null,
        reason = excluded.reason, generation = gen_random_uuid()
    where media_cleanup_queue.owner_id = excluded.owner_id;

  -- What this couldn't purge (an order's record or a message still names it).
  select coalesce(array_agg(k order by k), '{}') into v_still
    from unnest(v_keys) k
   where public.media_object_referenced(split_part(k, '/', 1), substr(k, length(split_part(k, '/', 1)) + 2));

  v_result := jsonb_build_object(
    'removedListings', to_jsonb(v_removed),
    'keptListingStatus', to_jsonb(v_kept),
    'objects', to_jsonb(v_keys),
    'purged', v_counts,
    'stillReferenced', to_jsonb(v_still),
    'owners', to_jsonb(v_owners)
  );

  update public.copyright_notices
     set status = 'actioned', resolved_by = v_actor, resolved_at = now(), resolution_note = p_note, takedown = v_result
   where id = p_notice;

  insert into public.admin_audit_log (actor_id, action, subject_type, subject_id, reason, metadata)
  values (v_actor, 'copyright.takedown', 'copyright_notice', p_notice, p_note,
          jsonb_build_object('phase', 'completed') || v_result);

  return v_result;
end;
$function$;
revoke all on function public.copyright_takedown(p_notice uuid, p_listing_ids uuid[], p_media_urls text[], p_note text) from public, anon, authenticated;
grant execute on function public.copyright_takedown(p_notice uuid, p_listing_ids uuid[], p_media_urls text[], p_note text) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.saved_page(p_collection text, p_limit integer DEFAULT 24, p_before_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_before_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(target_id uuid, saved_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 24), 1), 101);
  v_positioned boolean := p_before_at is not null and p_before_id is not null;
begin
  if p_collection = 'build' then
    return query
    select s.target_id, s.created_at from public.saves s
    where s.user_id = auth.uid() and s.target_type = 'car'
      and exists (select 1 from public.cars c where c.id = s.target_id)
      and (not v_positioned or (s.created_at, s.target_id) < (p_before_at, p_before_id))
    order by s.created_at desc, s.target_id desc limit v_limit;
  elsif p_collection = 'unavailable_part' then
    return query
    select s.target_id, s.created_at from public.saves s
    where s.user_id = auth.uid() and s.target_type = 'listing'
      and not exists (select 1 from public.listings l where l.id = s.target_id)
      and (not v_positioned or (s.created_at, s.target_id) < (p_before_at, p_before_id))
    order by s.created_at desc, s.target_id desc limit v_limit;
  elsif p_collection = 'followed_seller' then
    return query
    select f.target_id, f.created_at from public.follows f
    where f.follower_id = auth.uid() and f.target_type = 'profile'
      and exists (select 1 from public.profiles pr where pr.id = f.target_id)
      and (not v_positioned or (f.created_at, f.target_id) < (p_before_at, p_before_id))
    order by f.created_at desc, f.target_id desc limit v_limit;
  else
    raise exception 'Unknown saved collection' using errcode = '22023';
  end if;
end;
$function$;
revoke all on function public.saved_page(p_collection text, p_limit integer, p_before_at timestamp with time zone, p_before_id uuid) from public, anon, authenticated;
grant execute on function public.saved_page(p_collection text, p_limit integer, p_before_at timestamp with time zone, p_before_id uuid) to authenticated, service_role;
comment on function public.saved_page(p_collection text, p_limit integer, p_before_at timestamp with time zone, p_before_id uuid) is 'One page of a Saved section (build, unavailable_part, followed_seller) the caller can see, newest first from a (saved_at, id) position (N68).';

CREATE OR REPLACE FUNCTION public.scrub_deleted_account(p_user uuid, p_email_digest text, p_digest_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_request public.account_deletion_requests%rowtype;
  v_blockers jsonb;
  v_last_activity timestamptz;
  v_username text;
  v_counts jsonb := '{}'::jsonb;
  n integer;
  removed constant text := 'Removed: this member deleted their account.';
  left_drvn constant text := 'A member who has since left DRVN';
begin
  if p_user is null then
    raise exception 'A deletion scrub needs an account' using errcode = '22023';
  end if;
  -- The deletion lock the hold gate, finalise and the hold requeue take
  -- (20261108130400), so a hold can't commit halfway through a scrub.
  perform pg_advisory_xact_lock(private.account_deletion_lock_key(p_user));

  select * into v_request from public.account_deletion_requests where user_id = p_user for update;
  -- A case resumed after a hold still reads temporary_financial_hold until
  -- its outcome is recorded, so the live blocker check below decides.
  if not found
     or not exists (select 1 from public.remediation_jobs j where j.dedup_key = 'delete:' || p_user::text) then
    raise exception 'This account has no deletion under way' using errcode = '55000';
  end if;
  -- Never while money is still moving: the other party may need the address.
  v_blockers := public.account_deletion_blockers(p_user);
  if coalesce((v_blockers->>'financial_hold')::boolean, true) then
    raise exception 'This account still has orders or payments in progress' using errcode = '55000';
  end if;
  if v_request.email_digest is null and p_email_digest is not null then
    if p_email_digest !~ '^[0-9a-f]{64}$' or nullif(btrim(p_digest_key), '') is null then
      raise exception 'The email digest is malformed' using errcode = '22023';
    end if;
  end if;

  perform set_config('drvn.account_scrub', p_user::text, true);

  -- Auth: the email, the phone, the sign-in metadata, and linked identities
  -- (a Google identity carries the email and name). Sessions were revoked
  -- by the ban before this runs.
  update auth.users
     set email = null,
         email_change = '',
         raw_user_meta_data = '{}'::jsonb
   where id = p_user;
  if exists (select 1 from information_schema.columns
              where table_schema = 'auth' and table_name = 'users' and column_name = 'phone') then
    update auth.users set phone = null, phone_change = '' where id = p_user;
  end if;
  if to_regclass('auth.identities') is not null then
    update auth.identities
       set identity_data = jsonb_strip_nulls(jsonb_build_object(
             'sub', identity_data->'sub', 'provider_id', identity_data->'provider_id'))
     where user_id = p_user;
  end if;
  delete from public.account_emails where user_id = p_user;
  update public.beta_memberships
     set email_normalized = 'deleted-' || p_user::text || '@deleted.invalid'
   where user_id = p_user;
  update public.beta_invitations
     set email_normalized = 'deleted-' || p_user::text || '@deleted.invalid'
   where consumed_by = p_user;

  -- The profile: the handle is retired (N38), never handed out again.
  select username into v_username from public.profiles where id = p_user;
  if v_username is not null and v_username ~ '^[a-z0-9_]{3,30}$' then
    -- N418: the claim's lock (guard_username_choice), so a claim of this
    -- handle can't slip in between the tombstone and the commit.
    perform pg_advisory_xact_lock(private.username_lock_key(v_username));
    insert into private.username_tombstones (username) values (v_username) on conflict (username) do nothing;
  end if;
  update public.profiles
     set avatar_url = null, display_name = 'Deleted member', username = null, bio = null,
         headline = null, location = null, country = null, region = null, store_note = null,
         main_car_id = null, default_offer_floor_pct = null, links = '[]'::jsonb
   where id = p_user;

  -- Addresses: their ship-from and return addresses, the delivery details
  -- on orders they bought (country and the collection flag stay, as keys),
  -- and the shipping snapshot a checkout journalled.
  delete from public.seller_fulfillment_profiles where seller_id = p_user;
  update public.orders
     set ship_name = null, ship_line1 = null, ship_line2 = null, ship_city = null,
         ship_postcode = null, ship_state = null, ship_phone = null,
         accepted_checkout_shipping = case when accepted_checkout_shipping is null then null
           else jsonb_strip_nulls(jsonb_build_object(
             'country', accepted_checkout_shipping->'country',
             'isCollection', accepted_checkout_shipping->'isCollection')) end,
         buyer_label = 'Deleted member'
   where buyer_id = p_user;
  get diagnostics n = row_count; v_counts := v_counts || jsonb_build_object('orders_bought', n);
  update public.purchase_attempts
     set checkout_context = checkout_context - 'shipping' - 'destinationHash'
   where buyer_id = p_user and checkout_context is not null;

  -- Order party labels on the other side.
  update public.orders set seller_label = 'Deleted member' where seller_id = p_user;
  get diagnostics n = row_count; v_counts := v_counts || jsonb_build_object('orders_sold', n);

  -- What they wrote. Message threads and question threads keep their shape
  -- (the other party's replies still make sense); comments go.
  update public.messages
     set body = removed, attachments = '{}'
   where sender_id = p_user and kind = 'message'
     and (body is distinct from removed or cardinality(attachments) > 0);
  get diagnostics n = row_count; v_counts := v_counts || jsonb_build_object('messages', n);
  update public.conversations c
     set last_message_preview = removed
    from public.messages m
   where m.id = c.last_message_id and m.sender_id = p_user and m.kind = 'message'
     and c.last_message_preview is distinct from removed;
  update public.listing_questions
     set body = removed
   where author_id = p_user and body is distinct from removed;
  get diagnostics n = row_count; v_counts := v_counts || jsonb_build_object('questions', n);

  -- N418 and 20261110220000: what they wrote, as other members'
  -- notifications copied it, found by actor and by the offer or order the
  -- notice is about (private.scrub_member_notices, below).
  v_counts := v_counts || private.scrub_member_notices(p_user, v_username);
  -- Their listing titles in other members' saved-search emails (N1069, work review #153).
  v_counts := v_counts || private.scrub_member_digest_items(p_user);

  -- Their own social record, none of it a transaction key.
  delete from public.notifications where user_id = p_user;
  delete from public.saved_searches where user_id = p_user;
  delete from public.follows where follower_id = p_user or (target_type = 'profile' and target_id = p_user);
  delete from public.listing_imports where user_id = p_user;

  -- The retention clock, fixed on the first scrub.
  select max(greatest(coalesce(o.completed_at, '-infinity'), coalesce(o.refunded_at, '-infinity'),
                      coalesce(o.cancelled_at, '-infinity'), o.updated_at))
    into v_last_activity
    from public.orders o
   where o.buyer_id = p_user or o.seller_id = p_user;

  update public.account_deletion_requests
     set email_digest = coalesce(email_digest, p_email_digest),
         email_digest_key = case when email_digest is null and p_email_digest is not null
                                 then btrim(p_digest_key) else email_digest_key end,
         scrubbed_at = coalesce(scrubbed_at, now()),
         retention_starts_at = coalesce(retention_starts_at, greatest(now(), coalesce(v_last_activity, now()))),
         retain_until = coalesce(retain_until, greatest(now(), coalesce(v_last_activity, now())) + interval '6 years'),
         -- Decided now: the retention period (6 years) and what the
         -- anonymization removes (this scrub).
         policy_decisions_pending = array_remove(array_remove(policy_decisions_pending,
           'financial record retention duration'), 'eventual identity anonymization'),
         updated_at = now()
   where id = v_request.id
  returning retain_until into v_request.retain_until;

  -- The address exception ends with the scrub, not with the transaction.
  perform set_config('drvn.account_scrub', '', true);
  return v_counts || jsonb_build_object('retain_until', v_request.retain_until);
end;
$function$;
revoke all on function public.scrub_deleted_account(p_user uuid, p_email_digest text, p_digest_key text) from public, anon, authenticated;
grant execute on function public.scrub_deleted_account(p_user uuid, p_email_digest text, p_digest_key text) to service_role;

CREATE OR REPLACE FUNCTION public.social_target_must_exist()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if new.target_type = 'listing' then
    perform 1 from public.listings l where l.id = new.target_id for key share;
  elsif new.target_type = 'car' then
    perform 1 from public.cars c where c.id = new.target_id for key share;
  elsif new.target_type = 'profile' then
    perform 1 from public.profiles pr where pr.id = new.target_id for key share;
  else
    -- Each table's own check says which kinds it takes.
    return new;
  end if;
  if not found then
    raise exception 'That is no longer there' using errcode = '23503';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.storage_object_rows(p_bucket text, p_after text DEFAULT NULL::text, p_limit integer DEFAULT 500)
 RETURNS TABLE(path text, created_at timestamp with time zone, expected_reason text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  -- expected_reason: why missing bytes would be on purpose. 'deleted' — the
  -- media cleanup deleted this path for good (a restored row whose bytes it
  -- removed); 'retention' — a chat photo the sweep has deleted by now (the
  -- sweep judges the object's own age). Null: missing bytes are a loss.
  select o.name::text, o.created_at,
         case
           when exists (select 1 from private.media_deletion_claims c
                         where c.bucket = o.bucket_id and c.path = o.name and c.state = 'done') then 'deleted'
           when o.bucket_id = 'agent-chat-photos' and private.agent_chat_photo_swept(o.created_at) then 'retention'
         end
    from storage.objects o
   where o.bucket_id = p_bucket
     and p_bucket in ('avatars', 'car-images', 'listing-images',
                      'dispute-evidence', 'message-photos', 'agent-chat-photos')
     and (p_after is null or o.name > p_after)
   order by o.name
   limit least(greatest(coalesce(p_limit, 500), 1), 1000);
$function$;
revoke all on function public.storage_object_rows(p_bucket text, p_after text, p_limit integer) from public, anon, authenticated;
grant execute on function public.storage_object_rows(p_bucket text, p_after text, p_limit integer) to service_role;

CREATE OR REPLACE FUNCTION public.storage_reference_report(p_sample integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with refs as materialized (
    select * from private.storage_reference_rows()
  ),
  keys as (
    select bucket, path, array_agg(distinct source order by source) as sources,
           bool_and(retention_expired) as retention_expired
      from refs group by bucket, path
  ),
  absent as (
    select k.*,
           -- The media cleanup deleted it (a tombstone) or is deleting it.
           exists (select 1 from private.media_deletion_claims c where c.bucket = k.bucket and c.path = k.path) as deleted
      from keys k
     where not exists (select 1 from storage.objects o where o.bucket_id = k.bucket and o.name = k.path)
  ),
  -- Gone on purpose: retention or a recorded deletion. Not restored.
  expected as (
    select a.*, case when a.deleted then 'deleted' else 'retention' end as reason
      from absent a where a.deleted or a.retention_expired
  ),
  -- Gone and nothing says it should be: what a restore must fix.
  missing as (
    select a.* from absent a where not a.deleted and not a.retention_expired
  ),
  unreferenced as (
    select o.bucket_id as bucket, o.name::text as path
      from storage.objects o
     where o.bucket_id in ('avatars', 'car-images', 'listing-images',
                           'dispute-evidence', 'message-photos', 'agent-chat-photos')
       and not exists (select 1 from refs r where r.bucket = o.bucket_id and r.path = o.name)
       -- An upload not yet attached to anything is expected; the media
       -- cleanup reclaims it after 48 hours.
       and not exists (select 1 from public.staged_uploads s
                        where s.bucket = o.bucket_id and s.path = o.name and s.consumed_at is null)
  )
  select jsonb_build_object(
    'references', (select count(*) from keys),
    'missingObjects', (select count(*) from missing),
    'missingByBucket', coalesce((select jsonb_object_agg(bucket, n) from (select bucket, count(*) n from missing group by bucket) x), '{}'::jsonb),
    'missingSample', coalesce((select jsonb_agg(jsonb_build_object('bucket', bucket, 'path', path, 'sources', sources) order by bucket, path)
                                 from (select * from missing order by bucket, path limit least(greatest(coalesce(p_sample, 20), 0), 500)) s), '[]'::jsonb),
    'expectedMissing', (select count(*) from expected),
    'expectedMissingByReason', coalesce((select jsonb_object_agg(reason, n) from (select reason, count(*) n from expected group by reason) x), '{}'::jsonb),
    'expectedMissingSample', coalesce((select jsonb_agg(jsonb_build_object('bucket', bucket, 'path', path, 'reason', reason) order by bucket, path)
                                         from (select * from expected order by bucket, path limit least(greatest(coalesce(p_sample, 20), 0), 500)) s), '[]'::jsonb),
    'unreferencedObjects', (select count(*) from unreferenced),
    'unreferencedByBucket', coalesce((select jsonb_object_agg(bucket, n) from (select bucket, count(*) n from unreferenced group by bucket) x), '{}'::jsonb),
    'unreferencedSample', coalesce((select jsonb_agg(jsonb_build_object('bucket', bucket, 'path', path) order by bucket, path)
                                      from (select * from unreferenced order by bucket, path limit least(greatest(coalesce(p_sample, 20), 0), 500)) s), '[]'::jsonb)
  );
$function$;
revoke all on function public.storage_reference_report(p_sample integer) from public, anon, authenticated;
grant execute on function public.storage_reference_report(p_sample integer) to service_role;

-- ── 3. Two functions whose columns change ────────────────────────────────
drop function public.garage_car_stats(uuid[]);
CREATE OR REPLACE FUNCTION public.garage_car_stats(p_cars uuid[])
 RETURNS TABLE(car_id uuid, mods integer, parts_live integer, parts_held integer, parts_sold integer, open_offers integer, likes integer, sales_count integer, sales_cents bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with mine as (
    select c.id from public.cars c
    where c.id = any(p_cars) and c.owner_id = auth.uid()
  ),
  mod_counts as (
    select m.car_id, count(*)::integer as n
    from public.mod_items m join mine on mine.id = m.car_id
    where m.status = 'installed'
    group by m.car_id
  ),
  parts as (
    select
      l.source_car_id as car_id,
      count(*) filter (where l.status = 'active')::integer as live,
      count(*) filter (where l.status = 'reserved')::integer as held,
      count(*) filter (where l.status = 'sold')::integer as sold,
      coalesce(sum((
        select count(*) from public.offers o
        where o.listing_id = l.id and o.status = 'open'
      )) filter (where l.status <> 'sold'), 0)::integer as offers
    from public.listings l join mine on mine.id = l.source_car_id
    where l.status in ('active', 'reserved', 'sold')
    group by l.source_car_id
  ),
  like_counts as (
    select k.target_id as car_id, count(*)::integer as n
    from public.likes k join mine on mine.id = k.target_id
    where k.target_type = 'car'
    group by k.target_id
  ),
  -- Every unit the caller sold on DRVN, at the price the buyer paid.
  sold_items as (
    select
      oi.id as item_id,
      oi.order_id,
      coalesce(
        case when (oi.commercial_snapshot -> 'source_car' ->> 'id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
             then (oi.commercial_snapshot -> 'source_car' ->> 'id')::uuid end,
        l.source_car_id
      ) as car_id,
      oi.price_cents::bigint as unit_cents,
      greatest(coalesce(oi.quantity, 1), 1) as quantity,
      oi.price_cents::bigint * greatest(coalesce(oi.quantity, 1), 1) as goods_cents
    from public.orders o
    join public.order_items oi on oi.order_id = o.id
    left join public.listings l on l.id = oi.listing_id
    where o.seller_id = auth.uid()
      and o.status in ('paid', 'shipped', 'delivered', 'completed')
  ),
  -- A completed return's refund belongs to the returned units: up to their
  -- goods value (a return refund also carries a shipping share), split
  -- across the return's lines in whole cents. Read from the return itself —
  -- refund_operations isn't visible to the seller — and step 2 caps it by
  -- what the order actually shows as refunded.
  returned_lines as (
    select r.id as return_id, s.item_id, s.order_id,
           s.unit_cents * least(ri.quantity, s.quantity) as weight,
           greatest(coalesce(r.refund_amount_cents, 0) - coalesce(r.label_deduction_cents, 0), 0)::bigint as refund_cents
    from public.returns r
    join public.return_items ri on ri.return_id = r.id
    join sold_items s on s.item_id = ri.order_item_id
    where r.status = 'completed'
  ),
  return_shares as (
    select q.*, least(q.refund_cents, (sum(q.weight) over (partition by q.return_id))::bigint) as total,
           (sum(q.weight) over (partition by q.return_id))::bigint as weights
    from returned_lines q
  ),
  return_alloc as (
    select a.item_id, a.order_id,
           a.floor_cents + case when row_number() over (
             partition by a.return_id order by a.remainder desc, a.item_id
           ) <= a.total - (sum(a.floor_cents) over (partition by a.return_id))::bigint then 1 else 0 end as cents
    from (
      select x.*, case when x.weights > 0 then (x.total * x.weight) / x.weights else 0 end as floor_cents,
             case when x.weights > 0 then (x.total * x.weight) % x.weights else 0 end as remainder
      from return_shares x
    ) a
  ),
  -- The order's confirmed refunds that can be goods refunds: never more
  -- than the goods themselves, and not the shipping share of a completed
  -- return's refund (the part beyond its returned goods).
  return_shipping as (
    select q.order_id, (sum(q.refund_cents - q.total))::bigint as cents
    from (select distinct on (return_id) order_id, refund_cents, total from return_shares order by return_id) q
    group by q.order_id
  ),
  order_refunds as (
    select s.order_id,
           least(greatest(coalesce(o.refunded_cents, 0)::bigint - coalesce(rs.cents, 0), 0),
                 (sum(s.goods_cents))::bigint) as goods_refund
    from sold_items s
    join public.orders o on o.id = s.order_id
    left join return_shipping rs on rs.order_id = s.order_id
    group by s.order_id, o.refunded_cents, rs.cents
  ),
  item_returns as (
    select s.item_id, s.order_id,
           least(coalesce((sum(ra.cents))::bigint, 0), s.goods_cents) as cents
    from sold_items s left join return_alloc ra on ra.item_id = s.item_id
    group by s.item_id, s.order_id, s.goods_cents
  ),
  -- Item-attributed refunds can't exceed what the order still shows as
  -- refunded (a late refund failure gives money back): cap them per order,
  -- again in whole cents.
  specific as (
    select a.item_id, a.order_id,
           a.floor_cents + case when row_number() over (
             partition by a.order_id order by a.remainder desc, a.item_id
           ) <= a.total - (sum(a.floor_cents) over (partition by a.order_id))::bigint then 1 else 0 end as cents
    from (
      select x.*, case when x.weights > 0 then (x.total * x.cents) / x.weights else 0 end as floor_cents,
             case when x.weights > 0 then (x.total * x.cents) % x.weights else 0 end as remainder
      from (
        select ir.item_id, ir.order_id, ir.cents,
               (sum(ir.cents) over (partition by ir.order_id))::bigint as weights,
               least((sum(ir.cents) over (partition by ir.order_id))::bigint, r.goods_refund) as total
        from item_returns ir join order_refunds r on r.order_id = ir.order_id
      ) x
    ) a
  ),
  -- Whatever refund no return explains is shared across what's left of the
  -- order's goods by value — floor each share, then hand out the leftover
  -- cents by largest remainder (ties by item id). The shares add up to the
  -- refund exactly, to the cent.
  general as (
    select a.item_id,
           a.floor_cents + case when row_number() over (
             partition by a.order_id order by a.remainder desc, a.item_id
           ) <= a.total - (sum(a.floor_cents) over (partition by a.order_id))::bigint then 1 else 0 end as cents
    from (
      select x.*, case when x.weights > 0 then (x.total * x.weight) / x.weights else 0 end as floor_cents,
             case when x.weights > 0 then (x.total * x.weight) % x.weights else 0 end as remainder
      from (
        select s.item_id, s.order_id,
               s.goods_cents - sp.cents as weight,
               (sum(s.goods_cents - sp.cents) over (partition by s.order_id))::bigint as weights,
               r.goods_refund - (sum(sp.cents) over (partition by s.order_id))::bigint as total
        from sold_items s
        join specific sp on sp.item_id = s.item_id
        join order_refunds r on r.order_id = s.order_id
      ) x
    ) a
  ),
  sales as (
    select s.car_id,
           count(*) filter (where s.goods_cents - sp.cents - g.cents > 0)::integer as n,
           sum(s.goods_cents - sp.cents - g.cents)::bigint as cents
    from sold_items s
    join specific sp on sp.item_id = s.item_id
    join general g on g.item_id = s.item_id
    join mine on mine.id = s.car_id
    group by s.car_id
  )
  select
    mine.id,
    coalesce(mod_counts.n, 0),
    coalesce(parts.live, 0),
    coalesce(parts.held, 0),
    coalesce(parts.sold, 0),
    coalesce(parts.offers, 0),
    coalesce(like_counts.n, 0),
    coalesce(sales.n, 0),
    coalesce(sales.cents, 0)
  from mine
  left join mod_counts on mod_counts.car_id = mine.id
  left join parts on parts.car_id = mine.id
  left join like_counts on like_counts.car_id = mine.id
  left join sales on sales.car_id = mine.id;
$function$;
revoke all on function public.garage_car_stats(p_cars uuid[]) from public, anon, authenticated;
grant execute on function public.garage_car_stats(p_cars uuid[]) to authenticated, service_role;

drop function public.saved_counts();
CREATE OR REPLACE FUNCTION public.saved_counts()
 RETURNS TABLE(parts integer, unavailable_parts integer, builds integer, followed_sellers integer)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select
    (select count(*)::integer from public.saves s
      where s.user_id = auth.uid() and s.target_type = 'listing'
        and exists (select 1 from public.listings l where l.id = s.target_id)),
    (select count(*)::integer from public.saves s
      where s.user_id = auth.uid() and s.target_type = 'listing'
        and not exists (select 1 from public.listings l where l.id = s.target_id)),
    (select count(*)::integer from public.saves s
      where s.user_id = auth.uid() and s.target_type = 'car'
        and exists (select 1 from public.cars c where c.id = s.target_id)),
    (select count(*)::integer from public.follows f
      where f.follower_id = auth.uid() and f.target_type = 'profile'
        and exists (select 1 from public.profiles pr where pr.id = f.target_id));
$function$;
revoke all on function public.saved_counts() from public, anon, authenticated;
grant execute on function public.saved_counts() to authenticated, service_role;
comment on function public.saved_counts() is 'The caller''s Saved totals, of targets that exist and they can see; unavailable_parts are saves of parts they no longer can (N31, N61).';

-- ── 4. Checks that listed a post value ───────────────────────────────────
alter table public.saves drop constraint saves_target_type_check;
alter table public.saves add constraint saves_target_type_check
  check (target_type = any (array['listing', 'car', 'profile']));

alter table public.reports drop constraint reports_subject_type_check;
alter table public.reports add constraint reports_subject_type_check
  check (subject_type = any (array['listing', 'user', 'car']));

alter table public.search_rebuilds drop constraint search_rebuilds_entity_check;
alter table public.search_rebuilds add constraint search_rebuilds_entity_check
  check (entity = any (array['listing', 'car', 'profile']));

alter table private.photo_signatures drop constraint photo_signatures_bucket_check;
alter table private.photo_signatures add constraint photo_signatures_bucket_check
  check (bucket = any (array['car-images', 'listing-images']));

alter table public.public_photo_copies drop constraint public_photo_copies_bucket_check;
alter table public.public_photo_copies add constraint public_photo_copies_bucket_check
  check (bucket = any (array['car-images', 'listing-images']));

alter table public.deletion_storage_tasks drop constraint deletion_storage_tasks_bucket_check;
alter table public.deletion_storage_tasks add constraint deletion_storage_tasks_bucket_check
  check (bucket = any (array['avatars', 'car-images', 'listing-images', 'message-photos']));

-- 'stripped' was how a photo was taken out of a post's text; a column is
-- cleared and a row deleted.
alter table private.photo_refs_quarantined drop constraint photo_refs_quarantined_action_check;
alter table private.photo_refs_quarantined add constraint photo_refs_quarantined_action_check
  check (action = any (array['deleted', 'cleared']));

alter table public.media_cleanup_queue drop constraint media_cleanup_queue_reason_check;
alter table public.media_cleanup_queue add constraint media_cleanup_queue_reason_check
  check (reason = any (array['car_deleted', 'listing_deleted', 'copyright_takedown']));
comment on table public.media_cleanup_queue is
  'Photos of deleted cars and listings, removed by the media worker only once nothing references them. Service role only.';

-- ── 5. Storage rules, without the post-photo folder ──────────────────────
drop policy "users upload to own folder" on storage.objects;
create policy "users upload to own folder" on storage.objects
  as permissive for insert to public
  with check (bucket_id = any (array['avatars', 'car-images', 'listing-images'])
              and (select auth.role()) = 'authenticated'
              and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy "users update own media" on storage.objects;
create policy "users update own media" on storage.objects
  as permissive for update to public
  using (bucket_id = any (array['avatars', 'car-images', 'listing-images'])
         and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy "members never delete media or evidence" on storage.objects;
create policy "members never delete media or evidence" on storage.objects
  as restrictive for delete to anon, authenticated
  using (bucket_id <> all (array['avatars', 'car-images', 'listing-images', 'dispute-evidence', 'message-photos']));

drop policy "public photos require server normalization insert" on storage.objects;
create policy "public photos require server normalization insert" on storage.objects
  as restrictive for insert to authenticated
  with check (bucket_id <> all (array['avatars', 'car-images', 'listing-images']));

drop policy "public photos require server normalization update" on storage.objects;
create policy "public photos require server normalization update" on storage.objects
  as restrictive for update to authenticated
  using (bucket_id <> all (array['avatars', 'car-images', 'listing-images']));

-- ── 6. The tables ────────────────────────────────────────────────────────
-- Children first. Each table's rules, triggers, indexes and its generated
-- search column go with it.
drop table public.activity_reactions;
drop table public.activity_comments;
drop table public.activity_post_listings;
drop table public.activity_images;
drop table public.activity_posts;

-- ── 7. Functions only the post tables used ───────────────────────────────
drop function public.activity_post_visible(uuid);
drop function public.guard_activity_comment_columns();
drop function public.guard_activity_post_columns();
drop function public.guard_activity_durable_write();
drop function public.guard_post_has_subject();
drop function public.post_search_doc(text, text, text);
drop function public.activity_post_search_text(jsonb);
drop function private.guard_member_post_body_media();
drop function private.guard_photo_owner_folder_body();
drop function private.activity_body_media_keys(jsonb);
drop function private.activity_body_media(jsonb);
drop function private.body_without_urls(jsonb, text[]);
drop function private.strip_media_from_body(jsonb, text[]);
drop function private.json_media_urls(jsonb);

-- ── 8. The two buckets ───────────────────────────────────────────────────
-- One statement, so the setting that lets a row leave a storage table lasts
-- for this delete and no longer. Both buckets hold nothing (checked in 0).
--
-- The checks in (0) ran before the write guards were replaced in (2), and
-- until this file commits other sessions still run the guards that accepted
-- the folder (Codex's review, 8 December 2026). Applied in one transaction,
-- as the runner does, the hold taken in (0) is still held here and nothing
-- can have changed. Where each statement is its own transaction (a database
-- being built from the migrations) that hold is gone, so it is taken again
-- here, inside the block, and the checks are made again under it. After the
-- commit the new guards refuse the folder.
do $$
begin
  lock table public.profiles, public.cars, public.car_images, public.car_hotspots, public.mod_items,
             public.listing_images, public.order_items, public.order_item_snapshot_images,
             public.messages, public.agent_messages, public.dispute_evidence, private.photo_refs_quarantined
    in share row exclusive mode;
  if exists (select 1 from storage.objects where bucket_id in ('activity-images', 'public-activity-images')) then
    raise exception 'The post-photo buckets are not empty';
  end if;
  if exists (select 1 from private.storage_reference_rows() where bucket in ('activity-images', 'public-activity-images'))
     or exists (select 1 from private.photo_refs_quarantined
                 where value like '%activity-images%' or row_data::text like '%activity-images%')
     or exists (select 1 from public.order_items where commercial_snapshot::text like '%activity-images%') then
    raise exception 'A kept row was pointed into the post-photo folder while this file ran: move its file, then apply again';
  end if;
  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.buckets where id in ('activity-images', 'public-activity-images');
end $$;
