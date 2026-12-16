-- The Marketplace's read can ask for one kind of fit and leave a seller's
-- parts out (Tuner build 5.2a, for Home's wall: PRD H-16, H-9).
--
-- Home's wall shows a member's cars' parts in tiers, newest first in each:
-- parts whose seller states they fit, then parts off the same model, then
-- everything else. It never shows the member their own parts. Today the
-- read can't tell the first two apart, so Home reads a car's parts and
-- sorts them itself, one read per car, and asks for spare rows to cover the
-- member's own parts it then drops. Two new arguments do both in the read:
--
--   p_fit_via     '' (the default) any fit row, exactly as before;
--                 'stated' only the seller's own fitment for the car;
--                 'source' only the car the part came off, where the seller
--                 stated nothing for that make and model (never a fit:
--                 the card says "same model, check it fits").
--                 Anything else is an error. It applies where a fit row is
--                 read: a chosen vehicle (p_vehicle) or "fits my garage"
--                 (p_fit). Without either it changes nothing.
--   p_not_seller  this seller's parts are left out. Null (the default)
--                 leaves nobody out.
--
-- With both left at their defaults the query each function writes is the
-- same text as before, byte for byte, so every existing caller gets the same
-- parts in the same order.
--
-- marketplace_query_sql writes the query; marketplace_page and
-- marketplace_count run it. All three gain the two arguments, last and with
-- defaults. A new argument list is a new function in Postgres, and two
-- functions of one name with defaults make a call by name ambiguous, so the
-- old ones are dropped and the new ones created in this one transaction,
-- each given exactly the access its old one had (copied from the catalogue,
-- not retyped). They stay SECURITY INVOKER: row security applies as the
-- caller.
--
-- The running app across the change: it calls marketplace_page and
-- marketplace_count by name with the old arguments, which the new functions
-- accept unchanged, so its pages read the same before, during and after.
-- Nothing waits while it runs: until the commit, a call still sees the old
-- functions and runs them; after it, a call runs the new ones, a prepared
-- statement included. Looking a function up takes no lock, so a call that
-- looks it up just before the commit and starts it just after could in
-- principle fail once ("cache lookup failed"); that window is microseconds
-- wide. On a disposable database, 108,964 calls from 8 to 16 connections
-- made while this file ran, in one transaction, seven times (110 to 190 ms
-- each), and none failed. PostgREST reloads its schema cache on the DDL; until it
-- has, it still knows the old argument list, which the old app is what
-- sends. An app that sends p_fit_via or p_not_seller must go out after this
-- file is applied, not before. No row is changed.

-- The old functions' access, kept to give the new ones the same. A plain
-- temporary table: the runner applies a file in one transaction, the
-- disposable and CI databases one statement at a time, and "on commit drop"
-- would lose it after this statement there. It is not dropped at the end:
-- it goes with the connection, and the migration runner rightly refuses a
-- file that drops a table on a database that holds data.
create temporary table marketplace_old_acl as
  select p.proname::text as fn, a.grantee, a.privilege_type
  from pg_proc p
  cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where p.pronamespace = 'public'::regnamespace
    and p.proname in ('marketplace_query_sql', 'marketplace_page', 'marketplace_count')
    and a.grantee <> p.proowner;

do $$
begin
  if (select count(distinct fn) from marketplace_old_acl) <> 3 then
    raise exception 'expected access entries for all three marketplace functions';
  end if;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace
      and proname in ('marketplace_query_sql', 'marketplace_page', 'marketplace_count')) <> 3 then
    raise exception 'expected exactly one of each marketplace function before the change';
  end if;
end $$;

drop function public.marketplace_count(text, text, text, text, text, text, integer, integer, text, integer, integer, integer, boolean, integer, uuid[]);
drop function public.marketplace_page(text, text, text, text, text, text, integer, integer, text, integer, integer, integer, boolean, text, timestamp with time zone, integer, uuid, boolean, integer, integer, uuid[]);
drop function public.marketplace_query_sql(text, text, text, text, text, text, text, integer, integer, text, integer, integer, integer, boolean, text, timestamp with time zone, integer, uuid, boolean, integer, integer, integer, uuid[]);

