-- Changing how a listing ships ends its live offers (20261221140000): an
-- offer was made against the old way, so it can't be accepted under the new
-- one. The buyer gets the notice an offer DRVN ended carries, the seller
-- isn't told a buyer walked away, and acceptance re-checks the shipping
-- under the listing lock.
begin;

create function pg_temp.act(p_member uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true), set_config('request.jwt.claims', jsonb_build_object('sub', p_member, 'role', 'authenticated')::text, true);
$$;

create function pg_temp.code(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return sqlstate;
end $$;

grant execute on all routines in schema pg_temp to public;

do $$
declare
  seller uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  part uuid := gen_random_uuid();
  part2 uuid := gen_random_uuid();
  o1 uuid := gen_random_uuid();
  o2 uuid := gen_random_uuid();
  r jsonb;
  c text;
begin
  insert into auth.users(id, email) values
    (seller, 'ship-change-seller@example.test'), (buyer, 'ship-change-buyer@example.test');
  insert into public.listings(id, seller_id, title, category, price_cents, shipping_cents, status)
  values (part, seller, 'Ship change turbo', 'performance', 100000, 1500, 'active'),
         (part2, seller, 'Ship change intercooler', 'performance', 50000, 1500, 'active');

  perform pg_temp.act(buyer);
  r := public.offer_open(o1, part, 70000, null);
  r := public.offer_open(o2, part2, 40000, null);
  if (select count(*) from public.offers where id in (o1, o2) and status = 'open') <> 2 then
    raise exception 'FAIL 0: the offers did not open';
  end if;

  -- 1. The seller changes the part to DRVN Shipping: the offer ends.
  perform pg_temp.act(seller);
  update public.listings
     set shipping_mode = 'drvn', shipping_cents = 0, weight_oz = 80, length_in = 20, width_in = 12, height_in = 10
   where id = part;
  perform set_config('role', 'none', true);
  if (select status || ':' || coalesce(ended_reason, '-') from public.offers where id = o1) <> 'withdrawn:shipping_changed' then
    raise exception 'FAIL 1: the offer stayed live after the shipping changed: %',
      (select status || ':' || coalesce(ended_reason, '-') from public.offers where id = o1);
  end if;
  if not exists (select 1 from public.offer_rounds where offer_id = o1 and actor_role = 'system' and kind = 'withdraw') then
    raise exception 'FAIL 2: the ending was not recorded as a round';
  end if;
  if not exists (select 1 from public.notifications where user_id = buyer and kind = 'offer_listing_withdrawn') then
    raise exception 'FAIL 3: the buyer was not told the offer ended';
  end if;
  if exists (select 1 from public.notifications where user_id = seller and kind = 'offer_withdrawn') then
    raise exception 'FAIL 4: the seller was told the buyer withdrew';
  end if;

  -- 2. A change that is not to how it ships leaves the other offer alone.
  perform pg_temp.act(seller);
  update public.listings set title = 'Ship change intercooler, front mount' where id = part2;
  perform set_config('role', 'none', true);
  if (select status from public.offers where id = o2) <> 'open' then
    raise exception 'FAIL 5: an edit that did not change the shipping ended an offer';
  end if;

  -- 3. Acceptance re-checks under the lock: with the mode changed behind the
  --    trigger's back, the seller still can't accept.
  perform set_config('session_replication_role', 'replica', true);
  update public.listings
     set shipping_mode = 'drvn', shipping_cents = 0, weight_oz = 80, length_in = 20, width_in = 12, height_in = 10
   where id = part2;
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.act(seller);
  c := pg_temp.code(format('select public.offer_move(%L, ''accept'', null, ''ship-change-accept-1'', 1)', o2));
  perform set_config('role', 'none', true);
  if c = 'ok' or exists (select 1 from public.orders where origin_offer_id = o2) then
    raise exception 'FAIL 6: an offer was accepted on a part that now uses DRVN Shipping (%)', c;
  end if;
  raise notice 'all offer shipping change checks passed';
end $$;

rollback;
