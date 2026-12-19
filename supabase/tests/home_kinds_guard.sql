-- Which categories and part types have a part, for Home's bar
-- (migration 20261228090000). Transactional; disposable local database only.
--
-- Holds: each of the three reads names exactly the kinds the plain answer
-- does, read by the same rules over every part; a walk that stops early
-- names only kinds that have a part and says it is not complete; and the
-- cap is on rows read, so a model whose rows do not fit the car's year
-- cannot make it read on. The plain answer for a car is what
-- marketplace_page shows for it, the wall the bar stands over. Checked for
-- a private source car (its owner only), suspended sellers and car owners,
-- the viewer's own parts, a car with no year, sold parts and a part with no
-- type. Also who may ask, and how much.
begin;

-- The kinds of these parts, as the functions name them.
create function pg_temp.kinds_of(ids uuid[]) returns text[] language sql as $$
  select coalesce(array_agg(distinct x.kind order by x.kind), '{}') from public.listings l
  cross join lateral (values (l.category || '/'), (l.category || '/' || l.subcategory)) x(kind)
  where l.id = any(ids) and x.kind is not null
$$;
create function pg_temp.sorted(kinds text[]) returns text[] language sql as $$
  select coalesce(array_agg(k order by k), '{}') from unnest(kinds) k
$$;
-- The wall: every part the Marketplace shows this caller for the vehicle.
create function pg_temp.wall(vehicle text, yr int, not_seller uuid) returns uuid[] language sql as $$
  select coalesce(array_agg(id), '{}') from public.marketplace_page(p_vehicle => vehicle, p_vyear => yr, p_not_seller => not_seller, p_limit => 101)
$$;
-- This guard's own helpers are called while acting as other roles. A new
-- function is closed by default (architecture plan 2, item A3), so they are opened here.
grant execute on all routines in schema pg_temp to public;

do $$
declare
  s_one uuid := gen_random_uuid();    -- a seller
  s_two uuid := gen_random_uuid();    -- another, followed
  s_susp uuid := gen_random_uuid();   -- a seller who is suspended
  o_susp uuid := gen_random_uuid();   -- a car owner who is suspended
  m_one uuid := gen_random_uuid();    -- a member with parts of their own
  m_priv uuid := gen_random_uuid();   -- a member who owns a private source car
  mk bigint; mo_a bigint; mo_b bigint; mo_none bigint;
  c_pub uuid := gen_random_uuid(); c_priv uuid := gen_random_uuid(); c_susp uuid := gen_random_uuid();
  stamp timestamptz := now() - interval '1 day';
  asked text[];
  who uuid; yr int; model bigint; n int;
  got text[]; want text[]; whole boolean;
  refused boolean;
  checks int := 0;
