-- What the car picker shows first is data on the catalogue
-- (20261229090000_car_picker_order.sql). Transactional; disposable local
-- database only.
--
-- Holds: visitors and members can read picker_order and can't write it; a
-- place is a positive number; and the order changes nothing a car is matched
-- by: the Marketplace's read answers the same for a car whose make and model
-- have a place and one whose have none.
begin;

do $$
declare
  v_seller uuid := gen_random_uuid();
  v_make bigint;
  v_model bigint;
  before_order text;
  after_order text;
  touched integer;
begin
  insert into public.catalog_makes (name, source) values ('Zzmake', 'guard') returning id into v_make;
  insert into public.catalog_models (make_id, name, source) values (v_make, 'Zzmodel', 'guard') returning id into v_model;

  -- 1. A place is a positive number.
  begin
    update public.catalog_models set picker_order = 0 where id = v_model;
    raise exception 'FAIL 1: a model took place 0 among the ones shown first';
  exception when check_violation then null;
  end;
  begin
    update public.catalog_makes set picker_order = -1 where id = v_make;
    raise exception 'FAIL 1: a make took place -1 among the ones shown first';
  exception when check_violation then null;
  end;

  -- 2. The same parts are read whether the car's make and model have a place or not.
  insert into auth.users(id, email) values (v_seller, 'car-picker-order@drvn.test');
  insert into public.profiles(id, username) values (v_seller, 'car_picker_order_seller')
    on conflict (id) do update set username = excluded.username;
  insert into public.listings(seller_id, title, category, condition, price_cents, currency, status)
  values (v_seller, 'zzpo_part', 'performance', 'used', 1000, 'USD', 'active');
  insert into public.listing_fitments(listing_id, make, model)
  select id, 'Zzmake', 'Zzmodel' from public.listings where seller_id = v_seller;
  select string_agg(p.title, ',' order by p.title) into before_order
  from public.marketplace_page(p_vehicle => v_make || '-' || v_model, p_limit => 100) p where p.seller_id = v_seller;
  update public.catalog_makes set picker_order = 1 where id = v_make;
  update public.catalog_models set picker_order = 1 where id = v_model;
  select string_agg(p.title, ',' order by p.title) into after_order
  from public.marketplace_page(p_vehicle => v_make || '-' || v_model, p_limit => 100) p where p.seller_id = v_seller;
  if before_order is distinct from 'zzpo_part' or after_order is distinct from before_order then
    raise exception 'FAIL 2: the read answered % before the order and % after', before_order, after_order;
  end if;

  -- 3. Anyone reads the order; nobody but DRVN writes it.
  perform set_config('role', 'anon', true);
  if (select picker_order from public.catalog_models where id = v_model) is distinct from 1 then
    raise exception 'FAIL 3: a visitor can''t read the order';
  end if;
  perform set_config('role', 'authenticated', true);
  update public.catalog_models set picker_order = 2 where id = v_model;
  get diagnostics touched = row_count;
  perform set_config('role', 'none', true);
  if touched <> 0 then
    raise exception 'FAIL 3: a member changed the order';
  end if;

  raise notice 'all car picker order checks passed';
end $$;

rollback;
