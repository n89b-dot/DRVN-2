-- Notices no longer know a post, a reply or a followed car (build plan
-- step 7; migration 20261208190000). This proves what that migration leaves.
begin;

do $$
declare
  member uuid := gen_random_uuid();
  part uuid := gen_random_uuid();
  gone text[] := array['comment', 'reaction', 'car_follow', 'post_removed', 'comment_removed'];
  kind text; fn text; refused boolean;
begin
  insert into auth.users(id, email, raw_user_meta_data) values (member, 'notices-without-posts@drvn.test', '{}');

  -- 1. The list of whose words a kind carries does not hold the retired
  --    kinds, and still holds the ones that stay.
  foreach kind in array gone loop
    if private.notification_member_text(kind) is not null then
      raise exception 'FAIL 1a: the kind % is still classified', kind;
    end if;
  end loop;
  if private.notification_member_text('follow') is distinct from 'actor'
     or private.notification_member_text('review') is distinct from 'actor'
     or private.notification_member_text('followed_seller_listing') is distinct from 'actor'
     or private.notification_member_text('report_reviewed') is distinct from 'none'
     or private.notification_member_text('offer_new') is distinct from 'listing_title' then
    raise exception 'FAIL 1b: a kind that stays lost its class';
  end if;

  -- 2. No function in public or private still names a retired kind or a
  --    post's address.
  for fn in
    select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and p.prokind = 'f'
       and (p.prosrc ~ '''(car_follow|post_removed|comment_removed)''' or p.prosrc ~ '\^/posts/' or p.prosrc ~ '/activity/')
  loop
    raise exception 'FAIL 2: % still names a post, a reply or a followed car', fn;
  end loop;

  -- 3. A notice's target is read from a part, a car or a member's address.
  if public.notification_href_target('/posts/' || part) is not null
     or public.notification_href_target('/cars/some-car/activity/' || part) is not null then
    raise exception 'FAIL 3a: a post address still resolves to a target';
  end if;
  if public.notification_href_target('/listings/' || part) is distinct from part
     or public.notification_href_target('/listings/' || part || '?from=home') is distinct from part then
    raise exception 'FAIL 3b: a part address no longer resolves to the part';
  end if;

  -- 4. Where unclassified kinds are refused, a retired kind cannot be written.
  perform set_config('drvn.strict_notification_kinds', 'on', true);
  foreach kind in array gone loop
    refused := false;
    begin
      insert into public.notifications(user_id, kind, section, title) values (member, kind, 'engagement', 'x');
    exception when check_violation then refused := true; end;
    if not refused then raise exception 'FAIL 4: a % notice was written with strict kinds on', kind; end if;
  end loop;
  insert into public.notifications(user_id, kind, section, title) values (member, 'policy_updated', 'marketplace', 'x');
  perform set_config('drvn.strict_notification_kinds', '', true);

  -- 5. The four column descriptions no longer speak of a post, an update or
  --    Home's Local tab.
  if col_description('public.profiles'::regclass, (select attnum from pg_attribute where attrelid = 'public.profiles'::regclass and attname = 'country')) ~* 'Local'
     or col_description('public.mod_items'::regclass, (select attnum from pg_attribute where attrelid = 'public.mod_items'::regclass and attname = 'status')) ~* 'updates'
     or col_description('public.agent_messages'::regclass, (select attnum from pg_attribute where attrelid = 'public.agent_messages'::regclass and attname = 'cards')) ~* 'update drafted'
     or col_description('public.notifications'::regclass, (select attnum from pg_attribute where attrelid = 'public.notifications'::regclass and attname = 'target_id')) ~* 'a post' then
    raise exception 'FAIL 5: a column description still names a post, an update or the Local tab';
  end if;

  raise notice 'all notices-without-posts checks passed';
end $$;
rollback;
