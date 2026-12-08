-- recommend_listings says why a part is picked as a kind of evidence, and
-- never calls a part a fit on a shared make and model alone (PRD FT-1 to
-- FT-4, December 2026; migration 20261208120000).
begin;
do $$
declare
  viewer uuid := gen_random_uuid();
  seller uuid := gen_random_uuid();
  golf uuid; civic uuid; donor_golf uuid; private_golf uuid;
  stated_covers uuid; stated_misses uuid; source_only uuid; private_source uuid;
  civic_bounded uuid; civic_open uuid;
  r record; n int; result_type text;
begin
  -- The server only, with the caller's rights and a pinned search path.
  if has_function_privilege('anon', 'public.recommend_listings(uuid,integer)', 'execute')
     or has_function_privilege('authenticated', 'public.recommend_listings(uuid,integer)', 'execute')
     or has_function_privilege('public', 'public.recommend_listings(uuid,integer)', 'execute') then
    raise exception 'FAIL 1: recommend_listings is callable by a member or a visitor (FT-3)';
  end if;
  if not has_function_privilege('service_role', 'public.recommend_listings(uuid,integer)', 'execute') then
    raise exception 'FAIL 1b: the server cannot call recommend_listings (FT-3)';
  end if;
  select count(*) into n from pg_proc p
   where p.oid = 'public.recommend_listings(uuid,integer)'::regprocedure
     and not p.prosecdef
     and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%');
  if n <> 1 then raise exception 'FAIL 1c: recommend_listings must be SECURITY INVOKER with a pinned search_path (FT-3)'; end if;

  -- A kind, not a sentence: no reason column is returned.
  select pg_get_function_result('public.recommend_listings(uuid,integer)'::regprocedure) into result_type;
  if result_type ~ '\mreason\M' or result_type !~ '\mevidence text\M' or result_type !~ '\mcar_id uuid\M' then
    raise exception 'FAIL 2: recommend_listings must return evidence and car_id, and no reason sentence (FT-3): %', result_type;
  end if;

  insert into auth.users(id, email) values
    (viewer, 'fit-evidence-viewer@example.test'),
    (seller, 'fit-evidence-seller@example.test');
  -- The member drives a 2018 Golf R, and a Civic whose year they have not given.
  insert into public.cars(owner_id, slug, make, model, year, is_public)
    values (viewer, 'fit-evidence-golf', 'Volkswagen', 'Golf R', 2018, true) returning id into golf;
  insert into public.cars(owner_id, slug, make, model, is_public)
    values (viewer, 'fit-evidence-civic', 'Honda', 'Civic', true) returning id into civic;
  insert into public.cars(owner_id, slug, make, model, year, is_public)
    values (seller, 'fit-evidence-donor', 'volkswagen', 'golf r', 2012, true) returning id into donor_golf;
  insert into public.cars(owner_id, slug, make, model, year, is_public)
    values (seller, 'fit-evidence-private', 'Volkswagen', 'Golf R', 2018, false) returning id into private_golf;

  insert into public.listings(seller_id, title, category, price_cents, status)
    values (seller, 'FitEvidence stated covers', 'engine', 1000, 'active') returning id into stated_covers;
  insert into public.listing_fitments(listing_id, make, model, year_start, year_end)
    values (stated_covers, 'Volkswagen', 'Golf R', 2015, 2019);
  -- Off the same model, but the seller's own years leave a 2018 car out.
  insert into public.listings(seller_id, title, category, price_cents, status, source_car_id)
    values (seller, 'FitEvidence stated misses', 'engine', 1000, 'active', donor_golf) returning id into stated_misses;
  insert into public.listing_fitments(listing_id, make, model, year_start, year_end)
    values (stated_misses, 'Volkswagen', 'Golf R', 2010, 2013);
  insert into public.listings(seller_id, title, category, price_cents, status, source_car_id)
    values (seller, 'FitEvidence source only', 'engine', 1000, 'active', donor_golf) returning id into source_only;
  insert into public.listings(seller_id, title, category, price_cents, status, source_car_id)
    values (seller, 'FitEvidence private source', 'engine', 1000, 'active', private_golf) returning id into private_source;
  insert into public.listings(seller_id, title, category, price_cents, status)
    values (seller, 'FitEvidence civic bounded', 'engine', 1000, 'active') returning id into civic_bounded;
  insert into public.listing_fitments(listing_id, make, model, year_start, year_end)
    values (civic_bounded, 'Honda', 'Civic', 2016, 2021);
  insert into public.listings(seller_id, title, category, price_cents, status)
    values (seller, 'FitEvidence civic open', 'engine', 1000, 'active') returning id into civic_open;
  insert into public.listing_fitments(listing_id, make, model)
    values (civic_open, 'Honda', 'Civic');

  -- The seller's own fitment covers the car, year included: a stated fit.
  select * into r from public.recommend_listings(viewer, 20) where id = stated_covers;
  if r.id is null or r.evidence <> 'seller_stated' or r.car_id is distinct from golf then
    raise exception 'FAIL 3: a part whose stated fitment covers the car is not a seller-stated fit for it (FT-2): %', row_to_json(r);
  end if;

  -- The years do not cover the car. Coming off the same model does not
  -- override the seller's own years: it is not a pick for the car at all.
  select count(*) into n from public.recommend_listings(viewer, 20) where id = stated_misses;
  if n <> 0 then
    select * into r from public.recommend_listings(viewer, 20) where id = stated_misses;
    raise exception 'FAIL 4: a part whose stated years do not cover the car was picked for it (FT-2, FT-4): %', row_to_json(r);
  end if;

  -- Off the same model with nothing stated: said as that, never as a fit.
  select * into r from public.recommend_listings(viewer, 20) where id = source_only;
  if r.id is null or r.evidence <> 'source_model' or r.car_id is distinct from golf then
    raise exception 'FAIL 5: a part off the same model must be source_model, never a fit (FT-2, FT-4): %', row_to_json(r);
  end if;

  -- A private source car is not evidence, as in the Marketplace.
  select count(*) into n from public.recommend_listings(viewer, 20) where id = private_source;
  if n <> 0 then raise exception 'FAIL 6: a private source car was used as evidence (FT-1)'; end if;

  -- A car with no year matches only fitment with no year limits.
  select count(*) into n from public.recommend_listings(viewer, 20) where id = civic_bounded;
  if n <> 0 then raise exception 'FAIL 7: year-limited fitment was called a fit for a car with no year (FT-2)'; end if;
  select * into r from public.recommend_listings(viewer, 20) where id = civic_open;
  if r.id is null or r.evidence <> 'seller_stated' or r.car_id is distinct from civic then
    raise exception 'FAIL 8: fitment with no year limits must cover a car with no year (FT-2): %', row_to_json(r);
  end if;

  -- A stated fit ranks above a same-model part.
  select count(*) into n
  from public.recommend_listings(viewer, 20) a, public.recommend_listings(viewer, 20) b
  where a.id = stated_covers and b.id = source_only and a.score > b.score;
  if n <> 1 then raise exception 'FAIL 9: a seller-stated fit must outrank a same-model part (FT-1)'; end if;

  -- Only the four kinds are ever returned.
  select count(*) into n from public.recommend_listings(viewer, 20)
   where evidence is null or evidence not in ('seller_stated', 'source_model', 'saved_alike', 'popular');
  if n <> 0 then raise exception 'FAIL 10: recommend_listings returned an unknown kind of evidence (FT-3)'; end if;

  raise notice 'recommend_fit_evidence_guard: all checks passed';
end $$;
rollback;
