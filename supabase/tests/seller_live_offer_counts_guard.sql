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

  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  if cardinality(fails) > 0 then raise exception '%', array_to_string(fails, E'\n'); end if;
  raise notice 'all seller live offer count checks passed';
end $$;
rollback;
