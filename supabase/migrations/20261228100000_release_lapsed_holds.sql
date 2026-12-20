-- A hold past its end is over, for everyone, at once.
--
-- A checkout holds its parts until listings.reserved_until. The parts were only
-- given back by the expiry jobs: one every five minutes queues them, another
-- every ten finishes them. Until then the next buyer saw a part as held by a
-- checkout that had already run out.
--
-- 1. claim_lapsed_holds: the next buyer's (or the seller's) own request claims
--    the expiry of the checkouts whose time is up, then finishes them through the
--    same finish_reservation_expiry the jobs use, with its payment rule and its
--    locks (listing, offer, order, payment). The jobs stay as the sweep, and share the
--    queue row, so one expiry is never done by two.
-- 2. Selling's list and counts, and the garage's, say such a part is for sale.
-- 3. Giving a part back is not an edit, so it leaves the listing's version
--    alone: a seller's form opened once the hold had ended still saves.

create or replace function public.claim_lapsed_holds(p_listings uuid[], p_except_buyer uuid default null)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_orders uuid[];
  v_jobs jsonb;
begin
  if cardinality(coalesce(p_listings, '{}')) > 50 then
    raise exception 'At most 50 listings per call' using errcode = '22023';
  end if;

  -- Every unpaid order of the checkouts holding these parts past their time.
  -- One payment covers a whole basket, so its orders end together.
  -- p_except_buyer: that buyer's own cart checkout is theirs to finish, so it
  -- is left alone; an accepted offer past its time is over for them too.
  select array_agg(distinct ending.id order by ending.id) into v_orders
  from (
    select o.id, o.buyer_id
    from public.listings l
    join public.order_items oi on oi.listing_id = l.id
    join public.orders o on o.id = oi.order_id
    where l.id = any (p_listings)
      and l.status = 'reserved' and l.reserved_until < now()
      and o.status in ('pending', 'requires_action')
      and (p_except_buyer is null or o.buyer_id is distinct from p_except_buyer or o.origin_offer_id is not null)
  ) holding
  cross join lateral (
    select holding.id
    union
    select o.id
    from public.purchase_attempts a
    cross join lateral jsonb_array_elements(coalesce(a.result -> 'orders', '[]'::jsonb)) entry
    join public.orders o on o.id = (entry ->> 'order_id')::uuid
    where a.buyer_id = holding.buyer_id
      and a.result @> jsonb_build_object('orders', jsonb_build_array(jsonb_build_object('order_id', holding.id)))
      and o.status in ('pending', 'requires_action')
  ) ending;
  if v_orders is null then return '[]'::jsonb; end if;

  insert into public.remediation_jobs (kind, dedup_key, payload)
  select 'reservation_expiry', 'expiry:' || x, jsonb_build_object('order_id', x)
  from unnest(v_orders) x
  order by x
  on conflict (dedup_key) do nothing;

  -- As claim_remediation_jobs claims, for these orders only: one already being
  -- worked on, or waiting after a payment that couldn't be settled, is left.
  with due as (
    select j.id from public.remediation_jobs j
    where j.kind = 'reservation_expiry'
      and j.dedup_key in (select 'expiry:' || x from unnest(v_orders) x)
      and j.attempts < 10 and j.next_attempt_at <= now()
      and (j.status = 'pending' or (j.status = 'processing' and j.locked_until < now()))
    order by j.id
    for update skip locked
  ), claimed as (
    update public.remediation_jobs j
    set status = 'processing', attempts = attempts + 1, lease_id = gen_random_uuid(),
        locked_until = now() + interval '2 minutes'
    from due where j.id = due.id
    returning j.*
  )
  select coalesce(jsonb_agg(claimed), '[]'::jsonb) into v_jobs from claimed;
  return v_jobs;
end;
$function$;

comment on function public.claim_lapsed_holds(p_listings uuid[], p_except_buyer uuid) is 'Claims the expiry jobs of the checkouts holding these listings past reserved_until, for the request that reached them; the caller finishes each with finish_reservation_expiry (20261228100000).';

revoke all on function public.claim_lapsed_holds(p_listings uuid[], p_except_buyer uuid) from public, anon, authenticated;
grant execute on function public.claim_lapsed_holds(p_listings uuid[], p_except_buyer uuid) to service_role;

