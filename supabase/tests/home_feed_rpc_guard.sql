-- Guard for recommend_listings (20260928121000): who may call it, that it
-- runs with the caller's own rights, and that its rules hold. The other Home
-- function this file covered, feed_hydration, was dropped with the feed
-- (20261208160000).
begin;
do $$
declare
  viewer uuid := gen_random_uuid();
  seller uuid := gen_random_uuid();
  neighbour uuid := gen_random_uuid();
  viewer_car uuid; seller_car uuid; other_car uuid;
  fits uuid; cosaved uuid; seed uuid; own uuid;
  r record; n int;
begin
  -- Only the server may rank from everyone's saves.
  if has_function_privilege('anon', 'public.recommend_listings(uuid,integer)', 'execute')
     or has_function_privilege('authenticated', 'public.recommend_listings(uuid,integer)', 'execute') then
    raise exception 'recommend_listings must not be callable by anon or authenticated';
  end if;
  if not has_function_privilege('service_role', 'public.recommend_listings(uuid,integer)', 'execute') then
    raise exception 'recommend_listings must be callable by service_role';
  end if;
  -- Invoker rights: RLS keeps deciding what each caller sees.
  select count(*) into n from pg_proc
   where proname = 'recommend_listings' and pronamespace = 'public'::regnamespace and prosecdef;
  if n <> 0 then raise exception 'recommend_listings must be SECURITY INVOKER'; end if;

  insert into auth.users(id, email) values
    (viewer, 'home-rpc-viewer@example.test'),
    (seller, 'home-rpc-seller@example.test'),
    (neighbour, 'home-rpc-neighbour@example.test');
  -- The garage spells the make in lower case; the match must still be made.
  insert into public.cars(owner_id, slug, make, model, is_public)
    values (viewer, 'home-rpc-daily', 'volkswagen', 'Golf R', true) returning id into viewer_car;
  insert into public.cars(owner_id, slug, make, model, is_public)
    values (seller, 'home-rpc-donor', 'Volkswagen', 'Golf R', true) returning id into seller_car;
  insert into public.cars(owner_id, slug, make, model, is_public)
    values (seller, 'home-rpc-other', 'Honda', 'Civic', true) returning id into other_car;
  insert into public.listings(seller_id, title, category, price_cents, status, source_car_id)
    values (seller, 'HomeRpc fits', 'engine', 1000, 'active', seller_car) returning id into fits;
  insert into public.listings(seller_id, title, category, price_cents, status, source_car_id)
    values (seller, 'HomeRpc co-saved', 'engine', 1000, 'active', other_car) returning id into cosaved;
  insert into public.listings(seller_id, title, category, price_cents, status, source_car_id)
    values (seller, 'HomeRpc seed', 'engine', 1000, 'active', other_car) returning id into seed;
  insert into public.listings(seller_id, title, category, price_cents, status, source_car_id)
    values (viewer, 'HomeRpc own', 'engine', 1000, 'active', viewer_car) returning id into own;
  -- Co-save: the viewer and a neighbour both saved `seed`; the neighbour
  -- also saved `cosaved`.
  insert into public.saves(user_id, target_type, target_id) values
    (viewer, 'listing', seed), (neighbour, 'listing', seed), (neighbour, 'listing', cosaved);

  select * into r from public.recommend_listings(viewer, 20) where id = fits;
  -- A part off the same model is that, by kind, and names the member's car.
  -- It is never worded as a fit (PRD FT-2, FT-3; recommend_fit_evidence_guard).
  if r.id is null or r.score < 10 or r.evidence <> 'source_model' or r.car_id is distinct from viewer_car then
    raise exception 'Same-model pick missing or wrong (FT-3): %', row_to_json(r);
  end if;
  select * into r from public.recommend_listings(viewer, 20) where id = cosaved;
  if r.id is null or r.evidence <> 'saved_alike' or r.car_id is not null then
    raise exception 'Co-save pick missing or wrong: %', row_to_json(r);
  end if;
  select count(*) into n from public.recommend_listings(viewer, 20) where id = own;
  if n <> 0 then raise exception 'Recommended the viewer''s own listing'; end if;
  -- The co-save rule never offers what the viewer already saved (the
  -- popularity fallback may, as the per-rule reads always did).
  select count(*) into n from public.recommend_listings(viewer, 2) where id = seed;
  if n <> 0 then raise exception 'Co-save offered a listing the viewer already saved'; end if;
  select count(*) into n from public.recommend_listings(viewer, 1);
  if n <> 1 then raise exception 'p_limit not honoured: % rows', n; end if;

  raise notice 'home_feed_rpc_guard: all checks passed';
end $$;
rollback;
