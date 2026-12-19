-- "Under offer" holds only parts still for sale (second review, finding 22).
-- A part with a live offer stayed under offer while another buyer's checkout
-- held it. Selling adds live_count and offer_count for "for sale", so a part
-- nobody else could buy was still counted as for sale, and My listings showed
-- it in two registers at once, Under offer and Reserved.
--
-- The tally's offer_count and the stats' 'offer' register now ask for an
-- active listing as well as a live offer, so a listing is in one register
-- only, the tally matches its rows, and live_count + offer_count is the
-- seller's active stock. The offer itself is untouched: live_listing_offers
-- still finds it, and if the checkout ends unpaid the part is under offer
-- again.
--
-- Restates both functions from 20261226110000 with that one condition each:
-- same signatures, columns, order and grants. Changes no row.
-- Guard: supabase/tests/seller_live_offer_counts_guard.sql.

CREATE OR REPLACE FUNCTION public.seller_listing_stats(p_seller uuid, p_register text DEFAULT 'all'::text, p_sort text DEFAULT 'top_offer'::text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, title text, part_number text, price_cents integer, status text, view_count integer, created_at timestamp with time zone, source_car_id uuid, cover_url text, watch_count integer, top_offer_cents integer, soonest_offer_expiry timestamp with time zone, unanswered_questions integer, updated_at timestamp with time zone, total_count bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with base as (
    select
      l.id, l.title, l.part_number, l.price_cents, l.status, l.view_count,
      l.created_at, l.source_car_id,
      (select li.url from listing_images li
        where li.listing_id = l.id
        order by li.position, li.created_at
        limit 1) as cover_url,
      (select count(*) from public.saves s
        where s.target_type = 'listing' and s.target_id = l.id)::integer as watch_count,
      f.top_offer_cents,
      f.soonest_offer_expiry,
      -- A root question counts as unanswered while no reply points at it.
      (select count(*) from public.listing_questions q
        where q.listing_id = l.id
          and q.parent_id is null
          and not exists (select 1 from public.listing_questions a where a.parent_id = q.id)
      )::integer as unanswered_questions,
      -- The version of exactly what this row shows (round 9).
      l.updated_at
    from public.listings l
    cross join lateral (
      select max(coalesce(o.counter_amount_cents, o.amount_cents))::integer as top_offer_cents,
             min(o.expires_at) as soonest_offer_expiry
      from public.live_listing_offers(l.id) o
    ) f
    where l.seller_id = p_seller
      and p_seller = auth.uid()
  ),
  filtered as (
    select b.* from base b
    where case p_register
      when 'live'  then b.status = 'active' and b.top_offer_cents is null
      when 'offer' then b.status = 'active' and b.top_offer_cents is not null
      when 'all'   then true
      else b.status = p_register
    end
  )
  select f.*, count(*) over () as total_count
  from filtered f
  -- Every measure sorts descending (the seller wants the loudest row first);
  -- created_at desc is both the 'newest' sort and the tiebreak, then id, so a
  -- page boundary between two rows made at once is the same on every read.
  order by
    case when p_sort = 'top_offer' then f.top_offer_cents end desc nulls last,
    case when p_sort = 'views'     then f.view_count end desc,
    case when p_sort = 'watch'     then f.watch_count end desc,
    case when p_sort = 'asking'    then f.price_cents end desc,
    f.created_at desc,
    f.id desc
  limit greatest(p_limit, 0)
  offset greatest(p_offset, 0);
$function$;

revoke all on function public.seller_listing_stats(uuid, text, text, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.seller_listing_stats(uuid, text, text, integer, integer) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.seller_register_tally(p_seller uuid)
 RETURNS TABLE(all_count bigint, live_count bigint, offer_count bigint, draft_count bigint, paused_count bigint, reserved_count bigint, archived_count bigint, sold_count bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with base as (
    select l.status, exists (select 1 from public.live_listing_offers(l.id)) as under_offer
    from public.listings l
    where l.seller_id = p_seller
      and p_seller = auth.uid()
  )
  select
    count(*) as all_count,
    count(*) filter (where status = 'active' and not under_offer) as live_count,
    count(*) filter (where status = 'active' and under_offer) as offer_count,
    count(*) filter (where status = 'draft') as draft_count,
    count(*) filter (where status = 'paused') as paused_count,
    count(*) filter (where status = 'reserved') as reserved_count,
    count(*) filter (where status = 'archived') as archived_count,
    count(*) filter (where status = 'sold') as sold_count
  from base;
$function$;

revoke all on function public.seller_register_tally(uuid) from public, anon, authenticated, service_role;
grant execute on function public.seller_register_tally(uuid) to authenticated, service_role;
