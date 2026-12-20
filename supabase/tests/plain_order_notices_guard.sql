-- Order notices in plain words (20261223120000, walk-through issue 11), from
-- the refund itself and the cause DRVN recorded (20261226090000, review
-- findings 4 and 14).
--   1. A checkout that ended before anyone paid tells the seller nothing and
--      the buyer "Your checkout ended": only that the hold was released,
--      never the system reason, never that anything is back on sale.
--   2. A buyer who ended it by starting checkout again is told nothing.
--   3. A refund's notices are plain titles by cause, with no body and no
--      system reason. The cause is who asked for the refund, as DRVN wrote
--      it: a seller's cancel reason that reads like the bank's or like the
--      payout deadline's gets the ordinary words.
-- Every refund here runs the real operation: reserved, confirmed by the
-- provider, settled. One session, rolled back.

begin;

-- Reserve a refund, have the provider confirm it, settle it.
create function pg_temp.refund(p_order uuid, p_amount integer, p_reason text, p_by text, p_role text, p_external boolean default false)
returns uuid language plpgsql as $$
declare r jsonb; op uuid;
begin
  r := public.begin_refund_operation(p_order, p_amount, p_reason, p_by, p_role, false, null, null, null, p_external);
  if not coalesce((r->>'ok')::boolean, false) then raise exception 'fixture: refund reservation failed: %', r; end if;
  op := (r->>'operation_id')::uuid;
  if not p_external then
    update public.refund_operations set status = 'provider_succeeded', refund_reference = 're_' || replace(op::text, '-', '') where id = op;
  end if;
  r := public.settle_refund_operation(op);
  if not coalesce((r->>'ok')::boolean, false) then raise exception 'fixture: settlement failed: %', r; end if;
  return op;
end $$;

grant execute on all routines in schema pg_temp to public;

do $$
declare
  buyer uuid := gen_random_uuid();
  seller uuid := gen_random_uuid();
  listing uuid;
  o uuid;
  r jsonb;
  n record;
  k int;
