-- "Fits my garage" and one vehicle, newest first, walk the fit index
-- (migration 20261224090000). Transactional; disposable local database only.
--
-- Holds: every page the walk answers is the page the old reads gave, the
-- same parts in the same order. The old read is the same request with a
-- price ceiling no part can pass over (2147483647, the largest integer),
-- which keeps the request off the walk and on the slices it used before.
-- Checked across the kind of fit, the viewer, a seller left out, the page
-- size around the 13th row, skipping, walking by position both ways, and
-- the cases the walk was first only checked by hand: a private source car
-- (counted for its owner only), a suspended seller and a suspended car
-- owner, a car typed by hand with no catalogue ids, a car with no year,
-- several cars of one model (one in another case of letters), and a garage
-- of more than 100 cars. Also: the walk is taken where it should be and not
-- elsewhere, and no garage is still nothing.
begin;

create function pg_temp.page(f jsonb) returns uuid[] language sql as $$
  select coalesce(array_agg(id), '{}') from public.marketplace_page(
    p_vehicle => coalesce(f->>'vehicle', ''), p_vyear => coalesce((f->>'vyear')::int, 0),
    p_fit => coalesce((f->>'fit')::boolean, false), p_sort => coalesce(f->>'sort', 'newest'),
    p_max_cents => (f->>'max')::int, p_limit => coalesce((f->>'limit')::int, 25), p_offset => coalesce((f->>'offset')::int, 0),
    p_after_created => (select published_at from public.listings where id = (f->>'after')::uuid),
    p_after_id => (f->>'after')::uuid, p_before => coalesce((f->>'before')::boolean, false),
    p_fit_via => coalesce(f->>'via', ''), p_not_seller => (f->>'not_seller')::uuid)
$$;

-- The same request read the old way.
create function pg_temp.old_page(f jsonb) returns uuid[] language sql as $$
  select pg_temp.page(f || '{"max":2147483647}')
$$;

create function pg_temp.query(f jsonb) returns text language sql as $$
  select public.marketplace_query_sql('page', '', '', '', '', '', '', (f->>'max')::int, null,
    coalesce(f->>'vehicle', ''), coalesce((f->>'vyear')::int, 0), 0, 9999, coalesce((f->>'fit')::boolean, false),
    coalesce(f->>'sort', 'newest'), null, null, null, false, 0, 13, null, null, coalesce(f->>'via', ''), null)
$$;

-- This guard's own helpers are called while acting as other roles. A new
-- function is closed by default (architecture plan 2, item A3), so they are opened here.
grant execute on all routines in schema pg_temp to public;

do $$
declare
  s_one uuid := gen_random_uuid();      -- a seller
  s_susp uuid := gen_random_uuid();     -- a seller who is suspended
  o_susp uuid := gen_random_uuid();     -- a car owner who is suspended
  m_big uuid := gen_random_uuid();      -- a member with 106 cars
  m_priv uuid := gen_random_uuid();     -- a member who owns a private source car
  mk bigint; mo_a bigint; mo_b bigint;
  c_one_a uuid := gen_random_uuid(); c_priv_a uuid := gen_random_uuid(); c_susp_a uuid := gen_random_uuid();
  c_susp_b uuid := gen_random_uuid(); c_hand uuid := gen_random_uuid(); c_big_a uuid := gen_random_uuid();
  stamp timestamptz := now() - interval '1 day';
  r record;
  who uuid;
  via text;
  ns text;
  f jsonb;
  base jsonb;
  bases jsonb[];
  want uuid[]; got uuid[]; walked uuid[]; step uuid[];
  lim int; skip int;
  checks int := 0;
