-- Which categories and part types have a part, for Home's bar to dim the
-- rest (PRD H-15). Three reads, one for each thing a member can choose:
--
--   home_shop_kinds     All parts. The same answer for everyone: a member's
--                       own parts count, so one shared copy serves all.
--   home_seller_kinds   Following: the parts of the sellers named, grouped.
--   home_car_kinds      One car: its model's fit rows, newest first, each
--                       part looked up, until every kind asked about has
--                       been seen or p_rows rows have been read.
--
-- A kind is 'category/type', or 'category/' for the category whatever the
-- type. An answer names the kinds with a part. `complete` false says the
-- walk stopped before it had read everything: a kind it does not name is
-- then not known to be empty, and the bar leaves it lit. The cap is on fit
-- rows read, not on parts that fit: where few fit the car's year, a cap on
-- parts read 64,388 rows of the commonest model at two million parts
-- (docs/performance/query-plans.md). Rows the member may not read (a private
-- car's, a suspended seller's) are dropped by row security before they are
-- counted.
--
-- The rules are marketplace_query_sql's own (20261224090000): for sale, the
-- seller not suspended, the viewer's own left out (but for the shared
-- answer), and a car's stated or source rows. All run with the caller's
-- rights, so row security decides as it does for the parts themselves.
-- Nothing is changed or stored. Each refuses a list longer than it needs,
-- since the API can be asked by anyone who may run it.
--
-- Order with the app: either. Until these exist the bar stays lit.

create function public.home_shop_kinds(p_kinds text[])
returns text[]
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $function$
declare
  kind text;
  hit boolean;
  found_kinds text[] := '{}';
begin
  if cardinality(p_kinds) > 100 then
    raise exception using errcode = '22023', message = 'At most 100 kinds at a time';
  end if;
  foreach kind in array coalesce(p_kinds, '{}') loop
    -- Written in, so each probe is planned for its own category.
    execute format('select exists (select 1 from public.listings l where l.status = ''active'' and l.category = %L%s'
      ' and l.seller_id not in (select rls_internal.suspended_profile_ids()))',
      split_part(kind, '/', 1),
      case when split_part(kind, '/', 2) = '' then '' else format(' and l.subcategory = %L', split_part(kind, '/', 2)) end) into hit;
    if hit then found_kinds := found_kinds || kind; end if;
  end loop;
  return found_kinds;
end;
$function$;

comment on function public.home_shop_kinds(text[]) is
  'Which of these kinds (''category/type'', or ''category/'') have a part for sale from a seller who is not suspended. The same answer whoever asks. For Home''s bar (20261228090000).';

revoke all on function public.home_shop_kinds(text[]) from public, anon, authenticated, service_role;
grant execute on function public.home_shop_kinds(text[]) to anon, authenticated, service_role;

create function public.home_seller_kinds(p_sellers uuid[])
returns text[]
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $function$
declare
  viewer uuid := auth.uid();
begin
  if cardinality(p_sellers) > 300 then
    raise exception using errcode = '22023', message = 'At most 300 sellers at a time';
  end if;
  return (
    with held as materialized (
      select distinct l.category, coalesce(l.subcategory, '') as subcategory
      from public.listings l
      where l.seller_id = any(p_sellers) and l.status = 'active' and l.seller_id is distinct from viewer
        and l.seller_id not in (select rls_internal.suspended_profile_ids())
    )
    select coalesce(array_agg(distinct x.kind), '{}')
    from held h cross join lateral (values (h.category || '/'), (h.category || '/' || h.subcategory)) x(kind)
  );
end;
$function$;

comment on function public.home_seller_kinds(uuid[]) is
  'The kinds (''category/type'', and ''category/'') these sellers have for sale, the caller''s own parts left out. For Home''s bar (20261228090000).';

revoke all on function public.home_seller_kinds(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.home_seller_kinds(uuid[]) to authenticated, service_role;

create function public.home_car_kinds(p_kinds text[], p_make bigint, p_model bigint, p_year integer, p_rows integer default 2000)
returns table (kinds text[], complete boolean)
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $function$
declare
  viewer uuid := auth.uid();
  most integer := least(greatest(coalesce(p_rows, 2000), 1), 10000);
  -- Each once: the walk stops when it has seen as many kinds as these.
  wanted text[] := array(select distinct k from unnest(p_kinds) k where k is not null);
  make_name text;
  model_name text;
  part record;
  kind text;
  rows_read integer := 0;
begin
  if cardinality(p_kinds) > 100 then
    raise exception using errcode = '22023', message = 'At most 100 kinds at a time';
  end if;
  kinds := '{}';
  complete := false;
  select m.name, mo.name into make_name, model_name
  from public.catalog_makes m join public.catalog_models mo on mo.make_id = m.id
  where m.id = p_make and mo.id = p_model;
  -- Names no car: nothing is known, so nothing is said to be empty.
  if model_name is null or viewer is null then return next; return; end if;

  for part in execute format(
    'select l.category, l.subcategory from (select v.listing_id, coalesce(v.seller_id <> %3$L'
    ' and v.seller_id not in (select rls_internal.suspended_profile_ids())'
    ' and case when v.via = ''stated'' then %4$s else not v.stated_also and (v.car_public or v.car_owner_id = %3$L)'
    ' and (v.car_owner_id = v.seller_id or v.car_owner_id = %3$L or v.car_owner_id not in (select rls_internal.suspended_profile_ids())) end, false) as fits'
    ' from public.listing_vehicle_fit v where v.make_key = %1$L and v.model_key = %2$L'
    ' order by v.published_at desc, v.listing_id desc limit %5$s) v'
    -- Only a part that fits is looked up; a row that does not still counts as read.
    ' left join lateral (select l.category, l.subcategory from public.listings l'
    ' where v.fits and l.id = v.listing_id and l.status = ''active'' offset 0) l on true',
    lower(make_name), lower(model_name), viewer,
    case when coalesce(p_year, 0) = 0 then 'true' else format('v.years @> %s', p_year) end, most + 1)
  loop
    rows_read := rows_read + 1;
    if rows_read > most then return next; return; end if;
    foreach kind in array array[part.category || '/', part.category || '/' || part.subcategory] loop
      if kind = any(wanted) and not kind = any(kinds) then kinds := kinds || kind; end if;
    end loop;
    exit when cardinality(kinds) = cardinality(wanted);
  end loop;
  complete := true;
  return next;
end;
$function$;

comment on function public.home_car_kinds(text[], bigint, bigint, integer, integer) is
  'Which of these kinds (''category/type'', or ''category/'') have a part that fits this make, model and year, the caller''s own left out, from at most p_rows of the model''s newest fit rows. complete false: not all were read, so a kind not named may have a part. For Home''s bar (20261228090000).';

revoke all on function public.home_car_kinds(text[], bigint, bigint, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.home_car_kinds(text[], bigint, bigint, integer, integer) to authenticated, service_role;
