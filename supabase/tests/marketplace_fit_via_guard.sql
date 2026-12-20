-- The Marketplace's read asks for one kind of fit and leaves a seller's parts
-- out (migration 20261216100000, Tuner build 5.2a). Transactional;
-- disposable local database only.
--
-- Holds: p_fit_via 'stated' reads only the seller's own fitment, 'source'
-- only the car a part came off where the seller stated nothing for that
-- make and model, '' both as before, and anything else is refused;
-- p_not_seller leaves that seller's parts out of pages and counts, on every
-- path (a chosen vehicle, "fits my garage", the search engine's ids, a plain
-- browse); there is one function of each name, SECURITY INVOKER, open to
-- anon, authenticated and service_role and to no one else.
-- marketplace_pages_guard.sql holds that the defaults read what
-- marketplace_browse_rows does.
begin;

create function pg_temp.ids(rows uuid[]) returns text language sql as $$
  select coalesce(string_agg(t.title, ',' order by t.title), '')
  from public.listings t where t.id = any(rows)
$$;

create function pg_temp.page(f jsonb) returns uuid[] language sql as $$
  select coalesce(array_agg(id), '{}') from public.marketplace_page(
    p_category => coalesce(f->>'category', ''), p_vehicle => coalesce(f->>'vehicle', ''),
    p_vyear => coalesce((f->>'vyear')::int, 0), p_fit => coalesce((f->>'fit')::boolean, false),
    p_sort => coalesce(f->>'sort', 'newest'), p_limit => coalesce((f->>'limit')::int, 100),
    p_after_created => (f->>'after_created')::timestamptz, p_after_id => (f->>'after_id')::uuid,
    p_ids => (select array_agg(x::uuid) from jsonb_array_elements_text(f->'ids') x),
    p_fit_via => coalesce(f->>'via', ''), p_not_seller => (f->>'not_seller')::uuid)
$$;

create function pg_temp.count(f jsonb) returns int language sql as $$
  select public.marketplace_count(
    p_category => coalesce(f->>'category', ''), p_vehicle => coalesce(f->>'vehicle', ''),
    p_vyear => coalesce((f->>'vyear')::int, 0), p_fit => coalesce((f->>'fit')::boolean, false),
    p_ids => (select array_agg(x::uuid) from jsonb_array_elements_text(f->'ids') x),
    p_fit_via => coalesce(f->>'via', ''), p_not_seller => (f->>'not_seller')::uuid)
$$;

-- This guard's own helpers are called while acting as other roles. A new
-- function is closed by default (architecture plan 2, item A3), so they are opened here.
grant execute on all routines in schema pg_temp to public;

do $$
declare
  v_seller uuid := gen_random_uuid();
  v_member uuid := gen_random_uuid();
  v_car uuid := gen_random_uuid();
  v_other_car uuid := gen_random_uuid();
  v_make bigint; v_model bigint;
  veh text;
  ids jsonb;
  -- The parts, by title:
  --   stated     the seller states it fits the model, 2014-2016
  --   source     off the seller's public car of that model, nothing stated
  --   both_miss  off that car too, but stated for 2000-2001 only: neither
  --   other      off a car of another model
  --   own        the member's own part, stated for the model
  --   own_src    the member's own part, off the member's car of the model
  --   plain      nothing known
  r record;
  got text;
  checks int := 0;
  stamp timestamptz := now() - interval '1 day';
