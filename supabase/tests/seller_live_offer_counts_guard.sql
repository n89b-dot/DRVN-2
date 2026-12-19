-- Review finding 16 (20261226110000): the seller's register, its rows and
-- the owner panel count live offers by one rule, live_listing_offers: open or
-- countered, with no expiry or one still ahead (an expiry exactly now has
-- ended). 52 active listings: 50 with a live offer (half with no expiry,
-- half ending tomorrow), one whose offer ended an hour ago and one whose
-- offer ends exactly now, neither yet closed by the sweep.
--   1. the tally says 50 under offer and 2 live, as the rows do
--   2. "Under offer" has 50 rows; the page past them is empty
--   3. an ended offer is not live for the owner panel; a second live offer
--      on a listing is two offers there and still one listing in the tally
--   4. a member who is neither party sees none of them; a buyer sees only
--      their own
--   5. an offered listing that is reserved, paused, withdrawn, sold or a
--      draft is in that register only; live and under offer together are the
--      active listings, and the tally matches the rows page by page (second
--      review, finding 22, 20261227100000)
--   6. a cart reservation moves an offered listing out of for-sale stock:
--      reserved, released, reserved again and sold by the real checkout
--      functions, with the other buyer's offer open throughout
-- Disposable database only; one transaction, rolled back.
begin;

do $$
declare
  seller uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  buyer2 uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  ended uuid;
  ends_now uuid;
  doubled uuid;
  t record;
  n bigint;
  register text;
  fails text[] := '{}';
