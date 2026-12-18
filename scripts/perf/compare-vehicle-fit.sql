-- The vehicle rule at volume: marketplace_browse_rows (reading
-- listing_vehicle_fit, 20261011100000) against the browse function as it
-- was (running marketplace_match_evidence per part), for several vehicles
-- and years, as a visitor and as a member with a garage. The same requests
-- newest first through marketplace_page (which walks the fit index, from
-- 20261224090000) must give the first 100 of those parts in the same order.
-- DISPOSABLE DATABASES ONLY. Slow on purpose: the old function is the slow one.
\set ON_ERROR_STOP 1
begin;
set local statement_timeout = 0;
create function pg_temp.reference_browse(
  p_query text default ''::text, p_vehicle text default ''::text, p_vyear integer default 0,
  p_ymin integer default 0, p_ymax integer default 9999, p_fit boolean default false,
  p_viewer uuid default auth.uid())
returns setof public.listings
language sql
stable
as $function$
 select l.* from public.listings l where l.status='active'
 and (p_viewer is not distinct from auth.uid() or current_user='service_role')
 and (l.seller_id not in (select rls_internal.suspended_profile_ids()) or l.seller_id=p_viewer)
 and (p_vehicle='' or exists(
   select 1 from public.catalog_makes m
   left join public.catalog_models mo on mo.make_id=m.id and mo.id=case when p_vehicle ~ '^[1-9][0-9]{0,9}-[1-9][0-9]{0,9}$' then split_part(p_vehicle,'-',2)::bigint else 0 end
   where m.id=case when p_vehicle ~ '^[1-9][0-9]{0,9}(-[1-9][0-9]{0,9})?$' then split_part(p_vehicle,'-',1)::bigint else 0 end
   and (position('-' in p_vehicle)=0 or mo.id is not null)
   and case when coalesce((select true from public.listing_fitments f where f.listing_id=l.id and lower(f.make)=lower(m.name) limit 1),false)
     or coalesce((select lower(c.make)=lower(m.name) from public.cars c where c.id=l.source_car_id),false)
   then public.marketplace_match_evidence(l.id,m.name,mo.name,p_vyear,p_viewer) in ('seller_stated','source_model','year_needed') else false end))
 and ((p_ymin=0 and p_ymax=9999) or exists(select 1 from public.cars c where c.id=l.source_car_id and (c.is_public or c.owner_id=p_viewer) and (public.profile_is_visible(c.owner_id) or c.owner_id=p_viewer) and c.year between p_ymin and p_ymax))
 and (not p_fit or exists(select 1 from public.cars g where g.owner_id=(select p_viewer) and g.make is not null and g.model is not null
   and case when coalesce((select true from public.listing_fitments f where f.listing_id=l.id and lower(f.make)=lower(g.make) limit 1),false)
     or coalesce((select lower(c.make)=lower(g.make) from public.cars c where c.id=l.source_car_id),false)
   then public.marketplace_match_evidence(l.id,g.make,g.model,coalesce(g.year,0),p_viewer) in ('seller_stated','source_model') else false end))
 and (trim(p_query)='' or l.id in(select public.marketplace_search_ids(p_query)));
$function$;

-- Each case is its own statement: Postgres 17 keeps the memory of every call
-- a statement makes until the statement ends.
create function pg_temp.check_vehicle(member uuid, vehicle text, yr int, fit boolean) returns text language plpgsql as $$
declare
  a uuid[]; b uuid[]; walk uuid[]; step uuid[];
  last_id uuid; last_created timestamptz;
begin
  perform set_config('statement_timeout', '0', true);
  perform set_config('role', case when member is null then 'anon' else 'authenticated' end, true);
  perform set_config('request.jwt.claims', case when member is null then '' else json_build_object('sub', member, 'role', 'authenticated')::text end, true);
  a := array(select id from public.marketplace_browse_rows(p_vehicle => vehicle, p_vyear => yr, p_fit => fit) order by id);
  b := array(select id from pg_temp.reference_browse(p_vehicle => vehicle, p_vyear => yr, p_fit => fit) order by published_at desc, id desc);
  if a <> array(select x from unnest(b) x order by x) then
    raise exception '% year % fit %: % parts by the rows, % by the evidence', vehicle, yr, fit, cardinality(a), cardinality(b);
  end if;
  -- Newest first, 25 at a time by position, as the app pages.
  walk := '{}';
  for i in 1..4 loop
    step := array(select id from public.marketplace_page(p_vehicle => vehicle, p_vyear => yr, p_fit => fit, p_sort => 'newest',
                    p_after_created => last_created, p_after_id => last_id, p_limit => 25));
    exit when cardinality(step) = 0;
    walk := walk || step;
    last_id := step[cardinality(step)];
    select published_at into last_created from public.listings where id = last_id;
  end loop;
  perform set_config('role', 'supabase_admin', true);
  if walk <> coalesce(b[1:100], '{}') then
    raise exception '% year % fit %: the walked pages differ from the evidence, newest first', vehicle, yr, fit;
  end if;
  return format('%s parts, identical; first %s newest the same in order', cardinality(a), cardinality(walk));
end $$;

-- This script's own helpers are called while acting as other roles. A new
-- function is closed by default (architecture plan 2, item A3), so they are opened here.
grant execute on all routines in schema pg_temp to public;

select owner_id as member from public.cars group by owner_id
having count(*) between 2 and 3 and bool_or(make = 'Make1' and model = 'Model1') order by owner_id limit 1 \gset

-- -v sample=1 compares four cases only, the quickest defensible set at 2M:
-- a model nothing is listed for (added here and rolled back), the rarest
-- model with parts, a six-car garage (fit-walk.sh's member) and the
-- commonest model. Otherwise every case runs; -v from=N skips the first N
-- of the vehicle list to pick up after a stopped run.
\if :{?from}
\else
\set from 0
\endif
\if :{?sample}
insert into public.catalog_models (make_id, name) values (900039, 'Zz no parts') returning make_id || '-' || id as no_parts \gset
select format('select %L as vehicle, 0 as year, pg_temp.check_vehicle(null, %L, 0, false) as result', v, v)
from unnest(array[:'no_parts', '900039-903910']) with ordinality u(v, o) order by o \gexec
select 'six-car garage' as vehicle, pg_temp.check_vehicle(md5('fitwalk:6')::uuid, '', 0, true) as result;
select '900001-900101' as vehicle, 0 as year, pg_temp.check_vehicle(null, '900001-900101', 0, false) as result;
\else
select format('select %L as vehicle, %s as year, pg_temp.check_vehicle(null, %L, %s, false) as result', vehicle, yr, vehicle, yr)
from (values ('900012-901203', 0), ('900012-901203', 2001), ('900003', 0), ('900003', 1999),
             ('900020-902002', 2010), ('900001-900101', 2015), ('900037', 0)) with ordinality x(vehicle, yr, o)
order by o offset :from \gexec
select 'fits my garage' as vehicle, pg_temp.check_vehicle(:'member', '', 0, true) as result;
\endif
\echo == every check above passed (a difference stops the script with an error)
rollback;