create function public.marketplace_query_sql(p_mode text, p_query text, p_category text, p_subcategory text, p_condition text, p_brand text, p_location text, p_min_cents integer, p_max_cents integer, p_vehicle text, p_vyear integer, p_ymin integer, p_ymax integer, p_fit boolean, p_sort text, p_after_created timestamp with time zone, p_after_price integer, p_after_id uuid, p_before boolean, p_offset integer, p_limit integer, p_cap integer, p_ids uuid[] DEFAULT NULL::uuid[], p_fit_via text DEFAULT ''::text, p_not_seller uuid DEFAULT NULL::uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  viewer uuid := auth.uid();
  sort text := case when p_sort in ('price_asc', 'price_desc') then p_sort else 'newest' end;
  lim integer := least(greatest(coalesce(p_limit, 25), 1), 101);
  skip integer := greatest(coalesce(p_offset, 0), 0);
  cap integer := least(greatest(coalesce(p_cap, 10001), 1), 100001);
  -- " or <column> = <viewer>", for the rules that let a member see their own.
  own text := case when viewer is null then '' else format(' or {col} = %L', viewer) end;
  make_name text;
  model_name text;
  filters text;
  fit_rule text;
  keyset text := '';
  order_by text;
  ascending boolean;
  garage record;
  arms text[] := '{}';
  slices text[] := '{}';
  arm text;
  body text;
  base_filters text;
  -- The ids a typed search matched, as a subquery (Postgres' capped search).
  searched text;
  -- The same seller rule, on listing_vehicle_fit's own copy of the seller.
  fit_seller text;
  -- Which kind of fit row counts (20261216100000): '' either, as before;
  -- 'stated' only the seller's own fitment; 'source' only the car the part
  -- came off, where the seller stated nothing for that make and model.
  via text := coalesce(p_fit_via, '');
  -- A source-car row's rule, the same in every case.
  source_rule text;
  -- " and <column> <> <seller>": a seller whose parts are left out.
  not_seller text := case when p_not_seller is null then '' else format(' and {col} <> %L', p_not_seller) end;
begin
  if via not in ('', 'stated', 'source') then
    raise exception using errcode = '22023', message = format('p_fit_via is '''', stated or source, not %L', p_fit_via);
  end if;

  -- Skipping is for old ?page=N links; past 10,000 parts it would be a slow
  -- read of everything before, so there is no page there (the app offers
  -- page one). Positions have no such limit.
  if coalesce(p_offset, 0) > 10000 then return null; end if;

  -- The browse function's rules: for sale, seller not suspended (or the
  -- viewer), plus whatever the shopper chose. Every value is quoted in.
  filters := ' and l.status = ''active'' and (l.seller_id not in (select rls_internal.suspended_profile_ids())'
    || replace(own, '{col}', 'l.seller_id') || ')' || replace(not_seller, '{col}', 'l.seller_id');
  base_filters := filters;
  if coalesce(p_category, '') <> '' then filters := filters || format(' and l.category = %L', p_category); end if;
  if coalesce(p_subcategory, '') <> '' then filters := filters || format(' and l.subcategory = %L', p_subcategory); end if;
  if coalesce(p_condition, '') <> '' then filters := filters || format(' and l.condition = %L', p_condition); end if;
  -- The whole brand, whatever its case. The app's rule was ILIKE with the
  -- wildcards escaped; on a UTF-8 database ILIKE lower-cases both sides and
  -- compares, so brand_key = lower(the brand) is the same test — one the
  -- planner can estimate and, under row security, answer from
  -- listings_active_brand_published_idx (ILIKE and lower() can't use an index there).
  if coalesce(p_brand, '') <> '' then
    filters := filters || format(' and l.brand_key = %L', lower(p_brand));
  end if;
  if coalesce(p_location, '') <> '' then
    filters := filters || format(' and l.location ilike %L', '%' || regexp_replace(p_location, '([\\%_])', '\\\1', 'g') || '%');
  end if;
  if p_min_cents is not null then filters := filters || format(' and l.price_cents >= %s', p_min_cents); end if;
  if p_max_cents is not null then filters := filters || format(' and l.price_cents <= %s', p_max_cents); end if;
  if not (coalesce(p_ymin, 0) = 0 and coalesce(p_ymax, 9999) = 9999) then
    filters := filters || format(
      ' and exists (select 1 from public.cars c where c.id = l.source_car_id and (c.is_public%s)'
      ' and (c.owner_id not in (select rls_internal.suspended_profile_ids())%s) and c.year between %s and %s)',
      replace(own, '{col}', 'c.owner_id'), replace(own, '{col}', 'c.owner_id'), coalesce(p_ymin, 0), coalesce(p_ymax, 9999));
  end if;
  -- A page the search engine found: those ids, still passing every rule.
  -- Otherwise a typed search is Postgres' own, capped at the newest 1,001
  -- matches among what the filters allow (marketplace_search_capped_ids).
  if p_ids is not null then
    filters := filters || format(' and l.id = any(%L::uuid[])', p_ids);
  elsif coalesce(trim(p_query), '') <> '' then
    searched := format('(select x.id from public.marketplace_search_capped_ids(%L, %L, %L, %L, %L, %L, %s, %s) x(id))',
      p_query, coalesce(p_category, ''), coalesce(p_subcategory, ''), coalesce(p_condition, ''), coalesce(p_brand, ''),
      coalesce(p_location, ''), coalesce(p_min_cents::text, 'null'), coalesce(p_max_cents::text, 'null'));
    -- A plain search reads from the matched ids (below); a search with a
    -- vehicle or a garage tests each candidate against them.
    if coalesce(p_vehicle, '') <> '' or p_fit then
      filters := filters || ' and l.id in ' || searched;
    end if;
  end if;

  -- How a stated or source-car row decides a match (20261011100000).
  -- {years} is the stated rows' year test.
  fit_seller := ' and (v.seller_id not in (select rls_internal.suspended_profile_ids())' || replace(own, '{col}', 'v.seller_id') || ')'
    || replace(not_seller, '{col}', 'v.seller_id');
  source_rule := 'not v.stated_also and (v.car_public'
    || replace(own, '{col}', 'v.car_owner_id') || ') and (v.car_owner_id = v.seller_id'
    || replace(own, '{col}', 'v.car_owner_id') || ' or v.car_owner_id not in (select rls_internal.suspended_profile_ids()))';
  fit_rule := case via
    when 'stated' then 'v.via = ''stated'' and {years}'
    when 'source' then 'v.via = ''car'' and ' || source_rule
    else 'case when v.via = ''stated'' then {years} else ' || source_rule || ' end' end;

  if coalesce(p_vehicle, '') <> '' then
    select m.name, mo.name into make_name, model_name
    from public.catalog_makes m
    left join public.catalog_models mo on mo.make_id = m.id
      and mo.id = case when p_vehicle ~ '^[1-9][0-9]{0,9}-[1-9][0-9]{0,9}$' then split_part(p_vehicle, '-', 2)::bigint else 0 end
    where m.id = case when p_vehicle ~ '^[1-9][0-9]{0,9}(-[1-9][0-9]{0,9})?$' then split_part(p_vehicle, '-', 1)::bigint else 0 end
      and (position('-' in p_vehicle) = 0 or mo.id is not null);
    if make_name is null then return null; end if; -- names no vehicle: nothing matches
  end if;

  -- "Fits my garage": one test per distinct garage car.
  if p_fit then
    for garage in
      select distinct lower(g.make) as make_key, lower(g.model) as model_key, coalesce(g.year, 0) as yr
      from public.cars g
      where g.owner_id = viewer and g.make is not null and g.model is not null
      order by 1, 2, 3
    loop
      arms := arms || (format('v.make_key = %L and v.model_key = %L and ', garage.make_key, garage.model_key)
        || replace(fit_rule, '{years}', case when garage.yr = 0 then 'v.all_years' else format('v.years @> %s', garage.yr) end));
    end loop;
    if cardinality(arms) = 0 then return null; end if; -- no garage: nothing fits
  end if;

  -- Order and keyset position, written over {t}.{id}: whichever table
  -- drives the read. Paging backwards reads the other way. Newest is by
  -- when a part first went on sale (published_at, 20261107153200), so
  -- p_after_created is the position part's published_at.
  if sort = 'newest' then
    ascending := coalesce(p_before, false);
    order_by := case when ascending then '{t}.published_at asc, {t}.{id} asc' else '{t}.published_at desc, {t}.{id} desc' end;
    if p_after_created is not null and p_after_id is not null then
      keyset := format(' and ({t}.published_at, {t}.{id}) %s (%L::timestamptz, %L::uuid)',
        case when ascending then '>' else '<' end, p_after_created, p_after_id);
    end if;
  else
    ascending := (sort = 'price_asc') <> coalesce(p_before, false);
    order_by := case when ascending then '{t}.price_cents asc, {t}.{id} asc' else '{t}.price_cents desc, {t}.{id} desc' end;
    if p_after_price is not null and p_after_id is not null then
      keyset := format(' and ({t}.price_cents, {t}.{id}) %s (%s, %L::uuid)',
        case when ascending then '>' else '<' end, p_after_price, p_after_id);
    end if;
  end if;

  if p_ids is not null then
    -- The engine's page: at most a page of ids, so the rules are tests on
    -- those rows, and the engine's order stands.
    body := 'from public.listings l where true' || filters;
    if make_name is not null then
      body := body || format(' and exists (select 1 from public.listing_vehicle_fit v where v.listing_id = l.id'
        ' and v.make_key = %L and v.model_key = %L and ', lower(make_name), coalesce(lower(model_name), ''))
        || replace(fit_rule, '{years}', case when coalesce(p_vyear, 0) = 0 then 'true' else format('v.years @> %s', p_vyear) end) || ')';
    end if;
    if p_fit then
      body := body || ' and exists (select 1 from public.listing_vehicle_fit v where v.listing_id = l.id and (('
        || array_to_string(arms, ') or (') || ')))';
    end if;
    if p_mode = 'count' then
      return format('select count(*)::integer from (select 1 %s limit %s) counted', body, cap);
    end if;
    return format('select l.* %s order by array_position(%L::uuid[], l.id) limit %s', body, p_ids, lim);
  end if;

  if make_name is not null then
    -- Driven by the chosen vehicle's rows, in index order.
    body := format('from public.listing_vehicle_fit v join public.listings l on l.id = v.listing_id'
      ' where v.make_key = %L and v.model_key = %L and ', lower(make_name), coalesce(lower(model_name), ''))
      || replace(fit_rule, '{years}', case when coalesce(p_vyear, 0) = 0 then 'true' else format('v.years @> %s', p_vyear) end)
      || filters;
    if p_fit then
      body := body || ' and exists (select 1 from public.listing_vehicle_fit v where v.listing_id = l.id and (('
        || array_to_string(arms, ') or (') || ')))';
    end if;
    if p_mode = 'count' then
      -- Each row checks its own part by key, so the count stops at the cap;
      -- as a join the planner read every row for the vehicle, then every
      -- part for sale (3-21 s at 2M for the commonest car).
      -- With nothing but the vehicle chosen, the rows answer alone: a row
      -- exists only for a part for sale, and carries its seller.
      return format('select count(*)::integer from (select 1 from public.listing_vehicle_fit v'
        ' where v.make_key = %L and v.model_key = %L and %s%s limit %s) counted',
        lower(make_name), coalesce(lower(model_name), ''),
        replace(fit_rule, '{years}', case when coalesce(p_vyear, 0) = 0 then 'true' else format('v.years @> %s', p_vyear) end),
        case when filters = base_filters and not p_fit then fit_seller
             else ' and coalesce((select true from public.listings l where l.id = v.listing_id' || filters
                  || case when p_fit then ' and exists (select 1 from public.listing_vehicle_fit v where v.listing_id = l.id and (('
                                          || array_to_string(arms, ') or (') || ')))' else '' end
                  || '), false)' end,
        cap);
    end if;
    return format('select l.* %s%s order by %s limit %s offset %s', body,
      replace(replace(keyset, '{t}', 'v'), '{id}', 'listing_id'),
      replace(replace(order_by, '{t}', 'v'), '{id}', 'listing_id'), lim, skip);
  end if;

  if p_fit then
    -- One ordered slice per garage car, each as long as the page; the page
    -- is the best of them. A part fitting two cars is one part.
    foreach arm in array arms loop
      slices := slices || case when p_mode = 'count' then
        -- Counting: each row checks its own part by key (see the vehicle count).
        format('(select v.listing_id from public.listing_vehicle_fit v where %s%s limit %s)',
          arm, case when filters = base_filters then fit_seller
                    else ' and coalesce((select true from public.listings l where l.id = v.listing_id' || filters || '), false)' end, cap)
      else
        format('(select v.listing_id from public.listing_vehicle_fit v join public.listings l on l.id = v.listing_id where %s%s%s order by %s limit %s)',
          arm, filters, replace(replace(keyset, '{t}', 'v'), '{id}', 'listing_id'),
          replace(replace(order_by, '{t}', 'v'), '{id}', 'listing_id'), lim + skip)
      end;
    end loop;
    if p_mode = 'count' then
      return format('select count(*)::integer from (select distinct listing_id from (%s) s limit %s) counted',
        array_to_string(slices, ' union all '), cap);
    end if;
    return format('select l.* from public.listings l where l.id in (select listing_id from (%s) s)%s order by %s limit %s offset %s',
      array_to_string(slices, ' union all '), filters, replace(replace(order_by, '{t}', 'l'), '{id}', 'id'), lim, skip);
  end if;

  -- A plain browse or a filter: the listings indexes. A search: its matched
  -- ids (at most 1,001), each read by key — walking parts in order looking
  -- for them read deep into the catalogue for a word that matches few.
  if p_mode = 'count' then
    return format('select count(*)::integer from (select 1 from %s where true%s limit %s) counted',
      coalesce(searched || ' s join public.listings l on l.id = s.id', 'public.listings l'), filters, cap);
  end if;
  return format('select l.* from %s where true%s%s order by %s limit %s offset %s',
    coalesce(searched || ' s join public.listings l on l.id = s.id', 'public.listings l'),
    filters, replace(replace(keyset, '{t}', 'l'), '{id}', 'id'), replace(replace(order_by, '{t}', 'l'), '{id}', 'id'), lim, skip);
end;
$function$;

create function public.marketplace_page(p_query text DEFAULT ''::text, p_category text DEFAULT ''::text, p_subcategory text DEFAULT ''::text, p_condition text DEFAULT ''::text, p_brand text DEFAULT ''::text, p_location text DEFAULT ''::text, p_min_cents integer DEFAULT NULL::integer, p_max_cents integer DEFAULT NULL::integer, p_vehicle text DEFAULT ''::text, p_vyear integer DEFAULT 0, p_ymin integer DEFAULT 0, p_ymax integer DEFAULT 9999, p_fit boolean DEFAULT false, p_sort text DEFAULT 'newest'::text, p_after_created timestamp with time zone DEFAULT NULL::timestamp with time zone, p_after_price integer DEFAULT NULL::integer, p_after_id uuid DEFAULT NULL::uuid, p_before boolean DEFAULT false, p_offset integer DEFAULT 0, p_limit integer DEFAULT 25, p_ids uuid[] DEFAULT NULL::uuid[], p_fit_via text DEFAULT ''::text, p_not_seller uuid DEFAULT NULL::uuid) RETURNS SETOF public.listings
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  sql text := public.marketplace_query_sql('page', p_query, p_category, p_subcategory, p_condition, p_brand, p_location,
    p_min_cents, p_max_cents, p_vehicle, p_vyear, p_ymin, p_ymax, p_fit,
    p_sort, p_after_created, p_after_price, p_after_id, p_before, p_offset, p_limit, null, p_ids, p_fit_via, p_not_seller);
begin
  if sql is not null then
    return query execute sql;
  end if;
end;
$$;

create function public.marketplace_count(p_query text DEFAULT ''::text, p_category text DEFAULT ''::text, p_subcategory text DEFAULT ''::text, p_condition text DEFAULT ''::text, p_brand text DEFAULT ''::text, p_location text DEFAULT ''::text, p_min_cents integer DEFAULT NULL::integer, p_max_cents integer DEFAULT NULL::integer, p_vehicle text DEFAULT ''::text, p_vyear integer DEFAULT 0, p_ymin integer DEFAULT 0, p_ymax integer DEFAULT 9999, p_fit boolean DEFAULT false, p_cap integer DEFAULT 10001, p_ids uuid[] DEFAULT NULL::uuid[], p_fit_via text DEFAULT ''::text, p_not_seller uuid DEFAULT NULL::uuid) RETURNS integer
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  sql text := public.marketplace_query_sql('count', p_query, p_category, p_subcategory, p_condition, p_brand, p_location,
    p_min_cents, p_max_cents, p_vehicle, p_vyear, p_ymin, p_ymax, p_fit,
    'newest', null, null, null, false, 0, 1, p_cap, p_ids, p_fit_via, p_not_seller);
  total integer;
begin
  if sql is null then return 0; end if;
  execute sql into total;
  return total;
end;
$$;

-- Exactly the old access: first nothing (a new function may be open to
-- PUBLIC, or to roles by default privileges), then what the old one had.
do $$
declare
  fname text;
  sig regprocedure;
  r record;
begin
  foreach fname in array array['marketplace_query_sql', 'marketplace_page', 'marketplace_count'] loop
    select p.oid::regprocedure into strict sig from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = fname;
    execute format('revoke all on function %s from public', sig);
    for r in
      select distinct a.grantee from pg_proc p
      cross join lateral aclexplode(p.proacl) a
      where p.oid = sig and a.grantee <> p.proowner and a.grantee <> 0
    loop
      execute format('revoke all on function %s from %I', sig, pg_get_userbyid(r.grantee));
    end loop;
    for r in select o.grantee from marketplace_old_acl o where o.fn = fname and o.privilege_type = 'EXECUTE' loop
      execute format('grant execute on function %s to %s', sig,
        case when r.grantee = 0 then 'public' else quote_ident(pg_get_userbyid(r.grantee)) end);
    end loop;
  end loop;
end $$;

-- The same access as before, and one function of each name.
do $$
declare
  missing int;
  extra int;
begin
  select count(*) into missing from marketplace_old_acl o
  where o.privilege_type = 'EXECUTE' and not exists (
    select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    where p.pronamespace = 'public'::regnamespace and p.proname = o.fn and a.grantee = o.grantee and a.privilege_type = 'EXECUTE');
  select count(*) into extra from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where p.pronamespace = 'public'::regnamespace
    and p.proname in ('marketplace_query_sql', 'marketplace_page', 'marketplace_count')
    and a.grantee <> p.proowner
    and not exists (select 1 from marketplace_old_acl o where o.fn = p.proname and o.grantee = a.grantee and o.privilege_type = a.privilege_type);
  if missing <> 0 or extra <> 0 then
    raise exception 'marketplace functions'' access changed: % missing, % extra', missing, extra;
  end if;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace
      and proname in ('marketplace_query_sql', 'marketplace_page', 'marketplace_count')) <> 3 then
    raise exception 'expected exactly one of each marketplace function after the change';
  end if;
end $$;
