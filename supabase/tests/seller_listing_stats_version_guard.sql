-- Round 9, finding 8: My listings reads each listing's version in the same
-- read as what the row shows (20261223100000_seller_listing_stats_version.sql),
-- so Publish and Relist make live the version the seller saw or nothing.
begin;

do $$
declare
  seller uuid := gen_random_uuid();
  part uuid := gen_random_uuid();
  saved timestamptz;
  read_back timestamptz;
  buyer uuid := gen_random_uuid();
  top int;
begin
  insert into auth.users(id, email, raw_user_meta_data) values (seller, 'stats-version-seller@drvn.test', '{}');
  insert into public.listings(id, seller_id, title, category, price_cents, status)
    values (part, seller, 'Stats version guard part', 'performance', 5000, 'active');
  select updated_at into saved from public.listings where id = part;
  insert into auth.users(id, email, raw_user_meta_data) values (buyer, 'stats-version-buyer@drvn.test', '{}');

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', seller, 'role', 'authenticated')::text, true);
  select s.updated_at into read_back from public.seller_listing_stats(seller) s where s.id = part;
  perform set_config('role', 'none', true);

  if read_back is distinct from saved then
    raise exception 'FAIL 1: seller_listing_stats gave version %, the listing is at % (round 9, 8)', read_back, saved;
  end if;

  -- An offer whose end has passed, not yet closed, is not on the table (round 9, 18).
  perform set_config('role', 'none', true);
  insert into public.offers(listing_id, buyer_id, amount_cents, status) values (part, buyer, 4000, 'open');
  -- Its end passed an hour ago; the sweep that closes it hasn't run.
  alter table public.offers disable trigger user;
  update public.offers set expires_at = now() - interval '1 hour' where listing_id = part;
  alter table public.offers enable trigger user;
  perform set_config('role', 'authenticated', true);
  select s.top_offer_cents into top from public.seller_listing_stats(seller) s where s.id = part;
  perform set_config('role', 'none', true);
  if top is not null then
    raise exception 'FAIL 2: an offer past its end heads the row at % (round 9, 18)', top;
  end if;

  raise notice 'all seller listing stats version checks passed';
end $$;

rollback;
