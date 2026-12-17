-- No protection return while a refund is on its way (20261221170000): the
-- order's money is already going back, so asking for the part as well would
-- start a second refund. create_protection_return refuses, under the order
-- lock, while a refund on the order is in flight or an accepted refund
-- offer is claimed, and still starts a return once neither is so.
begin;

create function pg_temp.disputed_order(p_buyer uuid, p_seller uuid, p_listing uuid)
returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.orders(buyer_id, seller_id, status, pre_dispute_status, dispute_category, dispute_reason, disputed_at, disputed_by,
                            subtotal_cents, shipping_cents, platform_fee_cents, total_cents, currency)
  values (p_buyer, p_seller, 'disputed', 'delivered', 'item_not_as_described', 'Wrong size', now(), p_buyer, 5000, 500, 550, 5500, 'USD')
  returning id into v;
  insert into public.order_items(order_id, listing_id, title, price_cents, shipping_cents)
  values (v, p_listing, 'Refund in flight fixture', 5000, 500);
  return v;
end $$;

grant execute on all routines in schema pg_temp to public;

do $$
declare
  seller uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  l uuid;
  o uuid;
  r jsonb;
begin
  insert into auth.users(id, email) values
    (seller, 'return-inflight-seller@example.test'), (buyer, 'return-inflight-buyer@example.test');
  insert into public.listings(seller_id, title, category, price_cents, shipping_cents, currency, status)
  values (seller, 'Refund in flight fixture', 'engine', 5000, 500, 'USD', 'sold') returning id into l;

  -- 1. A refund on its way: no return.
  o := pg_temp.disputed_order(buyer, seller, l);
  insert into public.refund_operations(order_id, request_key, idempotency_key, amount_cents, currency, remaining_before_cents, status, reason, requested_by, actor_role)
  values (o, 'admin:' || o, 'refund:order:' || o || ':2000', 2000, 'USD', 5500, 'provider_pending', 'partial', 'system', 'system');
  r := public.create_protection_return(o, seller, null, 7);
  if coalesce((r->>'ok')::boolean, false) or r->>'code' is distinct from 'refunding' or exists (select 1 from public.returns where order_id = o) then
    raise exception 'FAIL 1: a return started while a refund was on its way: %', r;
  end if;

  -- 2. An accepted refund offer claimed (its refund not yet started): no return.
  o := pg_temp.disputed_order(buyer, seller, l);
  perform set_config('session_replication_role', 'replica', true);
  update public.orders set refund_offer_cents = 2000, refund_offered_at = null where id = o;
  perform set_config('session_replication_role', 'origin', true);
  r := public.create_protection_return(o, seller, null, 7);
  if coalesce((r->>'ok')::boolean, false) or r->>'code' is distinct from 'refunding' then
    raise exception 'FAIL 2: a return started on a claimed refund offer: %', r;
  end if;

  -- 3. Neither: the return starts.
  o := pg_temp.disputed_order(buyer, seller, l);
  r := public.create_protection_return(o, seller, null, 7);
  if not coalesce((r->>'ok')::boolean, false) then
    raise exception 'FAIL 3: a return with no refund on its way was refused: %', r;
  end if;
  raise notice 'all return while refunding checks passed';
end $$;

rollback;
