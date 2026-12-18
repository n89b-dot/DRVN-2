-- "Fits my garage" and one vehicle, newest first, walk the fit index
-- (docs/plans/2026-12-home-narrows-in-place.md, step 1b).
--
-- At two million parts these two reads were slow because of their plan
-- (docs/performance/query-plans.md): for each garage car Postgres took
-- every fit row of the make and model (157,354 for the commonest), filtered
-- them to the year, looked each part up and sorted to keep a page. Six
-- popular cars took about a second; thirty or more timed out.
--
-- Now, when the page is newest first and nothing else is chosen (no
-- category, brand, price, years, search or engine ids), each make and model
-- is walked newest first on listing_vehicle_fit_newest_idx from the
-- position. The years and kind of fit are checked on the index row, the part
-- by key as it comes, and the walk stops at the page. A garage's cars of one
-- model are walked once, with all their years. The page is the best of the
-- walks, exactly as it was the best of one slice per car.
--
-- The same parts come back in the same order: the same rules (the kind of
-- fit, private and suspended owners' cars, suspended sellers, the viewer's
-- own, p_not_seller), the same tie-break and position, the same empty
-- answer for no garage. Price order, counts, a vehicle with the garage, and
-- any other filter are read as before. Only marketplace_query_sql's body
-- changes: CREATE OR REPLACE keeps its arguments, owner, access, SECURITY
-- INVOKER and search path. No row is changed.
--
-- Order with the app: either. The app sends the same requests.

create or replace function public.marketplace_query_sql(p_mode text, p_query text, p_category text, p_subcategory text, p_condition text, p_brand text, p_location text, p_min_cents integer, p_max_cents integer, p_vehicle text, p_vyear integer, p_ymin integer, p_ymax integer, p_fit boolean, p_sort text, p_after_created timestamp with time zone, p_after_price integer, p_after_id uuid, p_before boolean, p_offset integer, p_limit integer, p_cap integer, p_ids uuid[] DEFAULT NULL::uuid[], p_fit_via text DEFAULT ''::text, p_not_seller uuid DEFAULT NULL::uuid)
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
  -- A newest-first page of one vehicle, or of the garage, with no other
  -- filter (20261224090000): walked in the fit index, model by model.
  walk boolean;
  -- The garage for that walk: one row per make and model, with its years.
  models text;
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

  -- The walk (20261224090000): a page, newest first, of one vehicle or of
  -- the garage (not both), with nothing else chosen. Everything else is read
  -- as before.
  walk := p_mode = 'page' and p_ids is null and sort = 'newest' and filters = base_filters
    and ((make_name is not null and not coalesce(p_fit, false)) or (make_name is null and coalesce(p_fit, false)));

  -- "Fits my garage" walked: each make and model once, with the years of
  -- its cars and whether any has no year.
  if p_fit and walk then
    select string_agg(format('(%L, %L, %s, %L::integer[])', make_key, model_key, unknown::text, yrs), ', ' order by make_key, model_key)
    into models
    from (
      select lower(g.make) as make_key, lower(g.model) as model_key,
             bool_or(coalesce(g.year, 0) = 0) as unknown,
             coalesce(array_agg(distinct g.year) filter (where coalesce(g.year, 0) <> 0), '{}') as yrs
      from public.cars g
      where g.owner_id = viewer and g.make is not null and g.model is not null
      group by 1, 2
    ) garage_models;
    if models is null then return null; end if; -- no garage: nothing fits
  end if;

  -- "Fits my garage": one test per distinct garage car.
  if p_fit and not walk then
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

  if walk then
    -- Each make and model's fit rows, newest first on
    -- listing_vehicle_fit_newest_idx from the position, its years and kind
    -- of fit checked on the index row and its part checked by key as it
    -- comes, stopping at the page (and what it skips).
    --   The inner query orders the model's rows; OFFSET 0 keeps it whole, so
    --   the rule and the part's check are tested on its rows in that order,
    --   never merged into a join that reads every row of the model.
    --   The level above takes the first rows that pass with LIMIT and no
    --   ORDER BY of its own. Postgres tells a subquery how many rows are
    --   wanted only when the level above has no ORDER BY; with one, the
    --   inner query was planned to return every row and, for a model of
    --   some 37,000 rows, read them all and sorted them (measured at 2M
    --   parts, docs/performance/query-plans.md). The rows come up in the
    --   inner query's order: nothing between it and the LIMIT reorders.
    -- A part has at most one row a rule passes per make and model (the key
    -- is part, make, model and kind, and a source-car row counts only where
    -- nothing is stated), so no walk is cut short by repeats.
    body := 'select x.listing_id, x.published_at from (select v.listing_id, v.published_at from (select v.listing_id,'
      || ' v.published_at, v.via, v.years, v.all_years, v.stated_also, v.car_public, v.car_owner_id, v.seller_id'
      || ' from public.listing_vehicle_fit v where v.make_key = g.make_key and v.model_key = g.model_key'
      || replace(replace(keyset, '{t}', 'v'), '{id}', 'listing_id')
      || ' order by ' || replace(replace(order_by, '{t}', 'v'), '{id}', 'listing_id') || ' offset 0) v where {rule}'
      || ' and coalesce((select true from public.listings l where l.id = v.listing_id' || filters || '), false)'
      || ' limit ' || (lim + skip) || ') x';
    if p_fit then
      -- The garage: the best of the models' walks, as the arms were.
      return format('select l.* from public.listings l where l.id in (select w.listing_id from (values %s) g(make_key, model_key, unknown, yrs)'
        ' cross join lateral (%s) w)%s order by %s limit %s offset %s',
        models,
        replace(body, '{rule}', '(' || replace(fit_rule, '{years}', '(g.unknown and v.all_years or v.years @> any(g.yrs))') || ')'),
        filters, replace(replace(order_by, '{t}', 'l'), '{id}', 'id'), lim, skip);
    end if;
    -- One vehicle: its walk is the page, in the fit rows' order as before.
    return format('select l.* from (select %L::text as make_key, %L::text as model_key) g cross join lateral (%s) w'
      ' join public.listings l on l.id = w.listing_id order by %s limit %s offset %s',
      lower(make_name), coalesce(lower(model_name), ''),
      replace(body, '{rule}', '(' || replace(fit_rule, '{years}',
        case when coalesce(p_vyear, 0) = 0 then 'true' else format('v.years @> %s', p_vyear) end) || ')'),
      replace(replace(order_by, '{t}', 'w'), '{id}', 'listing_id'), lim, skip);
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
