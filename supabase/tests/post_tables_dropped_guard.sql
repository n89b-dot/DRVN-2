-- The post tables are dropped (PRD 2026-12 W-8; build plan step 6, second
-- pull request; migration 20261208180000). This proves what that migration
-- leaves: the five tables, the two post-photo buckets and the post-only
-- functions are gone; nothing kept names them; the checks that listed a
-- post, a reply, the post index or the post-photo bucket refuse them; the
-- garage and Saved figures have their new shape; and a member has nowhere
-- left to write a post, save one, report one or upload a post photo.
--
-- Checks 8 to 10 were proved by posting_off_guard.sql (20261208140000) while
-- the tables were still there; what can still be asked is asked here.
begin;

-- Hosted Supabase grants client roles the storage tables and lets row
-- security decide; the test image doesn't, so grant them here (rolled back).
grant usage on schema storage to anon, authenticated;
grant select, insert, update, delete on storage.objects to anon, authenticated;

do $$
declare
  author uuid := gen_random_uuid();
  member uuid := gen_random_uuid();
  car uuid := gen_random_uuid();
  part uuid := gen_random_uuid();
  r record;
  name text; found text; cname text; msg text; n int; refused boolean;
begin
  insert into auth.users(id, email, raw_user_meta_data) values
    (author, 'post-tables-dropped-author@drvn.test', '{}'), (member, 'post-tables-dropped-member@drvn.test', '{}');
  update public.profiles set username = 'post_tables_dropped_author' where id = author;
  update public.profiles set username = 'post_tables_dropped_member' where id = member;
  insert into public.cars(id, owner_id, slug, make, is_public) values (car, author, 'post-tables-dropped-car', 'Post tables dropped build', true);
  insert into public.listings(id, seller_id, title, category, price_cents, status)
    values (part, author, 'Post tables dropped part', 'performance', 5000, 'active');

  -- 1. The five tables and the two buckets.
  foreach name in array array['activity_posts', 'activity_images', 'activity_comments', 'activity_reactions', 'activity_post_listings'] loop
    if to_regclass('public.' || name) is not null then
      raise exception 'FAIL 1: the table % still exists', name;
    end if;
  end loop;
  if exists (select 1 from storage.buckets where id in ('activity-images', 'public-activity-images')) then
    raise exception 'FAIL 1b: a post-photo bucket still exists';
  end if;
  if exists (select 1 from storage.objects where bucket_id in ('activity-images', 'public-activity-images')) then
    raise exception 'FAIL 1c: a file is still recorded in a post-photo bucket';
  end if;

  -- 2. The fourteen post-only functions, and the four that wrote a post or
  --    notified about a reply or a reaction (dropped by 20261208140000).
  foreach name in array array[
    'activity_post_visible', 'guard_activity_comment_columns', 'guard_activity_post_columns', 'guard_activity_durable_write',
    'guard_post_has_subject', 'post_search_doc', 'activity_post_search_text',
    'guard_member_post_body_media', 'guard_photo_owner_folder_body', 'activity_body_media_keys', 'activity_body_media',
    'body_without_urls', 'strip_media_from_body', 'json_media_urls',
    'write_activity_post', 'sync_activity_post_listings', 'notify_on_activity_comment', 'notify_on_activity_reaction']
  loop
    if exists (select 1 from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
                where ns.nspname in ('public', 'private') and p.proname = name) then
      raise exception 'FAIL 2: the function % still exists', name;
    end if;
  end loop;

  -- 3. Nothing kept names a post table, a post-photo bucket or a dropped
  --    function: no function body, view, row rule or check.
  select string_agg(ns.nspname || '.' || p.proname, ', ' order by ns.nspname, p.proname) into found
    from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
   where ns.nspname in ('public', 'private')
     and (p.prosrc || ' ' || coalesce(pg_get_function_sqlbody(p.oid), ''))
         ~* 'activity_(posts|images|comments|reactions|post_listings|post_visible|body_media|post_search_text)|activity-images|guard_activity_|guard_post_has_subject|post_search_doc|guard_member_post_body_media|guard_photo_owner_folder_body|body_without_urls|strip_media_from_body|json_media_urls';
  if found is not null then
    raise exception 'FAIL 3: a function still names a post table, bucket or dropped function: %', found;
  end if;
  select string_agg(v.schemaname || '.' || v.viewname, ', ') into found
    from pg_views v
   where v.schemaname in ('public', 'private') and v.definition ~* 'activity_(posts|images|comments|reactions|post_listings)|activity-images';
  if found is not null then raise exception 'FAIL 3b: a view still names a post table or bucket: %', found; end if;
  select string_agg(pol.schemaname || '.' || pol.tablename || ' "' || pol.policyname || '"', ', ') into found
    from pg_policies pol
   where pol.schemaname in ('public', 'private', 'storage')
     and (coalesce(pol.qual, '') || ' ' || coalesce(pol.with_check, ''))
         ~* 'activity_(posts|images|comments|reactions|post_listings|post_visible)|activity-images';
  if found is not null then raise exception 'FAIL 3c: a row rule still names a post table or bucket: %', found; end if;
  select string_agg(c.conrelid::regclass || ' ' || c.conname, ', ') into found
    from pg_constraint c join pg_class t on t.oid = c.conrelid join pg_namespace ns on ns.oid = t.relnamespace
   where c.contype = 'c' and ns.nspname in ('public', 'private')
     and pg_get_constraintdef(c.oid) ~* 'activity_(posts|images)|activity-images|post_deleted|''stripped''';
  if found is not null then raise exception 'FAIL 3d: a check still names a post table, bucket or post reason: %', found; end if;
  if exists (select 1 from pg_trigger tg join pg_proc p on p.oid = tg.tgfoid
              where not tg.tgisinternal and (tg.tgname ~* 'activity|post_' or p.proname ~* 'activity|post_')) then
    raise exception 'FAIL 3e: a trigger is still named for a post';
  end if;

  -- 4. Photo signing: the guards are in place and no listed place is a post's.
  if not public.photo_signing_ready() then
    raise exception 'FAIL 4: photo_signing_ready says the guards are missing';
  end if;
  select string_agg(p.kind || ' ' || p.relation || '.' || p.field, ', ') into found
    from private.photo_signable_positions() p
   where p.kind not in ('column', 'rpc')
      or p.relation ~* 'activity|post|garage_car_stats|feed_hydration|car_update_page'
      or p.field ~* 'body|latest_update'
      or coalesce(p.source, '') ~* 'activity|body';
  if found is not null then raise exception 'FAIL 4b: the photo signing list still has a post''s place: %', found; end if;
  if (select count(*) from private.photo_signable_positions()) <> 7 then
    raise exception 'FAIL 4c: the photo signing list is not its seven places: %',
      (select string_agg(p.kind || ' ' || p.relation || '.' || p.field, ', ') from private.photo_signable_positions() p);
  end if;

  -- 5. Each check refuses what it used to list for posts. The statement is
  --    run as the database owner, so nothing but the check is in the way,
  --    and the check is named.
  for r in select * from (values
    ('a saved post', 'saves_target_type_check',
     $q$insert into public.saves(user_id, target_type, target_id) values ($1, 'post', gen_random_uuid())$q$),
    ('a report on a post', 'reports_subject_type_check',
     $q$insert into public.reports(reporter_id, subject_type, subject_id, reason) values ($1, 'post', gen_random_uuid(), 'other')$q$),
    ('a report on a reply', 'reports_subject_type_check',
     $q$insert into public.reports(reporter_id, subject_type, subject_id, reason) values ($1, 'comment', gen_random_uuid(), 'other')$q$),
    ('a rebuild of the post index', 'search_rebuilds_entity_check',
     $q$insert into public.search_rebuilds(entity) values ('update')$q$),
    ('a public copy of a post photo', 'public_photo_copies_bucket_check',
     $q$insert into public.public_photo_copies(bucket, path, owner_id) values ('activity-images', $1 || '/post.webp', $1)$q$),
    ('a deletion task in the post-photo bucket', 'deletion_storage_tasks_bucket_check',
     $q$insert into public.deletion_storage_tasks(job_id, bucket, path, folder) values (gen_random_uuid(), 'activity-images', $1::text, true)$q$),
    ('a signed address for a post photo', 'photo_signatures_bucket_check',
     $q$insert into private.photo_signatures(bucket, path, signing_window, signed_url) values ('activity-images', $1 || '/post.webp', 1, 'https://example.test/x')$q$),
    ('a cleanup queued for a deleted post', 'media_cleanup_queue_reason_check',
     $q$insert into public.media_cleanup_queue(bucket, path, owner_id, reason) values ('car-images', $1 || '/post.webp', $1, 'post_deleted')$q$),
    ('a photo moved aside by stripping a post body', 'photo_refs_quarantined_action_check',
     $q$insert into private.photo_refs_quarantined(relation, field, value, row_data, action, owner_id) values ('cars', 'cover_image_url', 'x', '{}'::jsonb, 'stripped', $1)$q$)
  ) v(what, check_name, statement)
  loop
    refused := false; cname := null;
    begin
      execute r.statement using member;
    exception when check_violation then
      get stacked diagnostics cname = constraint_name;
      refused := true;
    end;
    if not refused then raise exception 'FAIL 5: % was accepted', r.what; end if;
    if cname is distinct from r.check_name then
      raise exception 'FAIL 5b: % was refused by %, not by %', r.what, cname, r.check_name;
    end if;
  end loop;
  -- What each check still lists goes in.
  insert into public.search_rebuilds(entity) values ('listing'), ('car'), ('profile');
  insert into public.public_photo_copies(bucket, path, owner_id) values
    ('car-images', member || '/kept.webp', member), ('listing-images', member || '/kept.webp', member);
  insert into private.photo_signatures(bucket, path, signing_window, signed_url) values
    ('car-images', member || '/kept.webp', 1, 'https://example.test/x'), ('listing-images', member || '/kept.webp', 1, 'https://example.test/x');
  insert into public.media_cleanup_queue(bucket, path, owner_id, reason) values
    ('car-images', member || '/a.webp', member, 'car_deleted'), ('listing-images', member || '/b.webp', member, 'listing_deleted'),
    ('car-images', member || '/c.webp', member, 'copyright_takedown');

  -- 6. The garage figures and the Saved totals have their new columns, and
  --    no others.
  select pg_get_function_result('public.garage_car_stats(uuid[])'::regprocedure) into found;
  if found is distinct from 'TABLE(car_id uuid, mods integer, parts_live integer, parts_held integer, parts_sold integer, open_offers integer, likes integer, sales_count integer, sales_cents bigint)' then
    raise exception 'FAIL 6: garage_car_stats returns %', found;
  end if;
  select pg_get_function_result('public.saved_counts()'::regprocedure) into found;
  if found is distinct from 'TABLE(parts integer, unavailable_parts integer, builds integer, followed_sellers integer)' then
    raise exception 'FAIL 6b: saved_counts returns %', found;
  end if;
  -- And they still answer, for a member with a car, a saved part and a
  -- saved build.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', author, 'role', 'authenticated')::text, true);
  select count(*) into n from public.garage_car_stats(array[car]) g where g.car_id = car and g.parts_live = 0 and g.likes = 0;
  if n <> 1 then raise exception 'FAIL 6c: garage_car_stats did not answer for the owner''s car'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', member, 'role', 'authenticated')::text, true);
  perform public.set_social_relationship('save', 'listing', part, true);
  perform public.set_social_relationship('save', 'car', car, true);
  select * into r from public.saved_counts();
  if r.parts <> 1 or r.unavailable_parts <> 0 or r.builds <> 1 or r.followed_sellers <> 0 then
    raise exception 'FAIL 6d: saved_counts answered %', row_to_json(r);
  end if;

  -- 7. Saved has no section for posts or followed builds; the ones it has
  --    still page.
  foreach name in array array['post', 'followed_build'] loop
    refused := false; msg := null;
    begin perform public.saved_page(name, 24);
    exception when invalid_parameter_value then
      get stacked diagnostics msg = message_text;
      refused := true;
    end;
    if not refused or msg not like 'Unknown saved collection%' then
      raise exception 'FAIL 7: saved_page(%) was not refused as an unknown collection (%)', name, msg;
    end if;
  end loop;
  if (select array_agg(s.target_id) from public.saved_page('build', 24) s) is distinct from array[car] then
    raise exception 'FAIL 7b: saved_page no longer pages saved builds';
  end if;
  perform public.saved_page('unavailable_part', 24);
  perform public.saved_page('followed_seller', 24);

  -- 8. Saving a post: refused through the action and straight into the
  --    table, for a new save and for a save changed to point at a post. A
  --    part is still saved.
  refused := false;
  begin perform public.set_social_relationship('save', 'post', gen_random_uuid(), true);
  exception when invalid_parameter_value then refused := true; end;
  if not refused then raise exception 'FAIL 8: a post was saved through set_social_relationship'; end if;
  refused := false;
  begin insert into public.saves(user_id, target_type, target_id) values (member, 'post', gen_random_uuid());
  exception when check_violation or insufficient_privilege then refused := true; end;
  if not refused then raise exception 'FAIL 8b: a member saved a post straight into the table'; end if;
  refused := false;
  begin update public.saves set target_type = 'post' where user_id = member and target_type = 'listing' and target_id = part;
  exception when check_violation or insufficient_privilege then refused := true; end;
  if not refused then raise exception 'FAIL 8c: a saved part was changed into a saved post'; end if;
  if not exists (select 1 from public.saves where user_id = member and target_type = 'listing' and target_id = part) then
    raise exception 'FAIL 8d: a part can no longer be saved';
  end if;

  -- 9. Reporting a post or a reply: refused for a member. A listing, a
  --    member and a build can still be reported.
  foreach name in array array['post', 'comment'] loop
    refused := false;
    begin insert into public.reports(reporter_id, subject_type, subject_id, reason) values (member, name, gen_random_uuid(), 'offensive_content');
    exception when check_violation or insufficient_privilege then refused := true; end;
    if not refused then raise exception 'FAIL 9: a member reported a %', name; end if;
  end loop;
  insert into public.reports(reporter_id, subject_type, subject_id, reason) values
    (member, 'listing', part, 'other'), (member, 'user', author, 'other'), (member, 'car', car, 'other');

  -- 10. A member cannot upload a post photo: there is no bucket to take it,
  --     and no storage rule that would let it in. Their own car photo
  --     folder is still theirs to write to under the same rules as before.
  refused := false;
  begin insert into storage.objects(bucket_id, name, owner) values ('activity-images', member || '/post.webp', member);
  exception when insufficient_privilege or foreign_key_violation then refused := true; end;
  if not refused then raise exception 'FAIL 10: a member uploaded into the post-photo bucket'; end if;
  refused := false;
  begin insert into storage.objects(bucket_id, name, owner) values ('public-activity-images', member || '/post.webp', member);
  exception when insufficient_privilege or foreign_key_violation then refused := true; end;
  if not refused then raise exception 'FAIL 10b: a member uploaded into the public post-photo bucket'; end if;

  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  select count(*) into n from public.reports where reporter_id = member;
  if n <> 3 then raise exception 'FAIL 9b: % of the three reports a member may still file were kept', n; end if;
  if exists (select 1 from public.saves where target_type not in ('listing', 'car', 'profile')) then
    raise exception 'FAIL 8e: a save of something other than a part, a build or a member exists';
  end if;
  -- The notice for a save has no words for a post.
  if position('post' in lower(pg_get_functiondef('public.notify_on_save()'::regprocedure))) > 0 then
    raise exception 'FAIL 8f: notify_on_save still words a saved post';
  end if;
  -- The server has no bucket to put one in either.
  refused := false;
  begin insert into storage.objects(bucket_id, name) values ('activity-images', member || '/server.webp');
  exception when foreign_key_violation then refused := true; end;
  if not refused then raise exception 'FAIL 10c: the server stored a file in the post-photo bucket'; end if;

  -- 11. The agent's job names do not hold the post job.
  if 'draft_car_update' = any (public.agent_audit_vocabulary('tool')) then
    raise exception 'FAIL 11: the agent''s tool list still names draft_car_update';
  end if;

  raise notice 'all post-tables-dropped checks passed';
end $$;
rollback;