-- The three reads below are their latest definitions with one change: a
-- reserved part past reserved_until counts and reads as active.
CREATE OR REPLACE FUNCTION public.seller_register_tally(p_seller uuid)
 RETURNS TABLE(all_count bigint, live_count bigint, offer_count bigint, draft_count bigint, paused_count bigint, reserved_count bigint, archived_count bigint, sold_count bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with base as (
    select case when l.status = 'reserved' and l.reserved_until < now() then 'active' else l.status end as status,
      exists (select 1 from public.live_listing_offers(l.id)) as under_offer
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

CREATE OR REPLACE FUNCTION public.seller_listing_stats(p_seller uuid, p_register text DEFAULT 'all'::text, p_sort text DEFAULT 'top_offer'::text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, title text, part_number text, price_cents integer, status text, view_count integer, created_at timestamp with time zone, source_car_id uuid, cover_url text, watch_count integer, top_offer_cents integer, soonest_offer_expiry timestamp with time zone, unanswered_questions integer, updated_at timestamp with time zone, total_count bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with base as (
    select
      l.id, l.title, l.part_number, l.price_cents,
      case when l.status = 'reserved' and l.reserved_until < now() then 'active' else l.status end as status, l.view_count,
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

CREATE OR REPLACE FUNCTION public.garage_car_stats(p_cars uuid[])
 RETURNS TABLE(car_id uuid, mods integer, parts_live integer, parts_held integer, parts_sold integer, open_offers integer, likes integer, sales_count integer, sales_cents bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with mine as (
    select c.id from public.cars c
    where c.id = any(p_cars) and c.owner_id = auth.uid()
  ),
  mod_counts as (
    select m.car_id, count(*)::integer as n
    from public.mod_items m join mine on mine.id = m.car_id
    where m.status = 'installed'
    group by m.car_id
  ),
  parts as (
    select
      l.source_car_id as car_id,
      count(*) filter (where l.status = 'active' or (l.status = 'reserved' and l.reserved_until < now()))::integer as live,
      count(*) filter (where l.status = 'reserved' and (l.reserved_until < now()) is not true)::integer as held,
      count(*) filter (where l.status = 'sold')::integer as sold,
      coalesce(sum((
        select count(*) from public.offers o
        where o.listing_id = l.id and o.status = 'open'
      )) filter (where l.status <> 'sold'), 0)::integer as offers
    from public.listings l join mine on mine.id = l.source_car_id
    where l.status in ('active', 'reserved', 'sold')
    group by l.source_car_id
  ),
  like_counts as (
    select k.target_id as car_id, count(*)::integer as n
    from public.likes k join mine on mine.id = k.target_id
    where k.target_type = 'car'
    group by k.target_id
  ),
  -- Every unit the caller sold on DRVN, at the price the buyer paid.
  sold_items as (
    select
      oi.id as item_id,
      oi.order_id,
      coalesce(
        case when (oi.commercial_snapshot -> 'source_car' ->> 'id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
             then (oi.commercial_snapshot -> 'source_car' ->> 'id')::uuid end,
        l.source_car_id
      ) as car_id,
      oi.price_cents::bigint as unit_cents,
      greatest(coalesce(oi.quantity, 1), 1) as quantity,
      oi.price_cents::bigint * greatest(coalesce(oi.quantity, 1), 1) as goods_cents
    from public.orders o
    join public.order_items oi on oi.order_id = o.id
    left join public.listings l on l.id = oi.listing_id
    where o.seller_id = auth.uid()
      and o.status in ('paid', 'shipped', 'delivered', 'completed')
  ),
  -- A completed return's refund belongs to the returned units: up to their
  -- goods value (a return refund also carries a shipping share), split
  -- across the return's lines in whole cents. Read from the return itself —
  -- refund_operations isn't visible to the seller — and step 2 caps it by
  -- what the order actually shows as refunded.
  returned_lines as (
    select r.id as return_id, s.item_id, s.order_id,
           s.unit_cents * least(ri.quantity, s.quantity) as weight,
           greatest(coalesce(r.refund_amount_cents, 0) - coalesce(r.label_deduction_cents, 0), 0)::bigint as refund_cents
    from public.returns r
    join public.return_items ri on ri.return_id = r.id
    join sold_items s on s.item_id = ri.order_item_id
    where r.status = 'completed'
  ),
  return_shares as (
    select q.*, least(q.refund_cents, (sum(q.weight) over (partition by q.return_id))::bigint) as total,
           (sum(q.weight) over (partition by q.return_id))::bigint as weights
    from returned_lines q
  ),
  return_alloc as (
    select a.item_id, a.order_id,
           a.floor_cents + case when row_number() over (
             partition by a.return_id order by a.remainder desc, a.item_id
           ) <= a.total - (sum(a.floor_cents) over (partition by a.return_id))::bigint then 1 else 0 end as cents
    from (
      select x.*, case when x.weights > 0 then (x.total * x.weight) / x.weights else 0 end as floor_cents,
             case when x.weights > 0 then (x.total * x.weight) % x.weights else 0 end as remainder
      from return_shares x
    ) a
  ),
  -- The order's confirmed refunds that can be goods refunds: never more
  -- than the goods themselves, and not the shipping share of a completed
  -- return's refund (the part beyond its returned goods).
  return_shipping as (
    select q.order_id, (sum(q.refund_cents - q.total))::bigint as cents
    from (select distinct on (return_id) order_id, refund_cents, total from return_shares order by return_id) q
    group by q.order_id
  ),
  order_refunds as (
    select s.order_id,
           least(greatest(coalesce(o.refunded_cents, 0)::bigint - coalesce(rs.cents, 0), 0),
                 (sum(s.goods_cents))::bigint) as goods_refund
    from sold_items s
    join public.orders o on o.id = s.order_id
    left join return_shipping rs on rs.order_id = s.order_id
    group by s.order_id, o.refunded_cents, rs.cents
  ),
  item_returns as (
    select s.item_id, s.order_id,
           least(coalesce((sum(ra.cents))::bigint, 0), s.goods_cents) as cents
    from sold_items s left join return_alloc ra on ra.item_id = s.item_id
    group by s.item_id, s.order_id, s.goods_cents
  ),
  -- Item-attributed refunds can't exceed what the order still shows as
  -- refunded (a late refund failure gives money back): cap them per order,
  -- again in whole cents.
  specific as (
    select a.item_id, a.order_id,
           a.floor_cents + case when row_number() over (
             partition by a.order_id order by a.remainder desc, a.item_id
           ) <= a.total - (sum(a.floor_cents) over (partition by a.order_id))::bigint then 1 else 0 end as cents
    from (
      select x.*, case when x.weights > 0 then (x.total * x.cents) / x.weights else 0 end as floor_cents,
             case when x.weights > 0 then (x.total * x.cents) % x.weights else 0 end as remainder
      from (
        select ir.item_id, ir.order_id, ir.cents,
               (sum(ir.cents) over (partition by ir.order_id))::bigint as weights,
               least((sum(ir.cents) over (partition by ir.order_id))::bigint, r.goods_refund) as total
        from item_returns ir join order_refunds r on r.order_id = ir.order_id
      ) x
    ) a
  ),
  -- Whatever refund no return explains is shared across what's left of the
  -- order's goods by value — floor each share, then hand out the leftover
  -- cents by largest remainder (ties by item id). The shares add up to the
  -- refund exactly, to the cent.
  general as (
    select a.item_id,
           a.floor_cents + case when row_number() over (
             partition by a.order_id order by a.remainder desc, a.item_id
           ) <= a.total - (sum(a.floor_cents) over (partition by a.order_id))::bigint then 1 else 0 end as cents
    from (
      select x.*, case when x.weights > 0 then (x.total * x.weight) / x.weights else 0 end as floor_cents,
             case when x.weights > 0 then (x.total * x.weight) % x.weights else 0 end as remainder
      from (
        select s.item_id, s.order_id,
               s.goods_cents - sp.cents as weight,
               (sum(s.goods_cents - sp.cents) over (partition by s.order_id))::bigint as weights,
               r.goods_refund - (sum(sp.cents) over (partition by s.order_id))::bigint as total
        from sold_items s
        join specific sp on sp.item_id = s.item_id
        join order_refunds r on r.order_id = s.order_id
      ) x
    ) a
  ),
  sales as (
    select s.car_id,
           count(*) filter (where s.goods_cents - sp.cents - g.cents > 0)::integer as n,
           sum(s.goods_cents - sp.cents - g.cents)::bigint as cents
    from sold_items s
    join specific sp on sp.item_id = s.item_id
    join general g on g.item_id = s.item_id
    join mine on mine.id = s.car_id
    group by s.car_id
  )
  select
    mine.id,
    coalesce(mod_counts.n, 0),
    coalesce(parts.live, 0),
    coalesce(parts.held, 0),
    coalesce(parts.sold, 0),
    coalesce(parts.offers, 0),
    coalesce(like_counts.n, 0),
    coalesce(sales.n, 0),
    coalesce(sales.cents, 0)
  from mine
  left join mod_counts on mod_counts.car_id = mine.id
  left join parts on parts.car_id = mine.id
  left join like_counts on like_counts.car_id = mine.id
  left join sales on sales.car_id = mine.id;
$function$;

-- As 20261227110000, with one more update left out: a hold given back.
create or replace trigger listings_touch_updated_at
  before update on public.listings
  for each row
  when (new.view_count = old.view_count and not (old.status = 'reserved' and new.status = 'active'))
  execute function public.touch_updated_at();
