-- The garage catalogue holds the Hyundai Genesis Coupe
-- (20261223140000_catalog_genesis_coupe.sql). Transactional; disposable
-- local database only.
--
-- Holds: there is exactly one Hyundai "Genesis Coupe" in catalog_models;
-- typed words "Hyundai" / "Genesis Coupe" find it the way matchCatalogByName
-- does (case-insensitive, whole name); and a 2013 car pointed at it is read by
-- the Marketplace's read, as Home calls it for one car, as "hyundai / genesis
-- coupe": a part stated for the Genesis Coupe 2010-2016 is on the page and a
-- part stated only for the Genesis saloon is not.
begin;

do $$
declare
  v_seller uuid := gen_random_uuid();
  v_make bigint;
  v_model bigint;
  got text;
begin
  -- 1. One row, under Hyundai.
  select mo.make_id, mo.id into v_make, v_model
  from public.catalog_models mo join public.catalog_makes m on m.id = mo.make_id
  where lower(m.name) = 'hyundai' and lower(mo.name) = 'genesis coupe';
  if v_model is null then
    raise exception 'FAIL 1: the catalogue has no Hyundai Genesis Coupe (20261223140000)';
  end if;
  if (select count(*) from public.catalog_models mo join public.catalog_makes m on m.id = mo.make_id
      where lower(m.name) = 'hyundai' and lower(mo.name) = 'genesis coupe') <> 1 then
    raise exception 'FAIL 1: more than one Hyundai Genesis Coupe in the catalogue';
  end if;

  -- 2. Typed words find it as matchCatalogByName does (ilike, no wildcards).
  if (select mo.id from public.catalog_models mo join public.catalog_makes m on m.id = mo.make_id
      where m.name ilike 'HYUNDAI' and mo.make_id = m.id and mo.name ilike 'genesis coupe') is distinct from v_model then
    raise exception 'FAIL 2: "Hyundai" / "Genesis Coupe" typed does not find the catalogue row';
  end if;

  -- 3. A 2013 car pointed at it reads as hyundai / genesis coupe.
  insert into auth.users(id, email) values (v_seller, 'catalog-genesis-seller@drvn.test');
  insert into public.profiles(id, username) values (v_seller, 'catalog_genesis_seller')
    on conflict (id) do update set username = excluded.username;
  insert into public.listings(seller_id, title, category, condition, price_cents, currency, status)
  values (v_seller, 'zzgc_coupe', 'performance', 'used', 1000, 'USD', 'active'),
         (v_seller, 'zzgc_saloon', 'performance', 'used', 1001, 'USD', 'active');
  insert into public.listing_fitments(listing_id, make, model, year_start, year_end)
  select id, 'Hyundai', 'Genesis Coupe', 2010, 2016 from public.listings where title = 'zzgc_coupe' and seller_id = v_seller
  union all
  select id, 'Hyundai', 'Genesis', 2009, 2014 from public.listings where title = 'zzgc_saloon' and seller_id = v_seller;

  perform set_config('role', 'anon', true);
  select coalesce(string_agg(p.title, ',' order by p.title), '') into got
  from public.marketplace_page(p_vehicle => v_make || '-' || v_model, p_vyear => 2013, p_fit_via => 'stated', p_limit => 100) p
  where p.seller_id = v_seller;
  perform set_config('role', 'none', true);
  if got <> 'zzgc_coupe' then
    raise exception 'FAIL 3: a 2013 Hyundai Genesis Coupe read %, expected zzgc_coupe only', got;
  end if;

  raise notice 'all catalog genesis coupe checks passed';
end $$;

rollback;
