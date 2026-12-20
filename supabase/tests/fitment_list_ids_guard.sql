-- Guard for 20261229110000_fitment_list_ids.sql. Run on a throwaway or local
-- database only.
--
-- Holds: a fitment row is tied to the row of the list its words name, in any
-- capitals; words the list doesn't have leave it with no ids; changed words
-- move or drop the tie; ids a caller sends never win over the words; a
-- seller's own save ties its rows; and the
-- words, which every read goes by, are stored as they were sent.
begin;

do $$
declare
  v_seller uuid := gen_random_uuid();
  v_listing uuid;
  v_make bigint;
  v_model bigint;
  v_other bigint;
  r record;
begin
  insert into public.catalog_makes(name, source) values ('Zzmake', 'drvn_curated') returning id into v_make;
  insert into public.catalog_models(make_id, name, source) values (v_make, 'Coupe', 'drvn_curated') returning id into v_model;
  insert into public.catalog_models(make_id, name, source) values (v_make, 'Coupe RS', 'drvn_curated') returning id into v_other;
  insert into auth.users(id, email) values (v_seller, 'fitment-list-ids@drvn.test');
  insert into public.profiles(id, username) values (v_seller, 'fitment_list_ids')
    on conflict (id) do update set username = excluded.username;
  insert into public.listings(seller_id, title, category, condition, price_cents, currency, status)
  values (v_seller, 'zzfli', 'performance', 'used', 1000, 'USD', 'active') returning id into v_listing;

  -- 1. Tied by its words, in any capitals; the words stay as sent.
  insert into public.listing_fitments(listing_id, make, model) values (v_listing, 'ZZMAKE', 'coupe') returning * into r;
  if r.catalog_make_id is distinct from v_make or r.catalog_model_id is distinct from v_model or r.make <> 'ZZMAKE' or r.model <> 'coupe' then
    raise exception 'FAIL 1: a listed car was not tied by its words: %', r;
  end if;

  -- 2. Changed words move the tie.
  update public.listing_fitments set model = 'Coupe RS' where id = r.id returning * into r;
  if r.catalog_model_id is distinct from v_other then raise exception 'FAIL 2: changed words kept the old car: %', r; end if;

  -- 3. Words the list doesn't have have no ids, not even the make's.
  update public.listing_fitments set model = 'Coupe R' where id = r.id returning * into r;
  if r.catalog_make_id is not null or r.catalog_model_id is not null then raise exception 'FAIL 3: a car that is not listed has ids: %', r; end if;

  -- 4. Ids sent with other words, or written on their own, never win.
  insert into public.listing_fitments(listing_id, make, model, catalog_make_id, catalog_model_id)
  values (v_listing, 'Zzmake', 'Coupe', v_make, v_other) returning * into r;
  if r.catalog_model_id is distinct from v_model then raise exception 'FAIL 4: sent ids won over the words: %', r; end if;
  update public.listing_fitments set catalog_model_id = v_other where id = r.id returning * into r;
  if r.catalog_model_id is distinct from v_model then raise exception 'FAIL 4: ids written alone won over the words: %', r; end if;

  -- 5. Every row in the database agrees with its words.
  if exists (
    select 1 from public.listing_fitments f
    left join public.catalog_makes m on lower(m.name) = lower(f.make)
    left join public.catalog_models mo on mo.make_id = m.id and lower(mo.name) = lower(f.model)
    where f.catalog_model_id is distinct from mo.id
  ) then raise exception 'FAIL 5: a row''s ids do not say what its words say'; end if;

  -- 6. A seller's own save, as the app sends it.
  perform set_config('request.jwt.claims', json_build_object('sub', v_seller, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select id into v_listing from public.listings where title = 'zzfli';
  perform public.update_listing_atomic(v_listing, (select updated_at from public.listings where id = v_listing), 
    '{"title":"zzfli","category":"performance","condition":"used","price_cents":1000,"shipping_cents":0,"shipping_mode":"flat","allows_collection":true}'::jsonb, null,
    '[{"make":"Zzmake","model":"Coupe RS","year_start":2010,"year_end":null},{"make":"Zzmake","model":"One-off"}]'::jsonb, '[]'::jsonb);
  perform set_config('role', 'none', true);
  if (select array_agg(catalog_model_id order by model) from public.listing_fitments where listing_id = v_listing) is distinct from array[v_other, null::bigint] then
    raise exception 'FAIL 6: a seller''s save did not tie its rows';
  end if;

  raise notice 'all fitment list ids checks passed';
end $$;

rollback;
