-- Where a return was to go, and whether its parcel travels on DRVN's own
-- label (20261221250000): the tracking pass ties a carrier's "delivered" to
-- a return only by these, never by timing alone.
begin;

do $$
declare
  seller uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  o uuid;
  ret uuid;
  other_ret uuid;
  own_label uuid;
  buyer_tracked uuid;
  r jsonb;
begin
  insert into auth.users(id, email) values (seller, 'dest-seller@example.test'), (buyer, 'dest-buyer@example.test');
  insert into public.seller_fulfillment_profiles(seller_id, ship_from_name, street1, city, postal_code, country)
  values (seller, 'Seller', '1 Ship St', 'Reno', '89501', 'US');
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'delivered', 10000, 1000, 10000, 'USD') returning id into o;
  insert into public.returns(order_id, requested_by, return_type, reason, responsibility, status, refund_amount_cents)
  values (o, buyer, 'shop_policy', 'x', 'buyer', 'requested', 10000) returning id into ret;
  insert into public.returns(order_id, requested_by, return_type, reason, responsibility, status, refund_amount_cents)
  values (o, buyer, 'protection', 'y', 'seller', 'requested', 10000) returning id into other_ret;

  insert into public.shipments(order_id, direction, return_id, fulfillment_type, carrier, tracking_code, status, label_reference)
  values (o, 'return', ret, 'drvn_shipping', 'USPS', 'T-LABEL', 'in_transit', 'lbl_1') returning id into own_label;
  insert into public.return_label_requests(return_id, provider, rated, shipment_id, completed_at, label)
  values (ret, 'easypost', '{}'::jsonb, own_label, now(), '{}'::jsonb);
  insert into public.shipments(order_id, direction, return_id, fulfillment_type, carrier, tracking_code, status)
  values (o, 'return', other_ret, 'seller_arranged', 'UPS', 'T-BUYER', 'in_transit') returning id into buyer_tracked;

  -- 1. No return address: the ship-from address.
  r := public.return_delivery_destination(ret, own_label);
  if r->>'postal_code' is distinct from '89501' or r->>'city' is distinct from 'Reno' or r->>'country' is distinct from 'US' then
    raise exception 'FAIL 1: the ship-from address was not used: %', r;
  end if;
  -- 2. A DRVN label issued for this return.
  if not coalesce((r->>'drvn_label')::boolean, false) then raise exception 'FAIL 2: DRVN''s own label was not recognised: %', r; end if;
  -- 3. Not for another return's parcel, nor one the buyer tracks themselves.
  if coalesce((public.return_delivery_destination(other_ret, own_label)->>'drvn_label')::boolean, false) then
    raise exception 'FAIL 3a: another return''s label counted';
  end if;
  if coalesce((public.return_delivery_destination(other_ret, buyer_tracked)->>'drvn_label')::boolean, false) then
    raise exception 'FAIL 3b: a parcel the buyer tracks counted as DRVN''s label';
  end if;
  -- 4. A return address set: it, in full.
  update public.seller_fulfillment_profiles
     set return_street1 = '9 Return Rd', return_city = 'Sparks', return_postal_code = '89431', return_country = 'US'
   where seller_id = seller;
  r := public.return_delivery_destination(ret, own_label);
  if r->>'postal_code' is distinct from '89431' or r->>'city' is distinct from 'Sparks' then
    raise exception 'FAIL 4: the return address was not used: %', r;
  end if;
  -- 5. Only the server reads it.
  if has_function_privilege('authenticated', 'public.return_delivery_destination(uuid,uuid)', 'execute') then
    raise exception 'FAIL 5: members can read a seller''s return address';
  end if;
  raise notice 'all return delivery destination checks passed';
end $$;

rollback;