begin
  insert into auth.users(id, email) values
    (s_one, 'fitwalk-one@drvn.test'), (s_susp, 'fitwalk-susp@drvn.test'), (o_susp, 'fitwalk-osusp@drvn.test'),
    (m_big, 'fitwalk-big@drvn.test'), (m_priv, 'fitwalk-priv@drvn.test');
  insert into public.profiles(id, username) values
    (s_one, 'fitwalk_one'), (s_susp, 'fitwalk_susp'), (o_susp, 'fitwalk_osusp'), (m_big, 'fitwalk_big'), (m_priv, 'fitwalk_priv')
    on conflict (id) do update set username = excluded.username;
  insert into public.catalog_makes(name) values ('Zzwmake') returning id into mk;
  insert into public.catalog_models(make_id, name) values (mk, 'Zzwa') returning id into mo_a;
  insert into public.catalog_models(make_id, name) values (mk, 'Zzwb') returning id into mo_b;

  -- Source cars: the seller's own; a private one (its owner is m_priv); one
  -- whose owner is suspended; the suspended seller's; one typed by hand, a
  -- make and model the catalogue doesn't have; and m_big's own.
  insert into public.cars(id, owner_id, slug, make, model, year, is_public) values
    (c_one_a,  s_one,  'fitwalk-one-a',  'Zzwmake', 'Zzwa', 2016, true),
    (c_priv_a, m_priv, 'fitwalk-priv-a', 'Zzwmake', 'Zzwa', 2016, false),
    (c_susp_a, o_susp, 'fitwalk-susp-a', 'Zzwmake', 'Zzwa', 2017, true),
    (c_susp_b, s_susp, 'fitwalk-susp-b', 'Zzwmake', 'Zzwb', 2001, true),
    (c_hand,   s_one,  'fitwalk-hand',   'Zzwhand', 'Hand One', 2005, true),
    (c_big_a,  m_big,  'fitwalk-big-a',  'Zzwmake', 'Zzwa', 2015, true);

  -- m_big's garage: three Zzwa (2015, 2018, no year), one more in other
  -- letters (2016), a Zzwb 2001, the hand-typed car, and 100 more models.
  insert into public.cars(owner_id, slug, make, model, year, is_public) values
    (m_big, 'fitwalk-big-a18', 'Zzwmake', 'Zzwa', 2018, true),
    (m_big, 'fitwalk-big-a0',  'Zzwmake', 'Zzwa', null, false),
    (m_big, 'fitwalk-big-a16', 'ZZWMAKE', 'zzwa', 2016, true),
    (m_big, 'fitwalk-big-b',   'Zzwmake', 'Zzwb', 2001, true),
    (m_big, 'fitwalk-big-hand', 'zzwhand', 'hand one', 2005, true);
  insert into public.cars(owner_id, slug, make, model, year, is_public)
  select m_big, 'fitwalk-big-f' || k, 'Zzwmake', 'Filler ' || k, case when k % 3 = 0 then null else 1999 + k % 20 end, true
  from generate_series(1, 100) k;
  -- m_priv's garage: one Zzwa 2016.
  insert into public.cars(owner_id, slug, make, model, year, is_public) values
    (m_priv, 'fitwalk-priv-g', 'Zzwmake', 'Zzwa', 2016, true);

  -- 160 parts, two to a time (ties on when they went on sale), from four
  -- sellers, off the cars above or none, stating fits or not.
  insert into public.listings(seller_id, source_car_id, title, category, condition, price_cents, currency, status, brand, created_at)
  select case when n % 11 = 0 then s_susp when n % 13 = 0 then m_big when n % 17 = 0 then m_priv else s_one end,
         case n % 9 when 0 then c_one_a when 1 then c_priv_a when 2 then c_susp_a when 3 then c_susp_b
                    when 4 then c_hand when 5 then c_big_a else null end,
         'zzfw_' || lpad(n::text, 3, '0'), 'engine', 'used', 1000 + n, 'USD', 'active', 'Zzfwbrand',
         stamp - (n / 2) * interval '1 minute'
  from generate_series(1, 160) n;
  -- Stated fits: Zzwa in several year spans (some two spans on one part),
  -- all years, Zzwb, the hand-typed model, and two of the 100 others.
  insert into public.listing_fitments(listing_id, make, model, year_start, year_end)
  select l.id, x.make, x.model, x.ys, x.ye
  from public.listings l
  cross join lateral (values
    (case when right(l.title, 3)::int % 4 = 0 then 'Zzwmake' end, 'Zzwa', 2014, 2016),
    (case when right(l.title, 3)::int % 4 = 1 then 'Zzwmake' end, 'Zzwa', 2017, 2019),
    (case when right(l.title, 3)::int % 8 = 1 then 'Zzwmake' end, 'Zzwa', 2010, 2011),
    (case when right(l.title, 3)::int % 7 = 2 then 'Zzwmake' end, 'Zzwa', null, null),
    (case when right(l.title, 3)::int % 5 = 3 then 'Zzwmake' end, 'Zzwb', 1999, 2002),
    (case when right(l.title, 3)::int % 6 = 4 then 'Zzwhand' end, 'Hand One', null, null),
    (case when right(l.title, 3)::int % 10 = 5 then 'Zzwmake' end, 'Filler 9', null, null),
    (case when right(l.title, 3)::int % 10 = 6 then 'Zzwmake' end, 'Filler 93', 2010, 2012)
  ) x(make, model, ys, ye)
  where l.title like 'zzfw\_%' and x.make is not null;
  update public.profiles set suspended_at = now(), suspended_reason = 'guard' where id in (s_susp, o_susp);

  -- 1. The data is what the checks need.
  if (select count(*) from public.cars where owner_id = m_big) <= 100 then
    raise exception 'FAIL: the big garage must hold more than 100 cars';
  end if;
  if not exists (select 1 from public.listings where title like 'zzfw\_%' group by published_at having count(*) > 1) then
    raise exception 'FAIL: the parts must include ties on when they went on sale';
  end if;
  checks := checks + 2;

  -- 2. The walk is taken for a newest page of one vehicle or of the garage,
  --    and not with any other filter, another order, or both together.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', m_big, 'role', 'authenticated')::text, true);
  if pg_temp.query(jsonb_build_object('vehicle', mk || '-' || mo_a)) not like '%offset 0) v where%'
     or pg_temp.query('{"fit":true}') not like '%offset 0) v where%' then
    raise exception 'FAIL: a newest page of one vehicle or of the garage must walk the fit index';
  end if;
  if pg_temp.query(jsonb_build_object('vehicle', mk || '-' || mo_a, 'max', 2147483647)) like '%offset 0) v where%'
     or pg_temp.query(jsonb_build_object('vehicle', mk || '-' || mo_a, 'sort', 'price_asc')) like '%offset 0) v where%'
     or pg_temp.query(jsonb_build_object('vehicle', mk || '-' || mo_a, 'fit', true)) like '%offset 0) v where%'
     or pg_temp.query('{"fit":true,"max":2147483647}') like '%offset 0) v where%' then
    raise exception 'FAIL: another filter, price order, or a vehicle with the garage must read as before';
  end if;
  perform set_config('role', 'supabase_admin', true);
  checks := checks + 2;

  -- 3. Every page, walked and read the old way, as each viewer.
  bases := array[
    '{"fit":true}',
    jsonb_build_object('vehicle', mk || '-' || mo_a),
    jsonb_build_object('vehicle', mk || '-' || mo_a, 'vyear', 2015),
    jsonb_build_object('vehicle', mk || '-' || mo_a, 'vyear', 2016),
    jsonb_build_object('vehicle', mk || '-' || mo_a, 'vyear', 2011),
    jsonb_build_object('vehicle', mk || '-' || mo_b, 'vyear', 2001),
    jsonb_build_object('vehicle', mk::text)];
  foreach who in array array[m_big, m_priv, null] loop
    if who is null then
      perform set_config('role', 'anon', true);
      perform set_config('request.jwt.claims', '', true);
    else
      perform set_config('role', 'authenticated', true);
      perform set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true);
    end if;
    foreach base in array bases loop
      foreach via in array array['', 'stated', 'source'] loop
        foreach ns in array case when who is null then array[null::text] else array[null, who::text] end loop
          f := base || jsonb_build_object('via', via) || case when ns is null then '{}' else jsonb_build_object('not_seller', ns) end;
          -- Page sizes around the 13th row, and skipping.
          foreach lim in array array[1, 13, 14] loop
            foreach skip in array array[0, 13] loop
              want := pg_temp.old_page(f || jsonb_build_object('limit', lim, 'offset', skip));
              got := pg_temp.page(f || jsonb_build_object('limit', lim, 'offset', skip));
              if got is distinct from want then
                raise exception 'FAIL: % as % (limit %, offset %): walked % parts, old %, first difference at %', f, coalesce(who::text, 'anon'), lim, skip,
                  cardinality(got), cardinality(want), (select min(o) from generate_series(1, greatest(cardinality(got), cardinality(want))) o where got[o] is distinct from want[o]);
              end if;
              checks := checks + 1;
            end loop;
          end loop;
          -- By position, 13 at a time to the end, then one page back.
          want := pg_temp.old_page(f || '{"limit":101}');
          walked := '{}';
          step := pg_temp.page(f || '{"limit":13}');
          while cardinality(step) > 0 and cardinality(walked) < 200 loop
            walked := walked || step;
            step := pg_temp.page(f || jsonb_build_object('limit', 13, 'after', walked[cardinality(walked)]));
            if step is distinct from pg_temp.old_page(f || jsonb_build_object('limit', 13, 'after', walked[cardinality(walked)])) then
              raise exception 'FAIL: % as %: the page after % differs from the old read', f, coalesce(who::text, 'anon'), walked[cardinality(walked)];
            end if;
            checks := checks + 1;
          end loop;
          -- A page holds at most 101, so the old read's longest list is that.
          if walked[1:101] is distinct from want or (cardinality(want) < 101 and cardinality(walked) <> cardinality(want)) then
            raise exception 'FAIL: % as %: walking by position gave % parts, the old read %', f, coalesce(who::text, 'anon'), cardinality(walked), cardinality(want);
          end if;
          if cardinality(walked) > 14 then
            step := pg_temp.page(f || jsonb_build_object('limit', 13, 'after', walked[15], 'before', true));
            if step is distinct from pg_temp.old_page(f || jsonb_build_object('limit', 13, 'after', walked[15], 'before', true))
               or step <> array(select x from unnest(walked[2:14]) with ordinality u(x, o) order by o desc) then
              raise exception 'FAIL: % as %: paging back by position differs', f, coalesce(who::text, 'anon');
            end if;
          end if;
          checks := checks + 2;
        end loop;
      end loop;
    end loop;
  end loop;

  -- 4. The cases first checked only by hand, as plain facts.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', m_big, 'role', 'authenticated')::text, true);
  want := pg_temp.page('{"fit":true,"limit":101}');
  if cardinality(want) < 27 then
    raise exception 'FAIL: the big garage must fill more than two pages of 13 (it has %)', cardinality(want);
  end if;
  -- The suspended seller's parts and those off a suspended owner's car (sold by
  -- someone else, nothing stated) are not shown; a private car's are not shown
  -- to anyone but its owner.
  if exists (select 1 from public.listings l where l.id = any(want) and (l.seller_id = s_susp
             or (l.source_car_id in (c_susp_a, c_priv_a) and not exists (select 1 from public.listing_fitments x where x.listing_id = l.id)))) then
    raise exception 'FAIL: the garage showed a suspended seller''s part, or one only a suspended or private car says fits';
  end if;
  -- The hand-typed car and a car with no year find their parts.
  if not exists (select 1 from public.listings l join public.listing_fitments x on x.listing_id = l.id
                 where l.id = any(pg_temp.page('{"fit":true,"via":"stated","limit":101}')) and x.make = 'Zzwhand') then
    raise exception 'FAIL: the hand-typed car must find the parts stated for it';
  end if;
  if not exists (select 1 from public.listings l join public.listing_fitments x on x.listing_id = l.id
                 where l.id = any(pg_temp.page('{"fit":true,"via":"stated","limit":101}')) and x.model = 'Filler 9') then
    raise exception 'FAIL: a garage car with no year must find parts stated for all years';
  end if;
  if exists (select 1 from public.listings l join public.listing_fitments x on x.listing_id = l.id
             where l.id = any(pg_temp.page('{"fit":true,"via":"stated","limit":101}')) and x.model = 'Filler 93'
             and not exists (select 1 from public.listing_fitments y where y.listing_id = l.id and y.model <> 'Filler 93')) then
    raise exception 'FAIL: a garage car with no year must not find parts stated only for some years';
  end if;
  checks := checks + 4;
  -- The private car's owner sees its part as a source; others don't.
  perform set_config('request.jwt.claims', json_build_object('sub', m_priv, 'role', 'authenticated')::text, true);
  if not exists (select 1 from public.listings l where l.id = any(pg_temp.page('{"fit":true,"via":"source","limit":101}'))
                 and l.source_car_id = c_priv_a) then
    raise exception 'FAIL: a private source car must count for its owner';
  end if;
  checks := checks + 1;

  -- 5. Signed out, or with no cars: the garage is nothing.
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '', true);
  if cardinality(pg_temp.page('{"fit":true}')) <> 0 then raise exception 'FAIL: signed out, the garage must be nothing'; end if;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  if cardinality(pg_temp.page('{"fit":true}')) <> 0 then raise exception 'FAIL: with no cars, the garage must be nothing'; end if;
  perform set_config('role', 'supabase_admin', true);
  checks := checks + 2;

  raise notice 'all marketplace fit walk checks passed (%)', checks;
end $$;

rollback;
