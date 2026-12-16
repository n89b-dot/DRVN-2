-- Search suggests parts that are for sale and members who sell, and Home's
-- "Sellers to follow" is members with a part for sale (PRD N-2 and H-12,
-- December 2026; migration 20261208130000).
begin;
do $$
declare
  viewer uuid := gen_random_uuid();
  seller_a uuid := gen_random_uuid();   -- sells, drives the viewer's model
  seller_b uuid := gen_random_uuid();   -- sells, drives something else
  seller_c uuid := gen_random_uuid();   -- sells, already followed
  no_parts uuid := gen_random_uuid();   -- a member with nothing for sale
  sold_only uuid := gen_random_uuid();  -- a member whose only part is sold
  suspended uuid := gen_random_uuid();  -- sells, but is suspended
  blocked uuid := gen_random_uuid();    -- sells, the viewer blocked them
  blocker uuid := gen_random_uuid();    -- sells, they blocked the viewer
  private_owner uuid := gen_random_uuid(); -- sells, same model but the car is private
  fn text; n int; ids uuid[]; r record;
  sold_1 uuid; sold_2 uuid; reserved_1 uuid; live_1 uuid; live_2 uuid;
begin
  -- 1. The server only, the caller's rights, a pinned search path.
  foreach fn in array array[
    'public.search_listings_for_sale(text,integer)',
    'public.search_seller_ids(text,integer)',
    'public.suggested_sellers(uuid,integer)'
  ] loop
    if has_function_privilege('anon', fn, 'execute')
       or has_function_privilege('authenticated', fn, 'execute')
       or has_function_privilege('public', fn, 'execute') then
      raise exception 'FAIL 1: % is callable by a member or a visitor', fn;
    end if;
    if not has_function_privilege('service_role', fn, 'execute') then
      raise exception 'FAIL 1b: the server cannot call %', fn;
    end if;
    select count(*) into n from pg_proc p
     where p.oid = fn::regprocedure and not p.prosecdef
       and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%');
    if n <> 1 then raise exception 'FAIL 1c: % must be SECURITY INVOKER with a pinned search_path', fn; end if;
  end loop;

  insert into auth.users(id, email)
  select u.id, 'sfs-' || u.tag || '@example.test'
  from (values
    (viewer, 'viewer'), (seller_a, 'a'), (seller_b, 'b'), (seller_c, 'c'), (no_parts, 'none'),
    (sold_only, 'sold'), (suspended, 'susp'), (blocked, 'blocked'), (blocker, 'blocker'),
    (private_owner, 'private')
  ) as u(id, tag);
  update public.profiles set username = 'sfs_viewer', display_name = 'Zephyrine Viewer' where id = viewer;
  update public.profiles set username = 'sfs_zephyr_a', display_name = 'Zephyrine Autoparts' where id = seller_a;
  update public.profiles set username = 'zephyrine', display_name = 'Bay Two' where id = seller_b;
  update public.profiles set username = 'sfs_zephyr_c', display_name = 'Zephyrine Customs' where id = seller_c;
  update public.profiles set username = 'sfs_zephyr_none', display_name = 'Zephyrine Nothing' where id = no_parts;
  update public.profiles set username = 'sfs_zephyr_sold', display_name = 'Zephyrine Sold Out' where id = sold_only;
  update public.profiles set username = 'sfs_zephyr_susp', display_name = 'Zephyrine Suspended', suspended_at = now(), suspended_reason = 'guard' where id = suspended;
  update public.profiles set username = 'sfs_zephyr_blocked', display_name = 'Zephyrine Blocked' where id = blocked;
  update public.profiles set username = 'sfs_zephyr_blocker', display_name = 'Zephyrine Blocker' where id = blocker;
  update public.profiles set username = 'sfs_zephyr_private', display_name = 'Zephyrine Private' where id = private_owner;

  -- Parts. "Quillon" is the search word; the two best title matches are sold.
  insert into public.listings(seller_id, title, category, price_cents, status)
    values (sold_only, 'Quillon', 'engine', 1000, 'sold') returning id into sold_1;
  insert into public.listings(seller_id, title, category, price_cents, status)
    values (seller_a, 'Quillon', 'engine', 1000, 'sold') returning id into sold_2;
  insert into public.listings(seller_id, title, category, price_cents, status)
    values (seller_a, 'Quillon bracket', 'engine', 1000, 'reserved') returning id into reserved_1;
  insert into public.listings(seller_id, title, category, price_cents, status, created_at)
    values (seller_a, 'Quillon bracket for the left side of the bay', 'engine', 1000, 'active', now() - interval '2 hours') returning id into live_1;
  insert into public.listings(seller_id, title, category, price_cents, status, created_at)
    values (seller_a, 'Bracket set', 'engine', 1000, 'active', now() - interval '3 hours');
  insert into public.listings(seller_id, title, category, price_cents, status, created_at)
    values (seller_b, 'Strut brace with a quillon mount', 'engine', 1000, 'active', now() - interval '1 hour') returning id into live_2;
  insert into public.listings(seller_id, title, category, price_cents, status)
  select s, 'Guard part', 'engine', 1000, 'active'
  from unnest(array[seller_c, suspended, blocked, blocker, private_owner]) as s;

  -- 2. Parts for sale only, cut after the sold and reserved ones are left out.
  select array_agg(id) into ids from public.search_listing_ids('quillon') as id;
  if not (ids @> array[sold_1, sold_2, reserved_1]) then
    raise exception 'FAIL 2 (fixture): search_listing_ids no longer ranks sold and reserved parts; this guard needs a new fixture';
  end if;
  select array_agg(id) into ids from public.search_listings_for_sale('quillon', 3) as id;
  if ids is null or not (ids @> array[live_1, live_2]) then
    raise exception 'FAIL 2a: a search with sold matches above them does not return the parts for sale (A7): %', ids;
  end if;
  if ids && array[sold_1, sold_2, reserved_1] then
    raise exception 'FAIL 2b: a sold or reserved part is suggested (N-2): %', ids;
  end if;
  select count(*) into n from public.search_listings_for_sale('quillon', 1);
  if n <> 1 then raise exception 'FAIL 2c: p_limit is not applied in the database: % rows', n; end if;
  select count(*) into n from public.search_listings_for_sale('   ', 3);
  if n <> 0 then raise exception 'FAIL 2d: an empty search returns parts: % rows', n; end if;

  -- 3. Sellers: members who match and have a part for sale, with the count.
  select array_agg(id) into ids from public.search_seller_ids('zephyrine', 24);
  if ids is null or not (ids @> array[seller_a, seller_b, seller_c]) then
    raise exception 'FAIL 3a: a member with a part for sale is not found by name or username (A4): %', ids;
  end if;
  if ids && array[viewer, no_parts, sold_only] then
    raise exception 'FAIL 3b: a member with nothing for sale is suggested as a seller (A4): %', ids;
  end if;
  if suspended = any(ids) then raise exception 'FAIL 3c: a suspended member is suggested as a seller'; end if;
  -- The exact username is first.
  if ids[1] is distinct from seller_b then
    raise exception 'FAIL 3d: the member whose username is the search is not first: %', ids;
  end if;
  select * into r from public.search_seller_ids('zephyrine autoparts', 24) where id = seller_a;
  if r.for_sale is distinct from 2 then
    raise exception 'FAIL 3e: for_sale must count parts for sale only (2 of this seller''s 4): %', r.for_sale;
  end if;
  select count(*) into n from public.search_seller_ids('zephyrine', 2);
  if n <> 2 then raise exception 'FAIL 3f: p_limit is not applied: % rows', n; end if;
  select count(*) into n from public.search_seller_ids('', 3);
  if n <> 0 then raise exception 'FAIL 3g: an empty search returns sellers: % rows', n; end if;
  -- A wildcard typed as a word matches itself, not everyone.
  select count(*) into n from public.search_seller_ids('%', 24);
  if n <> 0 then raise exception 'FAIL 3h: a %% typed as the search matched % sellers', n; end if;
  -- A slip in the display name still finds the seller.
  if not exists (select 1 from public.search_seller_ids('zephyrin', 24) where id = seller_a) then
    raise exception 'FAIL 3i: a near-miss on the display name does not find the seller';
  end if;

  -- 4. Sellers to follow.
  insert into public.cars(owner_id, slug, make, model, year, is_public)
    values (viewer, 'sfs-viewer-car', 'Zephyrmake', 'Quillonmodel', 2018, false);
  insert into public.cars(owner_id, slug, make, model, year, is_public)
    values (seller_a, 'sfs-a-car', 'zephyrmake', 'quillonmodel', 2009, true);
  insert into public.cars(owner_id, slug, make, model, year, is_public)
    values (private_owner, 'sfs-private-car', 'Zephyrmake', 'Quillonmodel', 2018, false);
  insert into public.follows(follower_id, target_type, target_id) values (viewer, 'profile', seller_c);
  insert into public.member_blocks(blocker_id, blocked_id) values (viewer, blocked), (blocker, viewer);

  select array_agg(id) into ids from public.suggested_sellers(viewer, 24);
  if ids is null or not (ids @> array[seller_a, seller_b, private_owner]) then
    raise exception 'FAIL 4a: a member with a part for sale whom the viewer does not follow is not suggested (H-12): %', ids;
  end if;
  if ids && array[viewer, seller_c, no_parts, sold_only, suspended, blocked, blocker] then
    raise exception 'FAIL 4b: Sellers to follow offers the viewer, someone followed, someone with nothing for sale, a suspended member or either side of a block (H-12): %', ids;
  end if;
  -- An owner of the viewer's model is first, though seller_b listed later.
  if ids[1] is distinct from seller_a then
    raise exception 'FAIL 4c: the owner of the viewer''s own model is not first (H-12): %', ids;
  end if;
  select * into r from public.suggested_sellers(viewer, 24) where id = seller_a;
  if not r.same_model or r.for_sale <> 2 or r.username <> 'sfs_zephyr_a' then
    raise exception 'FAIL 4d: the row for the same-model seller is wrong: %', row_to_json(r);
  end if;
  -- A private car is never the reason.
  select * into r from public.suggested_sellers(viewer, 24) where id = private_owner;
  if r.same_model then raise exception 'FAIL 4e: a private car was used as the reason a seller is suggested'; end if;
  -- Among the rest, whoever listed most recently is first.
  select array_agg(id) into ids from (
    select id from public.suggested_sellers(viewer, 24) where not same_model and id in (seller_b, private_owner)
  ) s;
  if ids[1] is distinct from private_owner then
    raise exception 'FAIL 4f: sellers without the viewer''s model are not ordered by newest listing: %', ids;
  end if;
  select count(*) into n from public.suggested_sellers(viewer, 1);
  if n <> 1 then raise exception 'FAIL 4g: p_limit is not applied: % rows', n; end if;
  select count(*) into n from public.suggested_sellers(null, 6);
  if n <> 0 then raise exception 'FAIL 4h: no viewer still returns sellers: % rows', n; end if;

  raise notice 'search_sellers_for_sale_guard: all checks passed';
end $$;
rollback;
