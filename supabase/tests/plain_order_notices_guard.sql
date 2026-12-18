-- Order notices in plain words (20261223120000, walk-through issue 11).
--   1. A checkout that ended before anyone paid tells the seller nothing and
--      the buyer "Your checkout ended", never the system reason.
--   2. A buyer who ended it by starting checkout again is told nothing.
--   3. A refund's notices are plain titles by case, with no body and no
--      system reason; a payment taken after its checkout had ended is
--      refunded without a notice to the seller.
-- One session, rolled back.

begin;
do $$
declare
  buyer uuid := gen_random_uuid();
  seller uuid := gen_random_uuid();
  o uuid;
  n record;
  k int;
begin
  insert into auth.users(id, email) values (buyer, 'pn-buyer@example.test'), (seller, 'pn-seller@example.test');

  -- 1. Walked away: the reservation expired.
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'pending', 5000, 500, 5000, 'USD') returning id into o;
  update public.orders set status = 'payment_failed', cancelled_at = now(),
    cancel_reason = 'checkout expired after payment cancellation or verified absence' where id = o;
  select count(*) into k from public.notifications where user_id = seller and href = '/orders/' || o;
  if k <> 0 then raise exception 'FAIL 1a: the seller was told of a checkout nobody paid for (%)', k; end if;
  select * into n from public.notifications where user_id = buyer and href = '/orders/' || o;
  if not found then raise exception 'FAIL 1b: the buyer was not told their checkout ended'; end if;
  -- One checkout's order can hold several parts: the words never say "the part".
  if n.title <> 'Your checkout ended'
     or n.body <> 'You didn''t finish paying, so nothing was charged and everything in it is back on sale.'
     or n.body ilike '%verified absence%' or n.title ilike '%fail%' then
    raise exception 'FAIL 1c: the buyer''s notice is not in plain words: % / %', n.title, n.body;
  end if;

  -- 2. The buyer restarted checkout: nobody is told.
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'pending', 5000, 500, 5000, 'USD') returning id into o;
  update public.orders set status = 'payment_failed', cancelled_at = now(),
    cancel_reason = 'buyer restarted checkout before paying' where id = o;
  select count(*) into k from public.notifications where href = '/orders/' || o;
  if k <> 0 then raise exception 'FAIL 2: a checkout the buyer restarted sent % notices', k; end if;

  -- 3a. A refund: plain titles, no system reason.
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'paid', 5000, 500, 5000, 'USD') returning id into o;
  update public.orders set status = 'refunded', cancel_reason = 'Protection return received — agreed refund' where id = o;
  select * into n from public.notifications where user_id = buyer and href = '/orders/' || o and kind = 'order_refunded';
  if not found or n.title <> 'Your refund is on its way' or n.body is not null then
    raise exception 'FAIL 3a: the buyer''s refund notice: % / %', n.title, n.body;
  end if;
  select * into n from public.notifications where user_id = seller and href = '/orders/' || o and kind = 'order_refunded';
  if not found or n.title <> 'The buyer was refunded' or n.body is not null then
    raise exception 'FAIL 3b: the seller''s refund notice: % / %', n.title, n.body;
  end if;

  -- 3c. A card dispute the bank decided: nobody is told a refund is on its way.
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'paid', 5000, 500, 5000, 'USD') returning id into o;
  update public.orders set status = 'refunded', cancel_reason = 'Card dispute lost (dp_1)' where id = o;
  select * into n from public.notifications where user_id = buyer and href = '/orders/' || o and kind = 'order_refunded';
  if not found or n.title <> 'Your bank returned your payment' then raise exception 'FAIL 3c: %', n.title; end if;
  select * into n from public.notifications where user_id = seller and href = '/orders/' || o and kind = 'order_refunded';
  if not found or n.title <> 'The buyer''s bank took the payment back' then raise exception 'FAIL 3d: %', n.title; end if;

  -- 3e. A payment captured after its checkout ended: the buyer is refunded,
  --     the seller, who never had the sale, is told nothing.
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'pending', 5000, 500, 5000, 'USD') returning id into o;
  update public.orders set status = 'payment_failed', cancel_reason = 'checkout expired after payment cancellation or verified absence' where id = o;
  update public.orders set status = 'refunded' where id = o;
  select count(*) into k from public.notifications where user_id = seller and href = '/orders/' || o;
  if k <> 0 then raise exception 'FAIL 3e: the seller was told of a refund on a sale they never had (%)', k; end if;

  raise notice 'all plain order notice checks passed';
end $$;
rollback;