begin
  insert into auth.users(id, email) values
    (s_one, 'kinds-one@drvn.test'), (s_two, 'kinds-two@drvn.test'), (s_susp, 'kinds-susp@drvn.test'),
    (o_susp, 'kinds-osusp@drvn.test'), (m_one, 'kinds-m@drvn.test'), (m_priv, 'kinds-priv@drvn.test');
  insert into public.profiles(id, username) values
    (s_one, 'kinds_one'), (s_two, 'kinds_two'), (s_susp, 'kinds_susp'), (o_susp, 'kinds_osusp'), (m_one, 'kinds_m'), (m_priv, 'kinds_priv')
    on conflict (id) do update set username = excluded.username;
  insert into public.catalog_makes(name) values ('Zzkmake') returning id into mk;
  insert into public.catalog_models(make_id, name) values (mk, 'Zzka') returning id into mo_a;
  insert into public.catalog_models(make_id, name) values (mk, 'Zzkb') returning id into mo_b;
  insert into public.catalog_models(make_id, name) values (mk, 'Zzknone') returning id into mo_none;
  insert into public.cars(id, owner_id, slug, make, model, year, is_public) values
    (c_pub,  s_one,  'kinds-pub',  'Zzkmake', 'Zzka', 2016, true),
    (c_priv, m_priv, 'kinds-priv', 'Zzkmake', 'Zzka', 2016, false),
    (c_susp, o_susp, 'kinds-susp', 'Zzkmake', 'Zzka', 2016, true);

  -- One part type to each rule, so a wrong rule is a wrong answer.
  create temp table p(n int, seller uuid, car uuid, category text, subcategory text, status text, model text, ys int, ye int) on commit drop;
  insert into p values
    (1, s_one,  null,   'engine', 'internals', 'active', 'Zzka', 2014, 2018),  -- stated
    (2, s_one,  null,   'engine', 'drivetrain', 'active', 'Zzka', 1990, 1995),  -- stated, other years
    (3, s_one,  c_pub,  'engine', 'transmission', 'active', null, null, null),    -- off a public car
    (4, s_one,  c_priv, 'engine', 'engine-mounts', 'active', null, null, null),    -- off a private car
    (5, s_one,  c_susp, 'engine', 'maintenance', 'active', null, null, null),    -- off a suspended owner's car
    (6, s_susp, null,   'performance', 'exhaust', 'active', 'Zzka', 2014, 2018),  -- a suspended seller's
    (7, m_one,  null,   'performance', 'intake', 'active', 'Zzka', 2014, 2018),  -- the viewer's own
    (8, s_two,  null,   'wheels-tires', null, 'active', 'Zzkb', null, null),  -- no type, all years, another model
    (9, s_two,  null,   'performance', 'turbo', 'sold',   'Zzka', 2014, 2018);  -- sold
  insert into public.listings(seller_id, source_car_id, title, category, subcategory, condition, price_cents, currency, status, created_at)
  select seller, car, 'zzkind_' || p.n, category, subcategory, 'used', 1000, 'USD', status, stamp - p.n * interval '1 minute' from p;
  insert into public.listing_fitments(listing_id, make, model, year_start, year_end)
  select l.id, 'Zzkmake', p.model, p.ys, p.ye from p join public.listings l on l.title = 'zzkind_' || p.n where p.model is not null;
  update public.profiles set suspended_at = now(), suspended_reason = 'guard' where id in (s_susp, o_susp);
  asked := array['engine/', 'performance/', 'wheels-tires/', 'engine/internals', 'engine/drivetrain', 'engine/transmission', 'engine/engine-mounts', 'engine/maintenance',
                 'performance/exhaust', 'performance/intake', 'performance/turbo', 'performance/tuning', 'wheels-tires/wheels'];

  -- 1. The shop: the same answer for everyone, a member's own parts in it.
  --    Read plainly, since a database in use holds other parts too.
  want := array(select k from pg_temp.kinds_of(array(select l.id from public.listings l where l.status = 'active'
                  and not exists (select 1 from public.profiles s where s.id = l.seller_id and s.suspended_at is not null))) u(ks)
                cross join unnest(ks) k where k = any(asked) order by k);
  if not want @> array['engine/', 'wheels-tires/', 'engine/internals', 'engine/drivetrain', 'engine/transmission', 'engine/engine-mounts', 'engine/maintenance', 'performance/', 'performance/intake'] then
    raise exception 'FAIL: the guard''s own parts are not all for sale: %', want;
  end if;
  foreach who in array array[m_one, m_priv, s_susp, null] loop
    perform set_config('role', case when who is null then 'anon' else 'authenticated' end, true);
    perform set_config('request.jwt.claims', case when who is null then '' else json_build_object('sub', who, 'role', 'authenticated')::text end, true);
    got := pg_temp.sorted(public.home_shop_kinds(asked));
    if got is distinct from want then raise exception 'FAIL: the shop as %: % not %', coalesce(who::text, 'anon'), got, want; end if;
    checks := checks + 1;
  end loop;

  -- 2. The sellers followed: theirs, never the caller's own or a suspended seller's.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', m_one, 'role', 'authenticated')::text, true);
  got := pg_temp.sorted(public.home_seller_kinds(array[s_two, s_susp, m_one]));
  if got is distinct from array['wheels-tires/'] then raise exception 'FAIL: the sellers followed: %', got; end if;
  if public.home_seller_kinds('{}') is distinct from '{}' or public.home_seller_kinds(null) is distinct from '{}' then
    raise exception 'FAIL: following nobody must be no kinds';
  end if;
  checks := checks + 2;

  -- 3. One car: exactly the kinds of the parts its wall shows, whoever asks.
  foreach who in array array[m_one, m_priv, s_one] loop
    perform set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true);
    foreach model in array array[mo_a, mo_b, mo_none] loop
      foreach yr in array array[2016, 1992, 1970, 0] loop
        want := pg_temp.kinds_of(pg_temp.wall(mk || '-' || model, yr, who));
        select pg_temp.sorted(k.kinds), k.complete into got, whole from public.home_car_kinds(asked, mk, model, yr) k;
        if not whole or got is distinct from want then
          raise exception 'FAIL: model % year % as %: % (complete %), the wall has %', model, yr, who, got, whole, want;
        end if;
        checks := checks + 1;
      end loop;
    end loop;
  end loop;
  -- As plain facts: a private car counts for its owner only, and a car with
  -- no year is every year, as the Marketplace's own vehicle filter is.
  perform set_config('request.jwt.claims', json_build_object('sub', m_priv, 'role', 'authenticated')::text, true);
  select k.kinds into got from public.home_car_kinds(asked, mk, mo_a, 2016) k;
  if not 'engine/engine-mounts' = any(got) or 'engine/drivetrain' = any(got) then raise exception 'FAIL: the private car''s owner, 2016: %', got; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', m_one, 'role', 'authenticated')::text, true);
  select k.kinds into got from public.home_car_kinds(asked, mk, mo_a, null) k;
  if got && array['engine/engine-mounts', 'engine/maintenance', 'performance/exhaust', 'performance/intake', 'performance/turbo'] or not 'engine/drivetrain' = any(got) then raise exception 'FAIL: another member, no year: %', got; end if;
  checks := checks + 2;

  -- 4. It stops once every kind asked about is seen, and that is complete.
  select k.kinds, k.complete into got, whole from public.home_car_kinds(array['engine/internals'], mk, mo_a, 2016, 1) k;
  if got is distinct from array['engine/internals'] or not whole then raise exception 'FAIL: seen all it was asked about: % (complete %)', got, whole; end if;
  -- A kind asked about twice is one kind: it stops there too.
  select k.kinds, k.complete into got, whole from public.home_car_kinds(array['engine/internals', 'engine/internals'], mk, mo_a, 2016, 1) k;
  if got is distinct from array['engine/internals'] or not whole then raise exception 'FAIL: asked about one kind twice: % (complete %)', got, whole; end if;
  checks := checks + 2;

  -- 5. The cap counts rows read. 60 newer parts of the model that do not fit
  --    2016: a walk of 50 rows reads none that do, and says it is not all.
  perform set_config('role', 'supabase_admin', true);
  insert into public.listings(seller_id, title, category, subcategory, condition, price_cents, currency, status, created_at)
  select s_one, 'zzkind_old_' || x, 'performance', 'tuning', 'used', 1000, 'USD', 'active', stamp + x * interval '1 minute' from generate_series(1, 60) x;
  insert into public.listing_fitments(listing_id, make, model, year_start, year_end)
  select id, 'Zzkmake', 'Zzka', 1980, 1981 from public.listings where title like 'zzkind\_old\_%';
  perform set_config('role', 'authenticated', true);
  foreach n in array array[1, 50, 60] loop
    select k.kinds, k.complete into got, whole from public.home_car_kinds(asked, mk, mo_a, 2016, n) k;
    if cardinality(got) <> 0 or whole then raise exception 'FAIL: capped at % rows: % (complete %)', n, got, whole; end if;
    checks := checks + 1;
  end loop;
  select pg_temp.sorted(k.kinds), k.complete into got, whole from public.home_car_kinds(asked, mk, mo_a, 2016, 1000) k;
  if not whole or got is distinct from array['engine/', 'engine/internals', 'engine/transmission'] then
    raise exception 'FAIL: past the rows that do not fit: % (complete %)', got, whole;
  end if;
  -- A cap met exactly by the last row is still all of them.
  select count(*) into n from public.listing_vehicle_fit where make_key = 'zzkmake' and model_key = 'zzka';
  select k.complete into whole from public.home_car_kinds(asked, mk, mo_a, 2016, n) k;
  if not whole then raise exception 'FAIL: % rows read of % is all of them', n, n; end if;
  checks := checks + 2;

  -- 6. A car that is not one says nothing is known, and too long a list is refused.
  select k.kinds, k.complete into got, whole from public.home_car_kinds(asked, mk, 0, 2016) k;
  if cardinality(got) <> 0 or whole then raise exception 'FAIL: a model that is not one must not be called empty'; end if;
  checks := checks + 1;
  for n in 1..3 loop
    refused := false;
    begin
      if n = 1 then perform public.home_shop_kinds(array_fill('engine/'::text, array[101]));
      elsif n = 2 then perform public.home_car_kinds(array_fill('engine/'::text, array[101]), mk, mo_a, 2016);
      else perform public.home_seller_kinds(array_fill(s_one, array[301])); end if;
    exception when invalid_parameter_value then refused := true; end;
    if not refused then raise exception 'FAIL: too long a list must be refused (%)', n; end if;
    checks := checks + 1;
  end loop;

  -- 7. Signed out, only the shop can be asked about.
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '', true);
  for n in 1..2 loop
    refused := false;
    begin
      if n = 1 then perform public.home_seller_kinds(array[s_one]); else perform public.home_car_kinds(asked, mk, mo_a, 2016); end if;
    exception when insufficient_privilege then refused := true; end;
    if not refused then raise exception 'FAIL: signed out must not ask (%)', n; end if;
    checks := checks + 1;
  end loop;
  perform set_config('role', 'supabase_admin', true);

  raise notice 'all home kinds checks passed (%)', checks;
end $$;

rollback;
