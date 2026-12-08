-- Posting is off (PRD 2026-12 N-3, W-6, W-7; build plan step 2; migration
-- 20261208140000). A signed-in member or a visitor writing straight to the
-- data API is refused for posts, replies, reactions, post photos and tagged
-- parts, for saving a post and for reporting a post or a reply. What was
-- already written can still be read until it is deleted.
begin;
do $$
declare
  author uuid := gen_random_uuid();
  member uuid := gen_random_uuid();
  car uuid := gen_random_uuid();
  part uuid := gen_random_uuid();
  post uuid := gen_random_uuid();
  reply uuid;
  old_save_count int;
  t text; verb text; role_name text; n int; refused boolean;
begin
  insert into auth.users(id, email, raw_user_meta_data) values
    (author, 'posting-off-author@drvn.test', '{}'), (member, 'posting-off-member@drvn.test', '{}');
  update public.profiles set username = 'posting_off_author' where id = author;
  update public.profiles set username = 'posting_off_member' where id = member;
  insert into public.cars(id, owner_id, slug, make, is_public) values (car, author, 'posting-off-car', 'Posting off build', true);
  insert into public.listings(id, seller_id, title, category, price_cents, status)
    values (part, author, 'Posting off part', 'performance', 5000, 'active');
  -- A post, a reply, a reaction, a photo and a tagged part from before the
  -- change, filed by the server as the old writer left them.
  insert into public.activity_posts(id, car_id, author_id, title, body, published_at)
    values (post, car, author, 'Posting off update', '[]'::jsonb, now());
  insert into public.activity_comments(post_id, author_id, body) values (post, member, 'An old reply') returning id into reply;
  insert into public.activity_reactions(post_id, user_id, emoji) values (post, member, '🔥');
  insert into public.activity_images(post_id, url, position)
    values (post, 'https://example.supabase.co/storage/v1/object/public/activity-images/' || author || '/old.webp', 0);
  insert into public.activity_post_listings(post_id, listing_id, position) values (post, part, 0);

  -- 1. No write grant on the five post tables for a member or a visitor;
  --    select stays (the feed view runs with the caller's rights), and the
  --    server keeps its own.
  foreach t in array array['activity_posts', 'activity_comments', 'activity_reactions', 'activity_images', 'activity_post_listings'] loop
    foreach role_name in array array['anon', 'authenticated'] loop
      foreach verb in array array['insert', 'update', 'delete'] loop
        if has_table_privilege(role_name, 'public.' || t, verb) then
          raise exception 'FAIL 1: % can % on %', role_name, verb, t;
        end if;
      end loop;
      if not has_table_privilege(role_name, 'public.' || t, 'select') then
        raise exception 'FAIL 1b: % can no longer read %, which the post pages still do', role_name, t;
      end if;
    end loop;
    if not has_table_privilege('service_role', 'public.' || t, 'delete') then
      raise exception 'FAIL 1c: the server can no longer delete from %', t;
    end if;
    -- No row policy allows a write either, so a grant restored by mistake
    -- would still find no rule that lets a member through.
    select count(*) into n from pg_policies
     where schemaname = 'public' and tablename = t and cmd <> 'SELECT';
    if n <> 0 then raise exception 'FAIL 1d: % still has % write policies', t, n; end if;
  end loop;

  -- 2. The functions that wrote a post, and the reply and reaction triggers.
  if exists (select 1 from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
              where ns.nspname = 'public'
                and p.proname in ('write_activity_post', 'sync_activity_post_listings',
                                  'notify_on_activity_comment', 'notify_on_activity_reaction')) then
    raise exception 'FAIL 2: a function that writes a post, or notifies about a reply or reaction, still exists';
  end if;
  if exists (select 1 from pg_trigger tg join pg_class c on c.oid = tg.tgrelid
              where not tg.tgisinternal and c.relname in ('activity_comments', 'activity_reactions')
                and tg.tgname in ('activity_comments_notify', 'activity_reactions_notify',
                                  'activity_comments_write_quota', 'activity_reactions_write_quota')) then
    raise exception 'FAIL 2b: a reply or reaction trigger is still attached';
  end if;

  -- 3. As a signed-in member, straight at the tables: every write refused.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', member, 'role', 'authenticated')::text, true);

  refused := false;
  begin insert into public.activity_posts(car_id, author_id, title, body, published_at) values (null, member, 'Direct', '[]'::jsonb, null);
  exception when insufficient_privilege then refused := true; end;
  if not refused then raise exception 'FAIL 3: a member wrote a post straight into the table'; end if;

  refused := false;
  begin insert into public.activity_comments(post_id, author_id, body) values (post, member, 'Direct reply');
  exception when insufficient_privilege then refused := true; end;
  if not refused then raise exception 'FAIL 3b: a member replied to a post straight into the table'; end if;

  refused := false;
  begin insert into public.activity_reactions(post_id, user_id, emoji) values (post, member, '👏');
  exception when insufficient_privilege then refused := true; end;
  if not refused then raise exception 'FAIL 3c: a member reacted to a post straight into the table'; end if;

  refused := false;
  begin update public.activity_comments set body = 'Edited' where id = reply;
  exception when insufficient_privilege then refused := true; end;
  if not refused then raise exception 'FAIL 3d: a member edited their reply'; end if;

  refused := false;
  begin delete from public.activity_reactions where post_id = post and user_id = member;
  exception when insufficient_privilege then refused := true; end;
  if not refused then raise exception 'FAIL 3e: a member removed their reaction'; end if;

  -- The author, on their own post.
  perform set_config('request.jwt.claims', json_build_object('sub', author, 'role', 'authenticated')::text, true);
  refused := false;
  begin update public.activity_posts set title = 'Edited' where id = post;
  exception when insufficient_privilege then refused := true; end;
  if not refused then raise exception 'FAIL 3f: an author edited their post'; end if;

  refused := false;
  begin delete from public.activity_posts where id = post;
  exception when insufficient_privilege then refused := true; end;
  if not refused then raise exception 'FAIL 3g: an author deleted their post through the data API'; end if;

  refused := false;
  begin insert into public.activity_images(post_id, url, position)
    values (post, 'https://example.supabase.co/storage/v1/object/public/activity-images/' || author || '/new.webp', 1);
  exception when insufficient_privilege then refused := true; end;
  if not refused then raise exception 'FAIL 3h: an author added a photo to their post'; end if;

  refused := false;
  begin delete from public.activity_post_listings where post_id = post;
  exception when insufficient_privilege then refused := true; end;
  if not refused then raise exception 'FAIL 3i: an author changed the parts tagged on their post'; end if;

  -- What was written before can still be read.
  if not exists (select 1 from public.activity_posts where id = post)
     or not exists (select 1 from public.activity_comments where id = reply) then
    raise exception 'FAIL 3j: a member can no longer read a published post or its replies';
  end if;

  -- 4. Saving a post: refused through the action and straight into the
  --    table, for a new save and for a save changed to point at a post.
  perform set_config('request.jwt.claims', json_build_object('sub', member, 'role', 'authenticated')::text, true);
  refused := false;
  begin perform public.set_social_relationship('save', 'post', post, true);
  exception when invalid_parameter_value then refused := true; end;
  if not refused then raise exception 'FAIL 4: a post was saved through set_social_relationship'; end if;

  refused := false;
  begin insert into public.saves(user_id, target_type, target_id) values (member, 'post', post);
  exception when invalid_parameter_value then refused := true; end;
  if not refused then raise exception 'FAIL 4b: a post was saved straight into the table'; end if;

  perform public.set_social_relationship('save', 'listing', part, true);
  refused := false;
  begin update public.saves set target_type = 'post', target_id = post where user_id = member and target_type = 'listing' and target_id = part;
  exception when invalid_parameter_value then refused := true; end;
  if not refused then raise exception 'FAIL 4c: a saved part was changed into a saved post'; end if;
  if not exists (select 1 from public.saves where user_id = member and target_type = 'listing' and target_id = part) then
    raise exception 'FAIL 4d: a part can no longer be saved';
  end if;

  perform set_config('role', 'none', true);
  if exists (select 1 from public.saves where target_type = 'post') then
    raise exception 'FAIL 4e: a saved post was written';
  end if;
  if exists (select 1 from public.notifications where user_id = author and href like '%' || post::text || '%') then
    raise exception 'FAIL 4f: the author was notified about their post';
  end if;
  -- The notice for a save no longer has words for a post.
  if position('post' in lower(pg_get_functiondef('public.notify_on_save()'::regprocedure))) > 0 then
    raise exception 'FAIL 4g: notify_on_save still words a saved post';
  end if;

  -- 5. Reporting a post or a reply: refused. A listing, a member and a
  --    build can still be reported.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', member, 'role', 'authenticated')::text, true);
  refused := false;
  begin insert into public.reports(reporter_id, subject_type, subject_id, reason) values (member, 'post', post, 'offensive_content');
  exception when insufficient_privilege then refused := true; end;
  if not refused then raise exception 'FAIL 5: a member reported a post'; end if;

  refused := false;
  begin insert into public.reports(reporter_id, subject_type, subject_id, reason) values (member, 'comment', reply, 'offensive_content');
  exception when insufficient_privilege then refused := true; end;
  if not refused then raise exception 'FAIL 5b: a member reported a reply'; end if;

  insert into public.reports(reporter_id, subject_type, subject_id, reason) values
    (member, 'listing', part, 'other'), (member, 'user', author, 'other'), (member, 'car', car, 'other');
  perform set_config('role', 'none', true);
  select count(*) into n from public.reports where reporter_id = member;
  if n <> 3 then raise exception 'FAIL 5c: % of the three reports a member may still file were kept', n; end if;

  -- 6. A visitor is refused the same writes.
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  refused := false;
  begin insert into public.activity_comments(post_id, author_id, body) values (post, member, 'Visitor reply');
  exception when insufficient_privilege then refused := true; end;
  if not refused then raise exception 'FAIL 6: a visitor replied to a post'; end if;
  refused := false;
  begin insert into public.activity_reactions(post_id, user_id, emoji) values (post, member, '👏');
  exception when insufficient_privilege then refused := true; end;
  if not refused then raise exception 'FAIL 6b: a visitor reacted to a post'; end if;
  perform set_config('role', 'none', true);

  -- 7. The agent's job names no longer hold the post job.
  if 'draft_car_update' = any (public.agent_audit_vocabulary('tool')) then
    raise exception 'FAIL 7: the agent''s tool list still names draft_car_update';
  end if;

  -- 8. Nothing changed for what was already there: one post, one reply, one
  --    reaction, one photo, one tagged part.
  if (select count(*) from public.activity_posts where id = post) <> 1
     or (select count(*) from public.activity_comments where post_id = post) <> 1
     or (select count(*) from public.activity_reactions where post_id = post) <> 1
     or (select count(*) from public.activity_images where post_id = post) <> 1
     or (select count(*) from public.activity_post_listings where post_id = post) <> 1
     or (select title from public.activity_posts where id = post) <> 'Posting off update' then
    raise exception 'FAIL 8: a refused write changed a post, its replies, reactions, photos or tagged parts';
  end if;

  raise notice 'all posting-off checks passed';
end $$;
rollback;
