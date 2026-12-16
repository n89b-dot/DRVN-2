-- recommend_listings returns the kind of evidence, not a sentence (PRD
-- FT-1 to FT-4, December 2026; build plan finding C17).
--
-- Before: rule 1 matched a member's car to a listing's source car on make and
-- model alone and returned the words 'Fits your <make model>'. A part that
-- came off the same model is not a part that fits: the seller may have stated
-- years that leave the member's car out, or stated nothing.
--
-- Now rule 1 reads public.listing_vehicle_fit, the Marketplace's own fit index,
-- with the Marketplace's rule:
--   seller_stated  the listing's own fitment names the car's make and model and
--                  covers its year (a car with no year matches only fitment
--                  with no year limits);
--   source_model   the part came off a public car of the same make and model,
--                  and the seller stated no fitment for that make and model.
--                  Never a fit.
-- A part whose stated years miss the car is neither, so it is not a pick for
-- the car at all. The other two rules are unchanged and are named, not worded:
--   saved_alike    saved by people who saved what the member saved;
--   popular        most-saved, to fill the list.
--
-- The column `reason text` becomes `evidence text`, and `car_id uuid` says
-- which of the member's cars the evidence is about (main car first, then
-- newest). Each screen writes its words from src/lib/marketplace/fitment.ts.
-- The return type changes, so the function is dropped and created again, and
-- its access is set again: the server only, as before.
--
-- Safe in either order with the app: the app before this file reads `reason`
-- and gets nothing, so Home's tile says "Parts people are watching"; the app
-- after it reads `evidence` and, on a database without this file, gets
-- nothing and says the same. No row is changed.

drop function public.recommend_listings(uuid, integer);

create function public.recommend_listings(p_user uuid, p_limit integer default 8)
 returns table(id uuid, title text, price_cents integer, shipping_cents integer, condition text, location text, part_number text, seller_id uuid, source_car_id uuid, status text, score integer, evidence text, car_id uuid)
 language sql
 stable
 set search_path to 'public', 'pg_temp'
as $function$
  with
  garage as (
    select c.id as car_id, lower(c.make) as mk, lower(c.model) as md, c.year,
           row_number() over (
             order by (c.id = (select pr.main_car_id from public.profiles pr where pr.id = p_user)) desc nulls last,
                      c.created_at desc, c.id
           ) as pos
    from public.cars c
    where c.owner_id = p_user
      and coalesce(c.make, '') <> '' and coalesce(c.model, '') <> ''
  ),
  -- The newest parts for each garage car, by the Marketplace's fit rule.
  garage_fit as (
    select f.listing_id, f.published_at, f.evidence, g.car_id, g.pos
    from garage g
    cross join lateral (
      select v.listing_id, v.published_at,
             case when v.via = 'stated' then 'seller_stated' else 'source_model' end as evidence
      from public.listing_vehicle_fit v
      where v.make_key = g.mk and v.model_key = g.md
        and v.seller_id <> p_user
        and case when v.via = 'stated'
                 then case when g.year is null then v.all_years else v.years @> g.year end
                 else not v.stated_also and v.car_public
            end
      order by v.published_at desc, v.listing_id desc
      limit 50
    ) f
  ),
  -- One row a part: a stated fit before a same-model part, then the car order.
  rule1 as (
    select b.listing_id,
           case when b.evidence = 'seller_stated' then 12 else 10 end as pts,
           b.evidence, b.car_id, 1 as rule
    from (
      select distinct on (gf.listing_id) gf.listing_id, gf.published_at, gf.evidence, gf.car_id
      from garage_fit gf
      order by gf.listing_id, (gf.evidence = 'seller_stated') desc, gf.pos
    ) b
    order by b.published_at desc
    limit 50
  ),
  my_saved as (
    select s.target_id, s.created_at
    from public.saves s
    where s.user_id = p_user and s.target_type = 'listing'
  ),
  my_recent_saved as (
    select target_id from my_saved order by created_at desc limit 50
  ),
  neighbours as (
    select distinct n.user_id
    from (
      select s.user_id
      from public.saves s
      where s.target_type = 'listing'
        and s.target_id in (select target_id from my_recent_saved)
        and s.user_id <> p_user
      limit 50
    ) n
  ),
  rule2 as (
    select s.target_id as listing_id, 3 as pts, 'saved_alike'::text as evidence, null::uuid as car_id, 2 as rule
    from (
      select s.target_id
      from public.saves s
      where s.target_type = 'listing'
        and s.user_id in (select user_id from neighbours)
        and s.target_id not in (select target_id from my_saved)
      limit 50
    ) s
  ),
  first_rules as (
    select * from rule1
    union all
    select * from rule2
  ),
  rule3 as (
    select s.target_id as listing_id, 1 as pts, 'popular'::text as evidence, null::uuid as car_id, 3 as rule
    from (
      select s.target_id from public.saves s where s.target_type = 'listing' limit 50
    ) s
    where (select count(distinct listing_id) from first_rules) < coalesce(p_limit, 8)
  ),
  scored as (
    select p.listing_id,
           sum(p.pts)::integer as score,
           (array_agg(p.evidence order by p.rule))[1] as evidence,
           (array_agg(p.car_id order by p.rule) filter (where p.car_id is not null))[1] as car_id,
           min(p.rule) as first_rule
    from (select * from first_rules union all select * from rule3) p
    group by p.listing_id
  )
  select l.id, l.title, l.price_cents, l.shipping_cents, l.condition, l.location, l.part_number,
         l.seller_id, l.source_car_id, l.status, s.score, s.evidence, s.car_id
  from scored s
  join public.listings l on l.id = s.listing_id
  where l.status = 'active' and l.seller_id <> p_user
  order by s.score desc, s.first_rule, l.created_at desc
  limit greatest(coalesce(p_limit, 8), 0);
$function$;

-- Closed by default: only the server ranks from everyone's saves.
revoke all on function public.recommend_listings(uuid, integer) from public, anon, authenticated;
grant execute on function public.recommend_listings(uuid, integer) to service_role;

comment on function public.recommend_listings(uuid, integer) is
  'Parts picked for a member by fixed rules. evidence is a kind (seller_stated, source_model, saved_alike, popular), never a sentence; car_id is the member''s car the first two are about. Server only.';
