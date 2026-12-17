-- A seller Stripe says is payable keeps their sale (20261221150000): when
-- the payout deadline pass reads the account again before cancelling and
-- finds payouts on, release_payout_deadline_claim lets the claimed order go
-- (it can be dispatched again), but only while payouts are on as stored and
-- no deadline refund was ever reserved for it.
begin;

create function pg_temp.sale(p_buyer uuid, p_seller uuid, p_listing uuid)
returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (p_buyer, p_seller, 'paid', 10000, 1000, 10000, 'USD') returning id into v;
  insert into public.order_items(order_id, listing_id, title, price_cents, shipping_cents)
  values (v, p_listing, 'Sold part', 10000, 0);
  insert into public.payments(order_id, provider, provider_reference, status, amount_cents, currency)
  values (v, 'stripe', 'pi_' || replace(v::text, '-', ''), 'succeeded', 10000, 'USD');
  insert into public.transfer_intents(order_id, seller_id, amount_cents, currency, status, created_at)
  values (v, p_seller, 9000, 'USD', 'holding', now() - interval '15 days');
  insert into private.payout_deadline_cancellations(order_id, seller_id) values (v, p_seller);
  return v;
end $$;

-- This guard's own helper is called by the block below. A new function is
-- closed by default (architecture plan 2, item A3), so it is opened here.
grant execute on all routines in schema pg_temp to public;

do $$
declare
  seller uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  l1 uuid;
  l2 uuid;
  o1 uuid;
  o2 uuid;
  r jsonb;
begin
  insert into auth.users(id, email) values
    (seller, 'deadline-recheck-seller@example.test'), (buyer, 'deadline-recheck-buyer@example.test');
  insert into public.listings(seller_id, title, category, price_cents, shipping_cents, status)
  values (seller, 'Recheck turbo', 'performance', 10000, 0, 'sold') returning id into l1;
  insert into public.listings(seller_id, title, category, price_cents, shipping_cents, status)
  values (seller, 'Recheck intercooler', 'performance', 10000, 0, 'sold') returning id into l2;
  o1 := pg_temp.sale(buyer, seller, l1);
  o2 := pg_temp.sale(buyer, seller, l2);

  -- 1. Payouts still off as stored: the claim stays.
  r := public.release_payout_deadline_claim(o1);
  if coalesce((r->>'released')::boolean, false) or not private.payout_deadline_open_claim(o1) then
    raise exception 'FAIL 1: a claim was released while payouts are off: %', r;
  end if;

  -- 2. Stripe says payable (stored by the fresh read): the claim goes.
  update public.profiles set payouts_enabled = true where id = seller;
  r := public.release_payout_deadline_claim(o1);
  if not coalesce((r->>'released')::boolean, false) or private.payout_deadline_open_claim(o1) then
    raise exception 'FAIL 2: a payable seller''s claim was kept: %', r;
  end if;

  -- 3. A deadline refund already reserved: never released.
  insert into public.refund_operations(order_id, request_key, idempotency_key, amount_cents, currency, remaining_before_cents, status, reason, requested_by, actor_role)
  values (o2, 'payout_deadline:' || o2, 'refund:order:' || o2 || ':10000', 10000, 'USD', 10000, 'requested', 'deadline', 'system', 'system');
  r := public.release_payout_deadline_claim(o2);
  if coalesce((r->>'released')::boolean, false) or not private.payout_deadline_open_claim(o2) then
    raise exception 'FAIL 3: a claim with a reserved deadline refund was released: %', r;
  end if;
  raise notice 'all payout deadline recheck checks passed';
end $$;

rollback;
