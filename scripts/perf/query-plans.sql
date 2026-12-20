-- The queries the public pages run, as the visitor's own database role
-- (row security on), with EXPLAIN ANALYZE, against the volume seed. See
-- scripts/perf/README.md. psql passes arguments as literals; the API does
-- not — api-timings.sh is the measurement, this is for reading plans.
\set ON_ERROR_STOP 1
\pset pager off
select id as listing_id, seller_id from public.listings where status = 'active' order by created_at desc limit 1 \gset
select slug as car_slug, id as car_id, owner_id from public.cars where is_public order by created_at desc limit 1 \gset
select array_agg(id) as listing_ids from (select id from public.listings where status = 'active' order by created_at desc limit 24) s \gset
select array_agg(distinct seller_id) as seller_ids from (select seller_id from public.listings where status = 'active' order by created_at desc limit 24) s \gset
select id as viewer from public.profiles order by username limit 1 \gset

set role anon;

\echo == marketplace: newest page
explain (analyze, buffers) select id, title, price_cents from public.marketplace_browse_rows() order by created_at desc, id limit 24;
\echo == marketplace: newest page count
explain (analyze, buffers) select count(*) from public.marketplace_browse_rows();
\echo == marketplace: category, cheapest first
explain (analyze, buffers) select id from public.marketplace_browse_rows() where category = 'wheels-tires' and subcategory = 'wheels' order by price_cents, id limit 24;
\echo == marketplace: page 40 of newest
explain (analyze, buffers) select id from public.marketplace_browse_rows() order by created_at desc, id limit 24 offset 936;
\echo == marketplace: text search
explain (analyze, buffers) select id from public.marketplace_browse_rows(p_query => 'brembo brake kit') order by created_at desc, id limit 24;
\echo == marketplace: part number search
explain (analyze, buffers) select id from public.marketplace_browse_rows(p_query => 'PN-4242') order by created_at desc, id limit 24;
\echo == marketplace: text search, search entry point
explain (analyze, buffers) select id from public.marketplace_search_browse_rows('brembo brake kit') order by created_at desc, id limit 24;
\echo == marketplace: part number, search entry point
explain (analyze, buffers) select id from public.marketplace_search_browse_rows('PN-4242') order by created_at desc, id limit 24;
\echo == marketplace: vehicle filter
explain (analyze, buffers) select id from public.marketplace_browse_rows(p_vehicle => '900005-900503') order by created_at desc, id limit 24;
\echo == marketplace: vehicle filter count
explain (analyze, buffers) select count(*) from public.marketplace_browse_rows(p_vehicle => '900005-900503');
\echo == marketplace: brand counts
explain (analyze, buffers) select * from public.marketplace_brand_counts();
\echo == marketplace: category counts
explain (analyze, buffers) select * from public.marketplace_category_counts();
\echo == marketplace: conditions in use
explain (analyze, buffers) select condition from public.marketplace_browse_rows() limit 1000;
\echo == cards: cover photos
explain (analyze, buffers) select listing_id, url, position from public.listing_images where listing_id = any(:'listing_ids') order by position;
\echo == cards: watch counts
explain (analyze, buffers) select * from public.listing_watch_counts(:'listing_ids');
\echo == cards: seller ratings
explain (analyze, buffers) select reviewee_id, rating from public.reviews where reviewee_id = any(:'seller_ids');
\echo == cards: seller active counts
explain (analyze, buffers) select * from public.seller_active_counts(:'seller_ids');
\echo == cards: like counts
explain (analyze, buffers) select target_id from public.likes where target_type = 'listing' and target_id = any(:'listing_ids');
\echo == cards: question counts
explain (analyze, buffers) select listing_id from public.listing_questions where listing_id = any(:'listing_ids');

\echo == car page: car by slug
explain (analyze, buffers) select id, owner_id, slug, make, model, year, about, cover_image_url, is_public from public.cars where slug = :'car_slug';
\echo == car page: mods
explain (analyze, buffers) select * from public.mod_items where car_id = :'car_id' order by position;
\echo == car page: parts off this car
explain (analyze, buffers) select id, title from public.listings where source_car_id = :'car_id' and status in ('active','reserved','sold') order by created_at desc limit 50;
\echo == listing page: listing
explain (analyze, buffers) select * from public.listings where id = :'listing_id';
\echo == listing page: more from seller
explain (analyze, buffers) select id from public.listings where seller_id = :'seller_id' and status = 'active' and id <> :'listing_id' limit 4;
\echo == listing page: seller sold count
explain (analyze, buffers) select count(*) from public.listings where seller_id = :'seller_id' and status = 'sold';
\echo == profile: cars
explain (analyze, buffers) select id from public.cars where owner_id = :'owner_id' order by created_at desc;
\echo == profile: follow counts
explain (analyze, buffers) select * from public.profile_follow_counts(:'owner_id');

reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'viewer', 'role', 'authenticated')::text, false) \gset
set role authenticated;

\echo == member: marketplace newest page
explain (analyze, buffers) select id from public.marketplace_browse_rows() order by created_at desc, id limit 24;
\echo == member: fits my garage
explain (analyze, buffers) select id from public.marketplace_browse_rows(p_fit => true) order by created_at desc, id limit 24;
\echo == member: saved marks
explain (analyze, buffers) select target_id from public.saves where user_id = :'viewer' and target_type = 'listing' and target_id = any(:'listing_ids');
\echo == member: unread notifications
explain (analyze, buffers) select kind from public.notifications where user_id = :'viewer' and read_at is null limit 1000;
