-- Refund notices come from the refund operation (20261226090000, review
-- findings 3 and 4), run through the real functions:
--   P. A part refund tells both sides its own amount, once; the rest of the
--      order, refunded, is a full refund and not another part refund. A
--      card dispute the bank decided is never a part refund from DRVN.
--   L. A payment taken after its checkout had ended (settle_payment_capture):
--      the buyer is told at once that it is being returned, and again when
--      it has been; the seller is told nothing; the order keeps its ended
--      status and records the cause; a second capture or settlement adds
--      nothing.
--   R. A replacement for a refund the provider failed after it had settled
--      keeps the order's cause, and tells nobody a second time.
-- Disposable database only; one session, rolled back.

begin;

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

create function pg_temp.notices(p_order uuid, p_kind text, p_user uuid default null) returns int language sql as $$
  select count(*)::int from public.notifications
   where href = '/orders/' || p_order and kind = p_kind and (p_user is null or user_id = p_user)
$$;

grant execute on all routines in schema pg_temp to public;

do $$
declare
  buyer uuid := gen_random_uuid();
  seller uuid := gen_random_uuid();
  operator uuid := gen_random_uuid();
  listing uuid;
  o uuid;
  op uuid;
  r jsonb;
  adjustment uuid;
  recovery uuid;
  replacement uuid;
  fails text[] := '{}';
