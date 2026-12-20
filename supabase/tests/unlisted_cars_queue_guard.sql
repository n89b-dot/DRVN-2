-- Guard for 20261229120000_unlisted_cars_queue.sql and, in step 7b, for
-- 20261230100000_car_list_us.sql. Run on a throwaway or local database only.
--
-- Holds: a car or a fitment row the list doesn't have is in the queue once
-- by its words, and a listed one never is; no member reads it or decides,
-- nor staff without a fresh step-up; naming a car the list lacks adds it and
-- ties every row that says it; naming one it has adds nothing; a hidden name
-- is refused, unless it is hidden only for not being a US car; a part is
-- never left saying the same car twice; leaving a car
-- changes no row; and every decision is in the audit log.
begin;

do $$
declare
  v_member uuid := gen_random_uuid();
  v_admin uuid := gen_random_uuid();
  v_make bigint;
  v_model bigint;
  v_car uuid := gen_random_uuid();
  v_car2 uuid := gen_random_uuid();
  v_listed uuid := gen_random_uuid();
  v_bare uuid := gen_random_uuid();
  v_listing uuid;
  v_removed uuid;
  v_away bigint;
  v_makes bigint;
  v_models bigint;
  v_result jsonb;
  v_before jsonb;
  denied boolean;
  r record;
