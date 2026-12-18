-- One rule for "a live offer" in the seller's counts (review finding 16).
-- seller_listing_stats left out an offer past its expiry that the sweep had
-- not closed yet; seller_register_tally and the listing page's owner panel
-- still counted it. With 51 listings under offer and one of them expired,
-- the register said 51, its rows came to 50, page two of "Under offer" was
-- empty and the page did not fall back to page one; the owner panel called
-- the expired offer open, and answering it was refused.
--
-- live_listing_offers is that rule, once: open or countered, and no expiry or
-- one still ahead of the database's clock (an expiry exactly now has ended,
-- as everywhere the expiry is read). It runs with the caller's rights, so
-- offer RLS still decides whose offers a member sees. The stats, the tally
-- and the owner panel all read it. The stats also break a tie on created_at
-- by id, so pages never repeat or skip a row.

create or replace function public.live_listing_offers(p_listing uuid)
returns setof public.offers
language sql
stable
security invoker
set search_path = public, pg_temp
as $function$
  select o.*
  from public.offers o
  where o.listing_id = p_listing
    and o.status in ('open', 'countered')
    and (o.expires_at is null or o.expires_at > now());
$function$;

comment on function public.live_listing_offers(uuid) is
  'The offers on one listing still open to an answer: open or countered, with no expiry or one still ahead. Caller''s rights: offer RLS decides which the caller sees. The one rule for the seller''s counts (20261226110000).';

revoke all on function public.live_listing_offers(uuid) from public, anon, authenticated, service_role;
grant execute on function public.live_listing_offers(uuid) to authenticated, service_role;

create or replace function public.seller_listing_stats(
  p_seller uuid,
  p_register text default 'all',
  p_sort text default 'top_offer',
  p_limit integer default 50,
  p_offset integer default 0
)
returns table(
  id uuid, title text, part_number text, price_cents integer, status text, view_count integer,
  created_at timestamptz, source_car_id uuid, cover_url text, watch_count integer,
  top_offer_cents integer, soonest_offer_expiry timestamptz, unanswered_questions integer,
  updated_at timestamptz, total_count bigint
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $function$
  with base as (
    select
      l.id, l.title, l.part_number, l.price_cents, l.status, l.view_count,
      l.created_at, l.source_car_id,
      (select li.url from public.listing_images li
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
      when 'offer' then b.top_offer_cents is not null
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

create or replace function public.seller_register_tally(p_seller uuid)
returns table(
  all_count bigint, live_count bigint, offer_count bigint, draft_count bigint,
  paused_count bigint, reserved_count bigint, archived_count bigint, sold_count bigint
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $function$
  with base as (
    select l.status, exists (select 1 from public.live_listing_offers(l.id)) as under_offer
    from public.listings l
    where l.seller_id = p_seller
      and p_seller = auth.uid()
  )
  select
    count(*) as all_count,
    count(*) filter (where status = 'active' and not under_offer) as live_count,
    count(*) filter (where under_offer) as offer_count,
    count(*) filter (where status = 'draft') as draft_count,
    count(*) filter (where status = 'paused') as paused_count,
    count(*) filter (where status = 'reserved') as reserved_count,
    count(*) filter (where status = 'archived') as archived_count,
    count(*) filter (where status = 'sold') as sold_count
  from base;
$function$;

revoke all on function public.seller_register_tally(uuid) from public, anon, authenticated, service_role;
grant execute on function public.seller_register_tally(uuid) to authenticated, service_role;