begin
  insert into auth.users(id, email) values
    (buyer, 'trn-buyer@example.test'), (seller, 'trn-seller@example.test'), (operator, 'trn-admin@example.test');
  insert into public.admin_users(user_id, role) values (operator, 'admin');

  -- ---------- P: part refunds ----------
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'delivered', 5000, 500, 5000, 'USD') returning id into o;
  perform pg_temp.refund(o, 1550, 'Partial', 'seller:' || seller, 'seller');
  if pg_temp.notices(o, 'order_partially_refunded') <> 2
     or not exists (select 1 from public.notifications where href = '/orders/' || o and user_id = buyer
                    and title = 'Part of your order was refunded' and body = '$15.50 was refunded to the card you paid with.')
     or not exists (select 1 from public.notifications where href = '/orders/' || o and user_id = seller
                    and title = 'A partial refund was issued on a sale' and body = '$15.50 was refunded to the buyer.')
     or (select count(*) from public.order_email_outbox where order_id = o and kind = 'order_partially_refunded') <> 2 then
    fails := fails || format('FAIL P1: a part refund did not tell both sides its amount: %s',
      (select string_agg(title || ' / ' || coalesce(body, ''), ' | ') from public.notifications where href = '/orders/' || o));
  end if;
  if (select refund_cause from public.orders where id = o) is not null then
    fails := fails || 'FAIL P1: a part refund recorded a cause for the whole order'::text;
  end if;
  perform pg_temp.refund(o, 450, 'Partial', 'seller:' || seller, 'seller');
  if pg_temp.notices(o, 'order_partially_refunded') <> 4
     or (select count(*) from public.notifications where href = '/orders/' || o and body like '$4.50 %') <> 2 then
    fails := fails || 'FAIL P2: a second part refund did not give its own amount'::text;
  end if;
  -- The rest: the whole order is now refunded. One full-refund notice each, no third part refund.
  perform pg_temp.refund(o, null, 'The rest', 'admin:' || operator, 'admin');
  if pg_temp.notices(o, 'order_partially_refunded') <> 4
     or pg_temp.notices(o, 'order_refunded', buyer) <> 1 or pg_temp.notices(o, 'order_refunded', seller) <> 1
     or (select (status, refund_cause) from public.orders where id = o) is distinct from ('refunded'::text, 'other'::text) then
    fails := fails || format('FAIL P3: the rest of the order was not announced as a full refund: %s partial, %s full, %s',
      pg_temp.notices(o, 'order_partially_refunded'), pg_temp.notices(o, 'order_refunded'),
      (select status || '/' || coalesce(refund_cause, 'null') from public.orders where id = o));
  end if;

  -- A part refund from DRVN, then the bank decides a card dispute for the rest.
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'delivered', 5000, 500, 5000, 'USD') returning id into o;
  perform pg_temp.refund(o, 1000, 'Partial', 'seller:' || seller, 'seller');
  perform pg_temp.refund(o, null, 'Card dispute lost (dp_trn)', 'stripe:dispute_lost', 'system', true);
  if pg_temp.notices(o, 'order_partially_refunded') <> 2
     or (select title from public.notifications where href = '/orders/' || o and user_id = buyer and kind = 'order_refunded') is distinct from 'Your bank returned your payment' then
    fails := fails || 'FAIL P4: a lost card dispute after a part refund was announced as DRVN''s refund'::text;
  end if;
  -- A part of the order taken back by the bank alone is no part refund from DRVN.
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'delivered', 5000, 500, 5000, 'USD') returning id into o;
  perform pg_temp.refund(o, 2500, 'Card dispute lost (dp_trn2)', 'stripe:dispute_lost', 'system', true);
  if pg_temp.notices(o, 'order_partially_refunded') <> 0 then
    fails := fails || 'FAIL P5: the bank taking back part of an order was announced as a part refund'::text;
  end if;

  -- ---------- L: a payment taken after its checkout had ended ----------
  insert into public.listings(seller_id, title, category, price_cents, shipping_cents, status, currency)
  values (seller, 'Late capture notices', 'engine', 20000, 1000, 'active', 'USD') returning id into listing;
  r := public.purchase_begin(buyer, array[listing], 'trn:late');
  o := (r->'orders'->0->>'order_id')::uuid;
  perform public.purchase_finalize(o, false, 'stripe', null, 'expired');
  delete from public.notifications where href = '/orders/' || o;
  r := public.settle_payment_capture('pi_trn_late', array[o], 21000, 'usd', 'ch_trn_late', buyer);
  if r->>'outcome' <> 'compensation_queued' then raise exception 'fixture: the late capture was not compensated: %', r; end if;
  perform public.settle_payment_capture('pi_trn_late', array[o], 21000, 'usd', 'ch_trn_late', buyer);
  if (select count(*) from public.refund_operations where order_id = o and purpose = 'late_capture') <> 1 then
    fails := fails || 'FAIL L1: two identical captures reserved more than one late-capture refund'::text;
  end if;
  -- Before the refund: the cause is recorded, the payment captured, nothing refunded yet.
  if (select (refund_cause, refunded_cents) from public.orders where id = o) is distinct from ('late_capture'::text, 0)
     or (select status from public.payments where order_id = o) <> 'succeeded' then
    fails := fails || format('FAIL L2: before its refund the late capture reads %s',
      (select coalesce(refund_cause, 'null') || '/' || refunded_cents from public.orders where id = o));
  end if;
  -- The buyer is told now, once; the seller nothing.
  if (select count(*) from public.notifications where href = '/orders/' || o and user_id = buyer
      and title = 'Your payment arrived after checkout ended' and body = 'We''re returning it. You don''t need to pay again.') <> 1
     or exists (select 1 from public.notifications where href = '/orders/' || o and user_id = seller) then
    fails := fails || format('FAIL L3: on capture: %s',
      (select string_agg(user_id::text || ': ' || title, ' | ') from public.notifications where href = '/orders/' || o));
  end if;
  select id into strict op from public.refund_operations where order_id = o and purpose = 'late_capture';
  update public.refund_operations set status = 'provider_succeeded', refund_reference = 're_trn_late' where id = op;
  perform public.settle_refund_operation(op);
  perform public.settle_refund_operation(op);
  if (select status from public.orders where id = o) not in ('payment_failed', 'cancelled')
     or (select status from public.payments where order_id = o) <> 'refunded'
     or exists (select 1 from public.transfer_intents where order_id = o) then
    fails := fails || 'FAIL L4: the late capture''s refund revived the sale or left the payment unrefunded'::text;
  end if;
  if pg_temp.notices(o, 'order_refunded', buyer) <> 1
     or (select title from public.notifications where href = '/orders/' || o and user_id = buyer and kind = 'order_refunded') is distinct from 'Your payment was refunded'
     or exists (select 1 from public.notifications where href = '/orders/' || o and user_id = seller)
     or pg_temp.notices(o, 'order_partially_refunded') <> 0
     or (select count(*) from public.order_email_outbox where order_id = o and kind = 'order_refunded' and recipient_id = buyer) <> 1
     or exists (select 1 from public.order_email_outbox where order_id = o and recipient_id = seller) then
    fails := fails || format('FAIL L5: once refunded: %s',
      (select string_agg(user_id::text || ': ' || kind || ' ' || title, ' | ') from public.notifications where href = '/orders/' || o));
  end if;

  -- ---------- R: a replacement keeps the cause and tells nobody again ----------
  -- A full refund under the payout deadline, settled and announced, reversed
  -- from the seller, then failed late at the provider with the recredit
  -- proven; staff replace it.
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency, transfer_reference)
  values (buyer, seller, 'delivered', 3000, 300, 3000, 'USD', 'tr_trn_r') returning id into o;
  insert into public.payments(order_id, provider, provider_reference, status, amount_cents, currency)
  values (o, 'stripe', 'pi_trn_r', 'succeeded', 3000, 'USD');
  r := public.record_refund_provider_event('evt_trn_r_ok', 're_trn_r', null, o, 'pi_trn_r', 3000, 'usd', 'succeeded', clock_timestamp(), 'txn_trn_r');
  op := (r->>'operation_id')::uuid;
  update public.refund_operations set requested_by = 'scheduler:payout_deadline', external = false where id = op;
  perform public.settle_refund_operation(op);
  if (select refund_cause from public.orders where id = o) is distinct from 'payout_deadline' or pg_temp.notices(o, 'order_refunded') <> 2 then
    raise exception 'fixture: the deadline refund was not announced: % / %', (select refund_cause from public.orders where id = o), pg_temp.notices(o, 'order_refunded');
  end if;
  if public.claim_refund_reversal(op, 'trn-guard', 'tr_trn_r', 2700, 'usd', 'reversal:' || op) <> 'claimed'
     or public.complete_refund_reversal(op, 'trn-guard', 'reversal:' || op, 'tr_trn_r', 2700, 'usd', 'trr_trn_r') <> 'completed' then
    raise exception 'fixture: the reversal failed';
  end if;
  perform public.record_refund_provider_event('evt_trn_r_failed', 're_trn_r', op, o, 'pi_trn_r', 3000, 'usd',
                                              'failed', clock_timestamp() + interval '1 second', 'txn_trn_r', 'txn_trn_r_f', 'insufficient_funds');
  select id into strict adjustment from public.refund_lifecycle_adjustments where refund_operation_id = op;
  select id into strict recovery from public.payment_recoveries where recovery_key = 'refund-late-failure:re_trn_r';
  perform public.record_refund_recredit_proof(recovery, adjustment, operator, 2700, 'usd', 'tr_trn_r_recredit', 'trr_trn_r', 'txn_trn_r_recredit');
  replacement := public.begin_refund_replacement(recovery, operator);
  update public.refund_operations set status = 'provider_succeeded', provider_status = 'succeeded', refund_reference = 're_trn_r_2' where id = replacement;
  perform public.settle_refund_operation(replacement);
  if (select refunded_cents from public.orders where id = o) <> 3000 then raise exception 'fixture: the replacement did not settle'; end if;
  if (select refund_cause from public.orders where id = o) is distinct from 'payout_deadline' then
    fails := fails || format('FAIL R1: the replacement lost the order''s cause: %s', (select refund_cause from public.orders where id = o));
  end if;
  if pg_temp.notices(o, 'order_refunded') <> 2 or pg_temp.notices(o, 'order_partially_refunded') <> 0 then
    fails := fails || format('FAIL R2: the replacement was announced again: %s full, %s partial',
      pg_temp.notices(o, 'order_refunded'), pg_temp.notices(o, 'order_partially_refunded'));
  end if;

  if cardinality(fails) > 0 then raise exception '%', array_to_string(fails, E'\n'); end if;
  raise notice 'all trusted refund notice checks passed';
end $$;
rollback;