begin
  insert into auth.users(id, email) values (v_member, 'unlisted-member@example.test'), (v_admin, 'unlisted-admin@example.test');
  insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status, created_at, updated_at) values (gen_random_uuid(), v_admin, 'guard', 'totp', 'verified', now(), now());
  insert into public.admin_users(user_id, note, mfa_factor_id) select v_admin, 'unlisted guard', id from auth.mfa_factors where user_id = v_admin;
  insert into auth.sessions(id, user_id, factor_id, aal, created_at, updated_at) select f.user_id, f.user_id, f.id, 'aal2', now(), now() from auth.mfa_factors f where f.user_id = v_admin;

  insert into public.catalog_makes(name, source) values ('Zzmake', 'drvn_curated') returning id into v_make;
  insert into public.catalog_models(make_id, name, source) values (v_make, 'Coupe', 'drvn_curated') returning id into v_model;
  insert into public.catalog_models(make_id, name, source, hidden) values (v_make, 'Body 12', 'drvn_curated', true);
  insert into public.cars(id, owner_id, slug, make, model, year, catalog_make_id, catalog_model_id, created_at) values
    (v_car, v_member, 'zzunlisted-1', 'Zzkit', 'Roadster', 1999, null, null, now() - interval '2 days'),
    (v_car2, v_member, 'zzunlisted-2', 'ZZKIT', 'ROADSTER', 2003, null, null, now()),
    (v_listed, v_member, 'zzunlisted-3', 'Zzmake', 'Coupe', 2013, v_make, v_model, now()),
    (v_bare, v_member, 'zzunlisted-4', 'Zzbare', null, 2013, null, null, now());
  insert into public.listings(seller_id, title, category, condition, price_cents, currency, status)
  values (v_member, 'zzunlisted', 'performance', 'used', 1000, 'USD', 'active') returning id into v_listing;
  insert into public.listings(seller_id, title, category, condition, price_cents, currency, status)
  values (v_member, 'zzunlisted removed', 'performance', 'used', 1000, 'USD', 'removed') returning id into v_removed;
  insert into public.listing_fitments(listing_id, make, model, year_start, year_end) values
    (v_listing, 'Zzkit', 'Roadster', 1996, 2005),
    (v_listing, 'Zzmake', 'Coupe', 2010, 2016),
    (v_listing, 'Zzmake', 'Cuope', 2010, 2016),
    (v_listing, 'Zzmake', 'Cuope', 2008, 2009),
    (v_removed, 'Zzremoved', 'Car', null, null);

  -- 1. Once by its words, whatever the capitals, as first typed; the years and
  --    the rows that say it. Nothing listed, no bare make, no removed part.
  select * into r from public.unlisted_cars() u where lower(u.make) = 'zzkit';
  if r.make <> 'Zzkit' or r.model <> 'Roadster' or r.cars <> 2 or r.listings <> 1 or r.year_from <> 1996 or r.year_to <> 2005 then
    raise exception 'FAIL 1: the queue does not say what was typed: %', r;
  end if;
  if (select count(*) from public.unlisted_cars(false, 100) u where u.make ilike 'zz%') <> 2 then
    raise exception 'FAIL 1: the queue holds a car it should not';
  end if;

  -- 2. No member reads the queue or decides.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_member, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  denied := false;
  begin perform * from public.unlisted_cars(); exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL 2: a member read the queue'; end if;
  denied := false;
  begin perform 1 from public.unlisted_cars_left; exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL 2: a member read what staff left'; end if;
  denied := false;
  begin perform public.resolve_unlisted_car('Zzkit', 'Roadster', 'leave', 'x'); exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL 2: a member decided'; end if;

  -- 3. Nor staff without a fresh step-up.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2', 'session_id', v_admin)::text, true);
  denied := false;
  begin perform public.resolve_unlisted_car('Zzkit', 'Roadster', 'leave', 'x'); exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL 3: a decision without a step-up was allowed'; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_admin, 'role', 'authenticated', 'aal', 'aal2', 'session_id', v_admin,
    'amr', jsonb_build_array(jsonb_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))::text, true);

  -- 4. Left as typed: out of the queue, no row changed.
  perform set_config('role', 'none', true);
  select to_jsonb(c) into v_before from public.cars c where c.id = v_car;
  perform set_config('role', 'authenticated', true);
  perform public.resolve_unlisted_car('Zzkit', 'Roadster', 'leave', 'A one-off kit (guard)');
  perform set_config('role', 'none', true);
  if exists (select 1 from public.unlisted_cars(false, 100) u where u.make = 'Zzkit')
     or not exists (select 1 from public.unlisted_cars(true, 100) u where u.make = 'Zzkit' and u.reason = 'A one-off kit (guard)') then
    raise exception 'FAIL 4: a car left as typed is still asked about';
  end if;
  if (select to_jsonb(c) from public.cars c where c.id = v_car) is distinct from v_before then raise exception 'FAIL 4: leaving a car changed it'; end if;

  -- 5. Named after all, as the list should have it: make and model are added,
  --    and every row that says it says the list's words and has its ids.
  perform set_config('role', 'authenticated', true);
  v_result := public.resolve_unlisted_car('zzkit', 'roadster', 'list', 'A real car (guard)', '  ZZ  Kit ', 'Roadster');
  perform set_config('role', 'none', true);
  if v_result - 'makeId' - 'modelId' <> '{"decision":"list","make":"ZZ Kit","model":"Roadster","makeAdded":true,"modelAdded":true,"cars":2,"fitments":1}'::jsonb then
    raise exception 'FAIL 5: %', v_result;
  end if;
  if (select count(*) from public.cars where id in (v_car, v_car2) and make = 'ZZ Kit' and model = 'Roadster' and catalog_model_id = (v_result ->> 'modelId')::bigint) <> 2
     or not exists (select 1 from public.listing_fitments where listing_id = v_listing and make = 'ZZ Kit' and catalog_model_id = (v_result ->> 'modelId')::bigint and year_start = 1996) then
    raise exception 'FAIL 5: a row that said the car is not tied to it';
  end if;
  if exists (select 1 from public.unlisted_cars_left where make_key = 'zzkit') then raise exception 'FAIL 5: a listed car is still kept as left'; end if;

  -- 6. A car the list has under its right name: nothing is added, and the
  --    part that already said it for those years says it once.
  select count(*) into v_makes from public.catalog_makes;
  select count(*) into v_models from public.catalog_models;
  perform set_config('role', 'authenticated', true);
  v_result := public.resolve_unlisted_car('Zzmake', 'Cuope', 'list', 'A typing slip (guard)', 'zzmake', 'coupe');
  perform set_config('role', 'none', true);
  if (v_result ->> 'makeAdded')::boolean or (v_result ->> 'modelAdded')::boolean or v_result ->> 'model' <> 'Coupe'
     or (select count(*) from public.catalog_makes) <> v_makes or (select count(*) from public.catalog_models) <> v_models then
    raise exception 'FAIL 6: naming a listed car added to the list: %', v_result;
  end if;
  if (select array_agg(year_start order by year_start) from public.listing_fitments where listing_id = v_listing and catalog_model_id = v_model) <> array[2008, 2010] then
    raise exception 'FAIL 6: the part does not say the car once for each span of years';
  end if;

  -- 7. A hidden name, an empty one, and words nothing says are refused.
  insert into public.cars(owner_id, slug, make, model, year) values (v_member, 'zzunlisted-5', 'Zzmake', 'Body12', 2013);
  perform set_config('role', 'authenticated', true);
  begin
    perform public.resolve_unlisted_car('Zzmake', 'Body12', 'list', 'x', 'Zzmake', 'Body 12');
    raise exception 'FAIL 7: tied to a hidden name';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    perform public.resolve_unlisted_car('Zzmake', 'Body12', 'list', 'x', 'Zzmake', '  ');
    raise exception 'FAIL 7: an empty model was added';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  begin
    perform public.resolve_unlisted_car('Zzkit', 'Roadster', 'leave', 'x');
    raise exception 'FAIL 7: decided about words nothing says';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; end;
  perform set_config('role', 'none', true);

  -- 7b. A name hidden only for not being a US car can be chosen: the car is
  -- tied to it, nothing is added, and the row stays out of the picker. No row
  -- is outside the US and still shown.
  insert into public.catalog_models(make_id, name, source, hidden, outside_us) values (v_make, 'Away 9', 'drvn_curated', true, true) returning id into v_away;
  insert into public.cars(owner_id, slug, make, model, year) values (v_member, 'zzunlisted-6', 'Zzmake', 'Away9', 2001);
  perform set_config('role', 'authenticated', true);
  v_result := public.resolve_unlisted_car('Zzmake', 'Away9', 'list', 'x', 'Zzmake', 'Away 9');
  perform set_config('role', 'none', true);
  if (v_result->>'modelAdded')::boolean
     or not exists (select 1 from public.cars where slug = 'zzunlisted-6' and catalog_model_id = v_away and model = 'Away 9')
     or not (select hidden and outside_us from public.catalog_models where id = v_away) then
    raise exception 'FAIL 7b: a car was not tied to a name left out for not being a US car: %', v_result;
  end if;
  begin
    insert into public.catalog_models(make_id, name, source, outside_us) values (v_make, 'Away 10', 'drvn_curated', true);
    raise exception 'FAIL 7b: a row is outside the US and still shown';
  exception when check_violation then null; end;

  -- 8. Each decision, once, with who and why.
  if (select array_agg(action order by id) from public.admin_audit_log where actor_id = v_admin and subject_type = 'car_list')
     is distinct from array['car_list.left', 'car_list.added', 'car_list.tied', 'car_list.tied'] then
    raise exception 'FAIL 8: the audit log does not hold each decision';
  end if;

  raise notice 'all unlisted cars queue checks passed';
end $$;

rollback;