begin
  insert into auth.users(id, email) values (buyer, 'pn-buyer@example.test'), (seller, 'pn-seller@example.test');

  -- 1. Walked away: the reservation expired, through the real path.
  insert into public.listings(seller_id, title, category, price_cents, shipping_cents, status, currency)
  values (seller, 'Plain notices', 'engine', 5000, 0, 'active', 'USD') returning id into listing;
  r := public.purchase_begin(buyer, array[listing], 'plain-notices:walked-away');
  o := (r->'orders'->0->>'order_id')::uuid;
  perform public.purchase_finalize(o, false, 'stripe', null, 'expired');
  if (select status from public.orders where id = o) <> 'payment_failed' then
    raise exception 'fixture: the checkout did not end: %', (select status from public.orders where id = o);
  end if;
  select count(*) into k from public.notifications where user_id = seller and href = '/orders/' || o;
  if k <> 0 then raise exception 'FAIL 1a: the seller was told of a checkout nobody paid for (%)', k; end if;
  select * into n from public.notifications where user_id = buyer and href = '/orders/' || o;
  if not found then raise exception 'FAIL 1b: the buyer was not told their checkout ended'; end if;
  -- Only what the checkout did: a suspended seller's part is not back on sale,
  -- and a payment can still arrive late (review finding 14).
  if n.title <> 'Your checkout ended' or n.body <> 'The hold was released.'
     or n.body ilike '%on sale%' or n.body ilike '%charged%' or n.title ilike '%fail%' then
    raise exception 'FAIL 1c: the buyer''s notice is not in plain words: % / %', n.title, n.body;
  end if;

  -- 2. The buyer restarted checkout: nobody is told.
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'pending', 5000, 500, 5000, 'USD') returning id into o;
  update public.orders set status = 'payment_failed', cancelled_at = now(),
    cancel_reason = 'buyer restarted checkout before paying' where id = o;
  select count(*) into k from public.notifications where href = '/orders/' || o;
  if k <> 0 then raise exception 'FAIL 2: a checkout the buyer restarted sent % notices', k; end if;

  -- 3a. A return's refund: plain titles, no system reason.
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'delivered', 5000, 500, 5000, 'USD') returning id into o;
  perform pg_temp.refund(o, null, 'Protection return received — agreed refund', 'return:' || gen_random_uuid(), 'system');
  select * into n from public.notifications where user_id = buyer and href = '/orders/' || o and kind = 'order_refunded';
  if not found or n.title <> 'Your refund is on its way' or n.body is not null then
    raise exception 'FAIL 3a: the buyer''s refund notice: % / %', n.title, n.body;
  end if;
  select * into n from public.notifications where user_id = seller and href = '/orders/' || o and kind = 'order_refunded';
  if not found or n.title <> 'The buyer was refunded' or n.body is not null then
    raise exception 'FAIL 3b: the seller''s refund notice: % / %', n.title, n.body;
  end if;
  if (select refund_cause from public.orders where id = o) is distinct from 'return' then
    raise exception 'FAIL 3b: the cause recorded was %', (select refund_cause from public.orders where id = o);
  end if;

  -- 3c. Review finding 4: a seller cancels with words that read like the
  --     bank's, and like the payout deadline's. Ordinary words for both.
  foreach r in array array[to_jsonb('Card dispute lost (dp_1)'::text),
                           to_jsonb('Order cancelled because the seller''s payouts weren''t set up within 14 days of the sale.'::text)] loop
    insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
    values (buyer, seller, 'paid', 5000, 500, 5000, 'USD') returning id into o;
    perform pg_temp.refund(o, null, r #>> '{}', 'seller:' || seller, 'seller');
    if (select title from public.notifications where user_id = buyer and href = '/orders/' || o and kind = 'order_refunded') is distinct from 'Your refund is on its way'
       or (select title from public.notifications where user_id = seller and href = '/orders/' || o and kind = 'order_refunded') is distinct from 'The buyer was refunded'
       or (select refund_cause from public.orders where id = o) is distinct from 'seller_cancel' then
      raise exception 'FAIL 3c: a seller''s reason "%" picked the words: % / % (%)', r #>> '{}',
        (select title from public.notifications where user_id = buyer and href = '/orders/' || o and kind = 'order_refunded'),
        (select title from public.notifications where user_id = seller and href = '/orders/' || o and kind = 'order_refunded'),
        (select refund_cause from public.orders where id = o);
    end if;
  end loop;

  -- 3d. A card dispute the bank decided, booked as the bank's
  --     (stripe:dispute_lost, external): nobody is told a refund is on its way.
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'delivered', 5000, 500, 5000, 'USD') returning id into o;
  perform pg_temp.refund(o, null, 'Card dispute lost (dp_2)', 'stripe:dispute_lost', 'system', true);
  select * into n from public.notifications where user_id = buyer and href = '/orders/' || o and kind = 'order_refunded';
  if not found or n.title <> 'Your bank returned your payment' then raise exception 'FAIL 3d: %', n.title; end if;
  select * into n from public.notifications where user_id = seller and href = '/orders/' || o and kind = 'order_refunded';
  if not found or n.title <> 'The buyer''s bank took the payment back' then raise exception 'FAIL 3e: %', n.title; end if;
  if (select refund_cause from public.orders where id = o) is distinct from 'card_dispute_lost' then raise exception 'FAIL 3e: cause'; end if;

  -- 3f. A refund made in Stripe's dashboard is external too, but not the
  --     bank's: ordinary words, whatever its reason.
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'delivered', 5000, 500, 5000, 'USD') returning id into o;
  perform pg_temp.refund(o, null, 'Card dispute lost (dp_3)', 'stripe:external', 'system', true);
  if (select title from public.notifications where user_id = buyer and href = '/orders/' || o and kind = 'order_refunded') is distinct from 'Your refund is on its way'
     or (select refund_cause from public.orders where id = o) is distinct from 'other' then
    raise exception 'FAIL 3f: a dashboard refund read as the bank''s';
  end if;

  -- 3g. The payout deadline, from the scheduler that runs it.
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'paid', 5000, 500, 5000, 'USD') returning id into o;
  perform pg_temp.refund(o, null, 'Seller payouts not set up', 'scheduler:payout_deadline', 'system');
  if (select title from public.notifications where user_id = buyer and href = '/orders/' || o and kind = 'order_refunded') is distinct from 'Order cancelled: your refund is on its way'
     or (select title from public.notifications where user_id = seller and href = '/orders/' || o and kind = 'order_refunded') is distinct from 'Order cancelled: your payouts weren''t set up in time'
     or (select refund_cause from public.orders where id = o) is distinct from 'payout_deadline' then
    raise exception 'FAIL 3g: the payout deadline''s words or cause';
  end if;

  -- Each refund raised its own notices and nothing more; each emailed both.
  if exists (select 1 from public.notifications n2 join public.orders o2 on n2.href = '/orders/' || o2.id
             where o2.buyer_id = buyer and n2.kind = 'order_refunded'
             group by o2.id, n2.user_id having count(*) > 1) then
    raise exception 'FAIL 3h: a refund was announced twice';
  end if;
  if (select count(*) from public.order_email_outbox x join public.orders o2 on o2.id = x.order_id
      where o2.buyer_id = buyer and x.kind = 'order_refunded')
     <> (select count(*) from public.notifications n2 where n2.kind = 'order_refunded' and n2.user_id in (buyer, seller)) then
    raise exception 'FAIL 3i: a refund notice queued no email, or one too many';
  end if;

  raise notice 'all plain order notice checks passed';
end $$;
rollback;