begin
  insert into auth.users(id, email, raw_user_meta_data) values
    (seller, 'live-offers-seller@drvn.test', '{}'), (buyer, 'live-offers-buyer@drvn.test', '{}'),
    (buyer2, 'live-offers-buyer2@drvn.test', '{}'), (stranger, 'live-offers-stranger@drvn.test', '{}');
  insert into public.listings(seller_id, title, category, price_cents, status, created_at)
  select seller, 'Live offer part ' || i, 'performance', 5000, 'active', now() - make_interval(mins => i)
  from generate_series(1, 52) i;

  -- Offers set straight, as the sweep would find them; the insert guards
  -- belong to offer_open, not to this fixture.
  alter table public.offers disable trigger user;
  insert into public.offers(listing_id, buyer_id, amount_cents, status, expires_at)
  select l.id, buyer, 4000, 'open',
         case when row_number() over (order by l.created_at desc) % 2 = 0 then null else now() + interval '1 day' end
  from public.listings l where l.seller_id = seller;
  select id into ended from public.listings where seller_id = seller and title = 'Live offer part 51';
  select id into ends_now from public.listings where seller_id = seller and title = 'Live offer part 52';
  select id into doubled from public.listings where seller_id = seller and title = 'Live offer part 2';
  update public.offers set expires_at = now() - interval '1 hour' where listing_id = ended;
  update public.offers set expires_at = now() where listing_id = ends_now;
  insert into public.offers(listing_id, buyer_id, amount_cents, status, counter_amount_cents, expires_at)
  values (doubled, buyer2, 4500, 'countered', 4800, null);
  alter table public.offers enable trigger user;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', seller, 'role', 'authenticated')::text, true);

  -- 1. The tally and the rows agree.
  select * into t from public.seller_register_tally(seller);
  if t.offer_count <> 50 or t.live_count <> 2 or t.all_count <> 52 then
    fails := fails || format('FAIL 1: the tally says %s under offer, %s live, %s in all (want 50, 2, 52)', t.offer_count, t.live_count, t.all_count);
  end if;
  select count(*) into n from public.seller_listing_stats(seller, 'live', 'newest', 100, 0) s where s.id in (ended, ends_now);
  if n <> 2 then
    fails := fails || format('FAIL 1: the ended offers'' listings are not in Live: %s of 2', n);
  end if;

  -- 2. Under offer: 50 rows, one page of 50, nothing past it.
  select max(s.total_count), count(*) into t from public.seller_listing_stats(seller, 'offer', 'top_offer', 50, 0) s;
  if t.max <> 50 or t.count <> 50 then
    fails := fails || format('FAIL 2: Under offer has %s rows of %s', t.count, t.max);
  end if;
  select count(*) into n from public.seller_listing_stats(seller, 'offer', 'top_offer', 50, 50);
  if n <> 0 then
    fails := fails || format('FAIL 2: the page past the 50 has %s rows', n);
  end if;
  -- The same page read twice is the same rows: created_at ties break by id.
  if exists (
    (select s.id from public.seller_listing_stats(seller, 'all', 'views', 10, 10) s
     except select s.id from public.seller_listing_stats(seller, 'all', 'views', 10, 10) s)) then
    fails := fails || 'FAIL 2: a page is not the same rows on a second read'::text;
  end if;

  -- 3. The owner panel's count.
  select count(*) into n from public.live_listing_offers(ended);
  if n <> 0 then fails := fails || format('FAIL 3: an offer that ended an hour ago is live: %s', n); end if;
  select count(*) into n from public.live_listing_offers(ends_now);
  if n <> 0 then fails := fails || format('FAIL 3: an offer ending exactly now is live: %s', n); end if;
  select count(*) into n from public.live_listing_offers(doubled);
  if n <> 2 then fails := fails || format('FAIL 3: two live offers on one listing count as %s', n); end if;
  select count(*) into n from public.live_listing_offers(doubled) o where o.expires_at is null;
  if n < 1 then fails := fails || 'FAIL 3: an offer with no expiry is not live'::text; end if;

  -- 4. Nobody else's offers.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', stranger, 'role', 'authenticated')::text, true);
  select count(*) into n from public.live_listing_offers(doubled);
  if n <> 0 then fails := fails || format('FAIL 4: a member who is neither party sees %s offers', n); end if;
  select count(*) into n from public.seller_listing_stats(seller);
  if n <> 0 then fails := fails || format('FAIL 4: a member reads another seller''s register: %s rows', n); end if;
  select all_count into n from public.seller_register_tally(seller);
  if n <> 0 then fails := fails || format('FAIL 4: a member reads another seller''s tally: %s', n); end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', buyer2, 'role', 'authenticated')::text, true);
  select count(*) into n from public.live_listing_offers(doubled);
  if n <> 1 then fails := fails || format('FAIL 4: a buyer sees %s offers on the listing, not their own one', n); end if;

  -- 5. Off the market, so in its own register and not under offer.
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  -- Set straight, with triggers off: how each state is reached belongs to
  -- other guards. (The listings' deferred photo check is still waiting, so
  -- the table itself can't be altered here.)
  perform set_config('session_replication_role', 'replica', true);
  update public.listings l set status = s.status
  from (values ('3', 'reserved'), ('4', 'paused'), ('5', 'archived'), ('6', 'sold'), ('7', 'draft')) as s(part, status)
  where l.seller_id = seller and l.title = 'Live offer part ' || s.part;
  perform set_config('session_replication_role', 'origin', true);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', seller, 'role', 'authenticated')::text, true);
  select * into t from public.seller_register_tally(seller);
  if t.offer_count <> 45 or t.live_count <> 2 or t.reserved_count <> 1 or t.paused_count <> 1
     or t.archived_count <> 1 or t.sold_count <> 1 or t.draft_count <> 1 or t.all_count <> 52 then
    fails := fails || format('FAIL 5: an offered listing off the market is still under offer: %s', row_to_json(t));
  end if;
  select count(*) into n from public.listings where seller_id = seller and status = 'active';
  if t.live_count + t.offer_count <> n then
    fails := fails || format('FAIL 5: %s live and %s under offer, but %s active', t.live_count, t.offer_count, n);
  end if;
  foreach register in array array['live', 'offer', 'draft', 'paused', 'reserved', 'archived', 'sold', 'all'] loop
    select count(distinct s.id) into n
      from generate_series(0, 2) page
      cross join lateral public.seller_listing_stats(seller, register, 'newest', 20, page * 20) s;
    if n <> (row_to_json(t)->>(register || '_count'))::bigint then
      fails := fails || format('FAIL 5: %s counts %s and its pages hold %s', register, row_to_json(t)->>(register || '_count'), n);
    end if;
  end loop;

  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  if cardinality(fails) > 0 then raise exception '%', array_to_string(fails, E'\n'); end if;
end $$;

-- 6. One part, buyer A's offer open on it, bought by buyer B.
create function pg_temp.registers(p_seller uuid) returns text language plpgsql as $$
declare
  t record;
  listed text;
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_seller, 'role', 'authenticated')::text, true);
  select * into t from public.seller_register_tally(p_seller);
  select string_agg(r || ' ' || (select count(*) from public.seller_listing_stats(p_seller, r)), ', ' order by o)
    into listed from unnest(array['live', 'offer', 'reserved', 'sold', 'all']) with ordinality as u(r, o);
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  return format('live %s, offer %s, reserved %s, sold %s, all %s', t.live_count, t.offer_count, t.reserved_count, t.sold_count, t.all_count)
    || ' / rows ' || listed;
