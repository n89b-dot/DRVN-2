-- Where a return was to go, and whether its parcel travels on DRVN's own
-- label (20261222010000): the tracking pass ties a carrier's "delivered" to
-- a return only by these, never by timing alone. The address is the one the
-- return was authorized for, kept on the return: the seller changing their
-- address later never changes the verdict.
begin;

do $$
declare
  seller uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  o uuid;
  ret uuid;
  other_ret uuid;
  later_ret uuid;
  own_label uuid;
  buyer_tracked uuid;
  r jsonb;
begin
  insert into auth.users(id, email) values (seller, 'dest-seller@example.test'), (buyer, 'dest-buyer@example.test');
  insert into public.seller_fulfillment_profiles(seller_id, ship_from_name, street1, city, state, postal_code, country)
  values (seller, 'Seller', '1 Ship St', 'Reno', 'NV', '89501', 'US');
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'delivered', 10000, 1000, 10000, 'USD') returning id into o;
  insert into public.returns(order_id, requested_by, return_type, reason, responsibility, status, refund_amount_cents)
  values (o, buyer, 'shop_policy', 'x', 'buyer', 'requested', 10000) returning id into ret;
  insert into public.returns(order_id, requested_by, return_type, reason, responsibility, status, refund_amount_cents)
  values (o, buyer, 'protection', 'y', 'seller', 'awaiting_shipment', 10000) returning id into other_ret;

  insert into public.shipments(order_id, direction, return_id, fulfillment_type, carrier, tracking_code, status, label_reference)
  values (o, 'return', ret, 'drvn_shipping', 'USPS', 'T-LABEL', 'in_transit', 'lbl_1') returning id into own_label;
  insert into public.return_label_requests(return_id, provider, rated, shipment_id, completed_at, label)
  values (ret, 'easypost', '{}'::jsonb, own_label, now(), '{}'::jsonb);
  insert into public.shipments(order_id, direction, return_id, fulfillment_type, carrier, tracking_code, status)
  values (o, 'return', other_ret, 'seller_arranged', 'UPS', 'T-BUYER', 'in_transit') returning id into buyer_tracked;

  -- 1. Not authorized yet: no destination.
  r := public.return_delivery_destination(ret, own_label);
  if r->>'postal_code' is not null then raise exception 'FAIL 1: a return not yet authorized has a destination: %', r; end if;

  -- 2. Authorized with no return address: the ship-from address, kept.
  update public.returns set status = 'approved', approved_at = now() where id = ret;
  r := public.return_delivery_destination(ret, own_label);
  if r->>'postal_code' is distinct from '89501' or r->>'city' is distinct from 'Reno'
     or r->>'state' is distinct from 'NV' or r->>'country' is distinct from 'US' then
    raise exception 'FAIL 2: the ship-from address was not kept on authorization: %', r;
  end if;
  -- 3. A DRVN label issued for this return.
  if not coalesce((r->>'drvn_label')::boolean, false) then raise exception 'FAIL 3: DRVN''s own label was not recognised: %', r; end if;
  -- 4. Not for another return's parcel, nor one the buyer tracks themselves.
  if coalesce((public.return_delivery_destination(other_ret, own_label)->>'drvn_label')::boolean, false) then
    raise exception 'FAIL 4a: another return''s label counted';
  end if;
  if coalesce((public.return_delivery_destination(other_ret, buyer_tracked)->>'drvn_label')::boolean, false) then
    raise exception 'FAIL 4b: a parcel the buyer tracks counted as DRVN''s label';
  end if;

  -- 5. The seller changes their address afterwards: the authorized one stands.
  update public.seller_fulfillment_profiles
     set return_street1 = '9 Return Rd', return_city = 'Sparks', return_state = 'NV', return_postal_code = '89431', return_country = 'US',
         postal_code = '10001', city = 'New York', state = 'NY'
   where seller_id = seller;
  r := public.return_delivery_destination(ret, own_label);
  if r->>'postal_code' is distinct from '89501' or r->>'city' is distinct from 'Reno' then
    raise exception 'FAIL 5: a later address change moved an authorized return''s destination: %', r;
  end if;
  update public.returns set status = 'awaiting_shipment' where id = ret;
  update public.returns set status = 'in_transit', shipped_at = now() where id = ret;
  if (public.return_delivery_destination(ret, own_label))->>'postal_code' is distinct from '89501' then
    raise exception 'FAIL 5b: shipping restamped the destination';
  end if;

  -- 6. A return authorized after the change goes to the return address, in full.
  insert into public.returns(order_id, requested_by, return_type, reason, responsibility, status, refund_amount_cents)
  values (o, buyer, 'protection', 'z', 'seller', 'awaiting_shipment', 10000) returning id into later_ret;
  r := public.return_delivery_destination(later_ret, buyer_tracked);
  if r->>'postal_code' is distinct from '89431' or r->>'city' is distinct from 'Sparks' or r->>'state' is distinct from 'NV' then
    raise exception 'FAIL 6: the return address was not used: %', r;
  end if;

  -- 7. Only the server reads it.
  if has_function_privilege('authenticated', 'public.return_delivery_destination(uuid,uuid)', 'execute') then
    raise exception 'FAIL 7: members can read a seller''s return address';
  end if;
  raise notice 'all return delivery destination checks passed';
end $$;

rollback;
