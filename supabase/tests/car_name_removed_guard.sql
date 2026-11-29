-- 20261128210000: a car has no name. It is called by its year, make and
-- model, so a make is required, search matches those words (typos and all),
-- and nothing the feed or an order's snapshot returns carries a name.
-- Disposable database only; everything rolls back.
begin;

do $$
declare
  v_owner uuid := gen_random_uuid();
  v_car uuid := gen_random_uuid();
  v_private_car uuid := gen_random_uuid();
  v_listing uuid;
  v_ids uuid[];
  v_feed jsonb;
  v_snap jsonb;
  refused boolean;
begin
  insert into auth.users(id, email) values (v_owner, 'car-name-removed@drvn.test');

  -- 1. The column is gone, and so is the index that was on it.
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'cars' and column_name = 'name') then
    raise exception 'FAIL 1: public.cars still has a name column';
  end if;
  if to_regclass('public.cars_name_trgm_idx') is not null then
    raise exception 'FAIL 1b: the index on the car name is still there';
  end if;

  -- 2. A car must have a make: it is what the car is called at the least.
  refused := false;
  begin
    insert into public.cars(owner_id, slug, model, year) values (v_owner, 'cnr-no-make', 'Zzcnmodel', 1987);
  exception when not_null_violation then refused := true;
  end;
  if not refused then raise exception 'FAIL 2: a car with no make was accepted'; end if;
  refused := false;
  begin
    insert into public.cars(owner_id, slug, make) values (v_owner, 'cnr-blank-make', '');
  exception when check_violation then refused := true;
  end;
  if not refused then raise exception 'FAIL 2b: a car with a blank make was accepted'; end if;

  insert into public.cars(id, owner_id, slug, make, model, year, is_public) values
    (v_car, v_owner, 'cnr-public', 'Zzcnmake', 'Zzcnmodel', 1987, true),
    (v_private_car, v_owner, 'cnr-private', 'Zzcnmake', 'Zzcnmodel', 1987, false);

  if public.car_title(1987, 'Zzcnmake', 'Zzcnmodel') <> '1987 Zzcnmake Zzcnmodel'
     or public.car_title(null, 'Zzcnmake', null) <> 'Zzcnmake' then
    raise exception 'FAIL 3: car_title does not join year, make and model';
  end if;

  -- 4. Search finds the public car by its make, its model and its year, and
  --    by a misspelling of either word. The private car is never returned.
  select coalesce(array_agg(id), '{}') into v_ids from public.search_car_ids('zzcnmake') id;
  if v_ids <> array[v_car] then raise exception 'FAIL 4a: search by make returned %', v_ids; end if;
  select coalesce(array_agg(id), '{}') into v_ids from public.search_car_ids('zzcnmodel') id;
  if v_ids <> array[v_car] then raise exception 'FAIL 4b: search by model returned %', v_ids; end if;
  select coalesce(array_agg(id), '{}') into v_ids from public.search_car_ids('1987 zzcnmake') id;
  if not (v_ids @> array[v_car]) or v_ids @> array[v_private_car] then
    raise exception 'FAIL 4c: search by year and make returned %', v_ids;
  end if;
  select coalesce(array_agg(id), '{}') into v_ids from public.search_car_ids('zzcnmaek') id;
  if v_ids <> array[v_car] then raise exception 'FAIL 4d: a misspelt make returned %', v_ids; end if;
  select coalesce(array_agg(id), '{}') into v_ids from public.search_car_ids('zzcnmodl') id;
  if v_ids <> array[v_car] then raise exception 'FAIL 4e: a misspelt model returned %', v_ids; end if;
  select coalesce(array_agg(id), '{}') into v_ids from public.explore_build_rows('zzcnmodl');
  if v_ids <> array[v_car] then raise exception 'FAIL 4f: explore_build_rows returned %', v_ids; end if;

  -- 5. The feed's cars, and the car of a post, carry no name.
  insert into public.activity_posts(car_id, author_id, title, body, published_at)
    values (v_car, v_owner, 'Zzcn update', '{"type":"doc","content":[]}'::jsonb, now());
  v_feed := public.feed_hydration(
    array(select id from public.activity_posts where car_id = v_car), array[v_car], '{}'::uuid[], null);
  if jsonb_array_length(v_feed->'cars') <> 1 or v_feed->'cars'->0->>'make' <> 'Zzcnmake' then
    raise exception 'FAIL 5a: the feed did not return the car: %', v_feed->'cars';
  end if;
  if v_feed->'cars'->0 ? 'name' then raise exception 'FAIL 5b: a feed car carries a name: %', v_feed->'cars'->0; end if;
  if jsonb_array_length(v_feed->'post_cars') <> 1 or v_feed->'post_cars'->0 ? 'name' then
    raise exception 'FAIL 5c: a post''s car is missing or carries a name: %', v_feed->'post_cars';
  end if;

  -- 6. An order's snapshot says which car a part came off by year, make and
  --    model, with no name.
  insert into public.listings(seller_id, source_car_id, title, category, price_cents, currency, status)
    values (v_owner, v_car, 'Zzcn part', 'performance', 10000, 'USD', 'active') returning id into v_listing;
  v_snap := public.listing_commercial_snapshot(v_listing, 10000, 0);
  if v_snap->'source_car'->>'make' <> 'Zzcnmake' or v_snap->'source_car'->>'model' <> 'Zzcnmodel'
     or (v_snap->'source_car'->>'year')::int <> 1987 then
    raise exception 'FAIL 6a: the snapshot does not say which car: %', v_snap->'source_car';
  end if;
  if v_snap->'source_car' ? 'name' then
    raise exception 'FAIL 6b: the snapshot''s car carries a name: %', v_snap->'source_car';
  end if;

  raise notice 'PASS: car_name_removed_guard — all checks passed (rolling back)';
end $$;

rollback;
