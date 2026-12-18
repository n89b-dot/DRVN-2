-- Round 9: My listings reads each listing's version in the same read as the
-- title, price and status it shows, so Publish and Relist make live the
-- version the seller saw or nothing (finding 8). And an offer whose end has
-- passed, though the sweep hasn't closed it yet, is no longer on the table:
-- it neither heads the row nor puts it under offer (finding 18).
--
-- public.seller_listing_stats() is re-created as the baseline left it, with
-- l.updated_at added (before total_count) and the expiry check on the two
-- offer measures. A new column in the result needs a drop first; the grants
-- are given again as they were.
--
-- Order with the app: migration first. The app before this ignores the new
-- column; the app after it needs it to publish from My listings.

drop function public.seller_listing_stats(uuid, text, text, integer, integer);

create function public.seller_listing_stats(p_seller uuid, p_register text default 'all'::text, p_sort text default 'top_offer'::text, p_limit integer default 50, p_offset integer default 0)
 returns table(id uuid, title text, part_number text, price_cents integer, status text, view_count integer, created_at timestamp with time zone, source_car_id uuid, cover_url text, watch_count integer, top_offer_cents integer, soonest_offer_expiry timestamp with time zone, unanswered_questions integer, updated_at timestamp with time zone, total_count bigint)
 language sql
 stable
 set search_path to 'public'
as $function$
  with base as (
    select
      l.id, l.title, l.part_number, l.price_cents, l.status, l.view_count,
      l.created_at, l.source_car_id,
      (select li.url from listing_images li
        where li.listing_id = l.id
        order by li.position, li.created_at
        limit 1) as cover_url,
      (select count(*) from saves s
        where s.target_type = 'listing' and s.target_id = l.id)::int as watch_count,
      (select max(coalesce(o.counter_amount_cents, o.amount_cents)) from offers o
        where o.listing_id = l.id and o.status in ('open', 'countered')
          and (o.expires_at is null or o.expires_at > now()))::int as top_offer_cents,
      (select min(o.expires_at) from offers o
        where o.listing_id = l.id and o.status in ('open', 'countered')
          and (o.expires_at is null or o.expires_at > now())) as soonest_offer_expiry,
      -- A root question counts as unanswered while no reply points at it —
      -- same definition the page used to compute in JS (unansweredFor).
      (select count(*) from listing_questions q
        where q.listing_id = l.id
          and q.parent_id is null
          and not exists (select 1 from listing_questions a where a.parent_id = q.id)
      )::int as unanswered_questions,
      -- The version of exactly what this row shows (round 9).
      l.updated_at
    from listings l
    where l.seller_id = p_seller
      and p_seller = auth.uid()
  ),
  filtered as (
    select * from base b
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
  -- created_at desc is both the 'newest' sort and the tiebreak, matching the
  -- old in-memory stable sort over a newest-first fetch. Unknown sort keys
  -- fall through to newest.
  order by
    case when p_sort = 'top_offer' then f.top_offer_cents end desc nulls last,
    case when p_sort = 'views'     then f.view_count end desc,
    case when p_sort = 'watch'     then f.watch_count end desc,
    case when p_sort = 'asking'    then f.price_cents end desc,
    f.created_at desc
  limit greatest(p_limit, 0)
  offset greatest(p_offset, 0);
$function$;

revoke all on function public.seller_listing_stats(p_seller uuid, p_register text, p_sort text, p_limit integer, p_offset integer) from public;
revoke all on function public.seller_listing_stats(p_seller uuid, p_register text, p_sort text, p_limit integer, p_offset integer) from agent_worker, anon, authenticated, pg_database_owner, service_role;
grant execute on function public.seller_listing_stats(p_seller uuid, p_register text, p_sort text, p_limit integer, p_offset integer) to authenticated;
grant execute on function public.seller_listing_stats(p_seller uuid, p_register text, p_sort text, p_limit integer, p_offset integer) to service_role;