begin
  insert into auth.users(id, email) values (v_seller, 'fitvia-seller@drvn.test'), (v_member, 'fitvia-member@drvn.test');
  insert into public.profiles(id, username) values (v_seller, 'fitvia_seller'), (v_member, 'fitvia_member')
    on conflict (id) do update set username = excluded.username;
  insert into public.catalog_makes(name) values ('Zzfvmake') returning id into v_make;
  insert into public.catalog_models(make_id, name) values (v_make, 'Zzfvmodel') returning id into v_model;
  veh := v_make || '-' || v_model;
  insert into public.cars(id, owner_id, slug, make, model, year, is_public) values
    (v_car, v_seller, 'fitvia-car', 'Zzfvmake', 'Zzfvmodel', 2012, true),
    (v_other_car, v_seller, 'fitvia-other', 'Zzfvmake', 'Zzfvother', 2012, true);
  -- The member's garage: the model, 2015. Its own public car is also a
  -- source car, for the member's own part.
  insert into public.cars(owner_id, slug, make, model, year, is_public) values
    (v_member, 'fitvia-garage', 'Zzfvmake', 'Zzfvmodel', 2015, true);

  insert into public.listings(seller_id, source_car_id, title, category, condition, price_cents, currency, status, brand, created_at)
  select case when t in ('own', 'own_src') then v_member else v_seller end,
         case t when 'source' then v_car when 'both_miss' then v_car when 'other' then v_other_car
                when 'own_src' then (select id from public.cars where slug = 'fitvia-garage') end,
         'zzfv_' || t, case when t in ('stated', 'source') then 'engine' else 'performance' end, 'used',
         1000 + n, 'USD', 'active', 'Zzfvbrand', stamp - n * interval '1 minute'
  from unnest(array['stated', 'source', 'both_miss', 'other', 'own', 'own_src', 'plain']) with ordinality u(t, n);
  insert into public.listing_fitments(listing_id, make, model, year_start, year_end)
  select id, 'Zzfvmake', 'Zzfvmodel', case title when 'zzfv_both_miss' then 2000 else 2014 end,
         case title when 'zzfv_both_miss' then 2001 else 2016 end
  from public.listings where title in ('zzfv_stated', 'zzfv_both_miss', 'zzfv_own');
  select jsonb_agg(id order by title) into ids from public.listings where title like 'zzfv\_%';

  -- 1. The functions themselves.
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace
      and proname in ('marketplace_page', 'marketplace_count', 'marketplace_query_sql')) <> 3 then
    raise exception 'FAIL: more than one marketplace_page, marketplace_count or marketplace_query_sql: a call by name would be ambiguous';
  end if;
  for r in select p.oid, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
           and p.proname in ('marketplace_page', 'marketplace_count', 'marketplace_query_sql') loop
    if pg_get_function_arguments(r.oid) not like '%p_fit_via text DEFAULT ''''::text, p_not_seller uuid DEFAULT NULL::uuid' then
      raise exception 'FAIL: % must end with p_fit_via and p_not_seller, both defaulted: %', r.proname, pg_get_function_arguments(r.oid);
    end if;
    if (select prosecdef from pg_proc where oid = r.oid) then
      raise exception 'FAIL: % must be SECURITY INVOKER', r.proname;
    end if;
    if not (has_function_privilege('anon', r.oid, 'execute') and has_function_privilege('authenticated', r.oid, 'execute')
            and has_function_privilege('service_role', r.oid, 'execute')) then
      raise exception 'FAIL: % must stay open to anon, authenticated and service_role', r.proname;
    end if;
    if exists (select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
               where p.oid = r.oid and a.grantee = 0) then
      raise exception 'FAIL: % must not be open to PUBLIC', r.proname;
    end if;
    if exists (select 1 from pg_roles where rolname = 'agent_worker') and has_function_privilege('agent_worker', r.oid, 'execute') then
      raise exception 'FAIL: % must not be open to agent_worker', r.proname;
    end if;
    checks := checks + 1;
  end loop;

  -- 2. As the member, whose garage holds the model, 2015.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_member, 'role', 'authenticated')::text, true);
  for r in select * from (values
    -- A chosen vehicle and year.
    ('{"vehicle":"V","vyear":2015}', 'zzfv_own,zzfv_own_src,zzfv_source,zzfv_stated'),
    ('{"vehicle":"V","vyear":2015,"via":"stated"}', 'zzfv_own,zzfv_stated'),
    ('{"vehicle":"V","vyear":2015,"via":"source"}', 'zzfv_own_src,zzfv_source'),
    ('{"vehicle":"V","vyear":2015,"via":"stated","not_seller":"M"}', 'zzfv_stated'),
    ('{"vehicle":"V","vyear":2015,"via":"source","not_seller":"M"}', 'zzfv_source'),
    ('{"vehicle":"V","vyear":2015,"not_seller":"M"}', 'zzfv_source,zzfv_stated'),
    ('{"vehicle":"V","vyear":2015,"via":"stated","not_seller":"M","category":"engine"}', 'zzfv_stated'),
    ('{"vehicle":"V","vyear":2015,"via":"source","not_seller":"M","category":"performance"}', ''),
    -- No year: a stated fit for any years counts; the miss is still stated.
    ('{"vehicle":"V","via":"stated"}', 'zzfv_both_miss,zzfv_own,zzfv_stated'),
    ('{"vehicle":"V","via":"source"}', 'zzfv_own_src,zzfv_source'),
    -- Fits my garage.
    ('{"fit":true}', 'zzfv_own,zzfv_own_src,zzfv_source,zzfv_stated'),
    ('{"fit":true,"via":"stated","not_seller":"M"}', 'zzfv_stated'),
    ('{"fit":true,"via":"source","not_seller":"M"}', 'zzfv_source'),
    ('{"fit":true,"vehicle":"V","vyear":2015,"via":"stated"}', 'zzfv_own,zzfv_stated'),
    -- The search engine's ids, tested against the same rules.
    ('{"ids":"I","vehicle":"V","vyear":2015,"via":"stated","not_seller":"M"}', 'zzfv_stated'),
    ('{"ids":"I","fit":true,"via":"source"}', 'zzfv_own_src,zzfv_source'),
    ('{"ids":"I","not_seller":"M"}', 'zzfv_both_miss,zzfv_other,zzfv_plain,zzfv_source,zzfv_stated'),
    -- No vehicle and no garage read: p_fit_via changes nothing.
    ('{"ids":"I","via":"stated"}', 'zzfv_both_miss,zzfv_other,zzfv_own,zzfv_own_src,zzfv_plain,zzfv_source,zzfv_stated')
  ) as c(f, want) loop
    r.f := replace(replace(replace(r.f, '"V"', to_jsonb(veh)::text), '"M"', to_jsonb(v_member)::text), '"I"', ids::text);
    got := pg_temp.ids(pg_temp.page(r.f::jsonb));
    if got <> r.want then raise exception 'FAIL: page % gave [%], wanted [%]', r.f, got, r.want; end if;
    if pg_temp.count(r.f::jsonb) <> cardinality(string_to_array(nullif(r.want, ''), ',')) then
      raise exception 'FAIL: count % is %, wanted %', r.f, pg_temp.count(r.f::jsonb), cardinality(string_to_array(nullif(r.want, ''), ','));
    end if;
    checks := checks + 2;
  end loop;

  -- 3. A plain browse leaves the seller out too, and pages by position
  --    across that rule: two at a time, newest first, to the end (the
  --    guard's brand keeps other suites' parts out of the walk).
  declare
    want uuid[] := array(select id from public.listings where title like 'zzfv\_%' and seller_id <> v_member
                         and status = 'active' order by published_at desc, id desc);
    walked uuid[] := '{}';
    step uuid[];
    last uuid;
  begin
    loop
      step := array(select id from public.marketplace_page(p_brand => 'Zzfvbrand', p_limit => 2, p_not_seller => v_member,
        p_after_created => (select published_at from public.listings where id = last), p_after_id => last));
      exit when cardinality(step) = 0 or cardinality(walked) > 20;
      walked := walked || step;
      last := step[cardinality(step)];
    end loop;
    if walked <> want then raise exception 'FAIL: paging past the member''s own parts gave %, wanted %', walked, want; end if;
    if public.marketplace_count(p_brand => 'Zzfvbrand', p_not_seller => v_member) <> cardinality(want)
       or public.marketplace_count(p_brand => 'Zzfvbrand') <> cardinality(want) + 2 then
      raise exception 'FAIL: a plain count with p_not_seller must leave out exactly that seller''s two parts';
    end if;
    checks := checks + 2;
  end;

  -- 4. Anything else in p_fit_via is refused, whatever it holds.
  for r in select * from (values ('car'), ('Stated'), ('stated'' or true --'), (' ')) v(via) loop
    begin
      perform public.marketplace_page(p_vehicle => veh, p_fit_via => r.via);
      raise exception 'FAIL: p_fit_via % was accepted', r.via;
    exception when invalid_parameter_value then
      checks := checks + 1;
    end;
  end loop;
  -- Null reads as the default.
  if pg_temp.ids(array(select id from public.marketplace_page(p_vehicle => veh, p_vyear => 2015, p_fit_via => null)))
     <> 'zzfv_own,zzfv_own_src,zzfv_source,zzfv_stated' then
    raise exception 'FAIL: p_fit_via null must read as ''''';
  end if;
  checks := checks + 1;

  -- 5. Signed out: no garage, so "fits my garage" is nothing in any case.
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '', true);
  if pg_temp.ids(pg_temp.page(jsonb_build_object('vehicle', veh, 'vyear', 2015, 'via', 'stated'))) <> 'zzfv_own,zzfv_stated'
     or pg_temp.count(jsonb_build_object('fit', true, 'via', 'source')) <> 0 then
    raise exception 'FAIL: signed out, a vehicle''s stated parts must read as for anyone and the garage as nothing';
  end if;
  checks := checks + 2;
  perform set_config('role', 'supabase_admin', true);

  raise notice 'all marketplace fit-via checks passed (%)', checks;
end $$;

rollback;