end $$;
grant execute on all routines in schema pg_temp to public;

do $$
declare
  seller uuid := gen_random_uuid();
  buyer_a uuid := gen_random_uuid();
  buyer_b uuid := gen_random_uuid();
  part uuid := gen_random_uuid();
  offer_id uuid;
  r jsonb;
  said text;
  fails text[] := '{}';
begin
  insert into auth.users(id, email, raw_user_meta_data) values
    (seller, 'reserved-offer-seller@drvn.test', '{}'), (buyer_a, 'reserved-offer-a@drvn.test', '{}'), (buyer_b, 'reserved-offer-b@drvn.test', '{}');
  update public.profiles set payouts_enabled = true where id = seller;
  insert into public.listings(id, seller_id, title, category, price_cents, shipping_cents, currency, status)
  values (part, seller, 'Reserved offer part', 'performance', 5000, 0, 'USD', 'active');
  alter table public.offers disable trigger user;
  insert into public.offers(listing_id, buyer_id, amount_cents, status, expires_at)
  values (part, buyer_a, 4000, 'open', now() + interval '1 day') returning id into offer_id;
  alter table public.offers enable trigger user;
  said := pg_temp.registers(seller);
  if said <> 'live 0, offer 1, reserved 0, sold 0, all 1 / rows live 0, offer 1, reserved 0, sold 0, all 1' then
    raise exception 'SETUP: one part under offer reads as %', said;
  end if;

  r := public.purchase_begin(buyer_b, array[part], 'reserved-offer-1');
  if jsonb_array_length(r->'orders') <> 1 then raise exception 'SETUP: the checkout did not hold the part: %', r; end if;
  said := pg_temp.registers(seller);
  if said <> 'live 0, offer 0, reserved 1, sold 0, all 1 / rows live 0, offer 0, reserved 1, sold 0, all 1' then
    fails := fails || format('FAIL 6: a cart reservation left an offered listing in for-sale stock: %s', said);
  end if;
  if not exists (select 1 from public.offers where id = offer_id and status = 'open') then
    fails := fails || 'FAIL 6: the reservation ended the other buyer''s offer'::text;
  end if;

  perform public.release_cart_checkout(buyer_b, 'reserved-offer-1', null);
  said := pg_temp.registers(seller);
  if said <> 'live 0, offer 1, reserved 0, sold 0, all 1 / rows live 0, offer 1, reserved 0, sold 0, all 1' then
    fails := fails || format('FAIL 6: a released part is not under offer once: %s', said);
  end if;

  r := public.purchase_begin(buyer_b, array[part], 'reserved-offer-2');
  perform public.purchase_finalize((r->'orders'->0->>'order_id')::uuid, true, 'stripe', 'pi_reserved_offer');
  said := pg_temp.registers(seller);
  if said <> 'live 0, offer 0, reserved 0, sold 1, all 1 / rows live 0, offer 0, reserved 0, sold 1, all 1' then
    fails := fails || format('FAIL 6: a sold part is not in Sold alone: %s', said);
  end if;

  if cardinality(fails) > 0 then raise exception '%', array_to_string(fails, E'\n'); end if;
  raise notice 'all seller live offer count checks passed';
end $$;
rollback;
