-- No protection return on a part that was never sent (20261220120000): the
-- buyer can't send back what they never received, and a return under way
-- holds back the dispute's own refunds.
begin;

do $$
declare
  seller uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  l uuid;
  o uuid;
  item uuid;
  r jsonb;
begin
  insert into auth.users(id, email) values
    (seller, 'return-sent-seller@example.test'), (buyer, 'return-sent-buyer@example.test');
  insert into public.listings(seller_id, title, category, price_cents, shipping_cents, currency, status)
  values (seller, 'Return sent fixture', 'engine', 5000, 500, 'USD', 'sold') returning id into l;

  -- 1. Never dispatched: an item-not-received case on a paid order.
  insert into public.orders(buyer_id, seller_id, status, pre_dispute_status, dispute_category, dispute_reason, disputed_at, disputed_by,
                            subtotal_cents, shipping_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'disputed', 'paid', 'item_not_received', 'Never came', now(), buyer, 5000, 500, 550, 5500, 'USD')
  returning id into o;
  insert into public.order_items(order_id, listing_id, title, price_cents, shipping_cents)
  values (o, l, 'Return sent fixture', 5000, 500) returning id into item;
  r := public.create_protection_return(o, seller, array[item], 7);
  if coalesce((r->>'ok')::boolean, false) or r->>'code' <> 'not_sent' or exists (select 1 from public.returns where order_id = o) then
    raise exception 'FAIL 1: a return was started on a part never sent: %', r;
  end if;

  -- 2. Sent, but the buyer says it never arrived: still nothing to send back.
  update public.orders set pre_dispute_status = 'shipped' where id = o;
  r := public.create_protection_return(o, seller, array[item], 7);
  if coalesce((r->>'ok')::boolean, false) or r->>'code' <> 'not_sent' then
    raise exception 'FAIL 2: a return was started on a part that never arrived: %', r;
  end if;

  -- 3. Delivered and not as described: the return starts.
  insert into public.orders(buyer_id, seller_id, status, pre_dispute_status, dispute_category, dispute_reason, disputed_at, disputed_by,
                            subtotal_cents, shipping_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'disputed', 'delivered', 'item_not_as_described', 'Wrong size', now(), buyer, 5000, 500, 550, 5500, 'USD')
  returning id into o;
  insert into public.order_items(order_id, listing_id, title, price_cents, shipping_cents)
  values (o, l, 'Return sent fixture', 5000, 500) returning id into item;
  r := public.create_protection_return(o, seller, array[item], 7);
  if not coalesce((r->>'ok')::boolean, false) then
    raise exception 'FAIL 3: a return on a delivered part was refused: %', r;
  end if;
  raise notice 'all return needs a sent part checks passed';
end $$;

rollback;
