-- The list of cars, cleaned and filled in (migration
-- 20261229100000_catalog_gaps.sql). Transactional; disposable local database only.
--
-- Holds: every read that matches a car to a part, and the one that ties typed
-- words to the list, answers the same when a make's or model's capitals
-- change, and a hidden row still matches. A part for a plain model does not
-- fit its performance model, nor the other way round. Only DRVN writes.
begin;

do $$
declare
  v_seller uuid := gen_random_uuid();
  v_viewer uuid := gen_random_uuid();
  v_make bigint; v_plain bigint; v_fast bigint;
  answers text[] := '{}'; answer text; step text; touched integer;
begin
  insert into public.catalog_makes (name, source) values ('Zzmake', 'guard') returning id into v_make;
  insert into public.catalog_models (make_id, name, source) values (v_make, 'Zzplain', 'guard') returning id into v_plain;
  insert into public.catalog_models (make_id, name, source) values (v_make, 'Zzplain rs', 'guard') returning id into v_fast;
  insert into auth.users(id, email) values (v_seller, 'catalog-gaps-seller@drvn.test'), (v_viewer, 'catalog-gaps-viewer@drvn.test');
  insert into public.profiles(id, username) values (v_seller, 'catalog_gaps_seller'), (v_viewer, 'catalog_gaps_viewer')
    on conflict (id) do update set username = excluded.username;
  insert into public.listings(seller_id, title, category, condition, price_cents, currency, status)
  values (v_seller, 'zzgap_plain', 'performance', 'used', 1000, 'USD', 'active'),
         (v_seller, 'zzgap_fast', 'performance', 'used', 1000, 'USD', 'active');
  insert into public.listing_fitments(listing_id, make, model)
  select id, 'zZmAkE', case title when 'zzgap_plain' then 'zZpLaIn' else 'zZpLaIn Rs' end from public.listings where seller_id = v_seller;
  perform set_config('request.jwt.claims', json_build_object('sub', v_viewer, 'role', 'authenticated')::text, true);

  foreach step in array array['as it was', 'other capitals', 'hidden'] loop
    if step = 'other capitals' then
      update public.catalog_makes set name = 'ZZMAKE' where id = v_make;
      update public.catalog_models set name = upper(name) where make_id = v_make;
    elsif step = 'hidden' then
      update public.catalog_models set hidden = true where make_id = v_make;
    end if;
    select concat_ws(' / ',
      -- The Marketplace's read, for each of the two cars and for the make alone.
      (select string_agg(p.title, ',' order by p.title) from public.marketplace_page(p_vehicle => v_make || '-' || v_plain, p_limit => 100) p),
      (select string_agg(p.title, ',' order by p.title) from public.marketplace_page(p_vehicle => v_make || '-' || v_fast, p_limit => 100) p),
      -- Home's two reads of the same car: its wall, and which kinds it has.
      (select string_agg(p.title, ',' order by p.title) from public.marketplace_page(p_vehicle => v_make || '-' || v_fast, p_fit => false, p_fit_via => 'stated', p_not_seller => v_viewer, p_sort => 'newest', p_limit => 25) p),
      (select k.kinds::text || k.complete from public.home_car_kinds(array['performance/'], v_make, v_fast, 0) k),
      -- matchCatalogByName (src/lib/vehicles/catalog.ts): ilike, with nothing to escape here.
      (select count(*)::text from public.catalog_models mo join public.catalog_makes m on m.id = mo.make_id
        where m.name ilike 'zzmake' and mo.name ilike 'zzplain rs' and mo.id = v_fast)) into answer;
    answers := answers || answer;
    if answer is distinct from 'zzgap_plain / zzgap_fast / zzgap_fast / {performance/}true / 1' then
      raise exception 'FAIL 1: %: the reads answered %', step, answer;
    end if;
  end loop;

  -- 2. Nothing hidden is among the popular ones.
  if exists (select 1 from public.catalog_models where hidden and picker_order is not null) then
    raise exception 'FAIL 2: a hidden row is among the popular ones';
  end if;

  -- 3. A member changes nothing.
  perform set_config('role', 'authenticated', true);
  update public.catalog_models set hidden = false where id = v_fast;
  get diagnostics touched = row_count;
  perform set_config('role', 'none', true);
  if touched <> 0 then
    raise exception 'FAIL 3: a member changed the list of cars';
  end if;

  raise notice 'all catalogue gap checks passed';
end $$;

rollback;
