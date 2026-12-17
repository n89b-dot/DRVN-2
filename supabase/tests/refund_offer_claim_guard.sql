-- Accepting a refund offer claims it and reserves its refund in one locked
-- step (20261221100000): two offers can't both be accepted on one dispute, a
-- claimed offer can't be replaced, and a claim whose refund never started is
-- started again by the worker, under the same request.
begin;

do $$
declare
  seller uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  o uuid;
  t timestamptz;
  t2 timestamptz;
  r jsonb;
  n int;
  key text;
  rejected boolean;
  claim_fn text := 'public.claim_refund_offer(uuid,uuid,timestamptz,integer,text,text,text,text,text)';
  resume_fn text := 'public.resume_claimed_refund_offer(uuid,text,text,text,text)';
  due_fn text := 'public.claimed_refund_offers_due(integer)';
begin
  insert into auth.users(id, email) values
    (seller, 'offer-claim-seller@example.test'), (buyer, 'offer-claim-buyer@example.test');
  insert into public.orders(buyer_id, seller_id, status, pre_dispute_status, dispute_category, disputed_at, disputed_by,
                            subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'disputed', 'delivered', 'item_not_as_described', now() - interval '5 days', buyer, 10000, 1000, 10000, 'USD')
  returning id into o;
  insert into public.payments(order_id, provider, provider_reference, status, amount_cents, currency)
  values (o, 'stripe', 'pi_offer_claim', 'succeeded', 10000, 'USD');

  -- 1. The seller offers $20; the buyer accepts the offer they saw.
  t := date_trunc('milliseconds', now() - interval '1 hour');
  update public.orders set refund_offer_cents = 2000, refund_offered_at = t where id = o;
  key := 'offer:' || o || ':guard-a';
  r := public.claim_refund_offer(o, buyer, t, 2000, key, 'Refund accepted', 'buyer:' || buyer, 'buyer', 'pi_offer_claim');
  if not coalesce((r->>'ok')::boolean, false) or (r->>'amount_cents')::int <> 2000 then
    raise exception 'FAIL 1: an accepted offer was not claimed and reserved: %', r;
  end if;
  if (select (refund_offered_at, refund_offer_cents) from public.orders where id = o) is distinct from (null::timestamptz, 2000) then
    raise exception 'FAIL 2: the offer was not claimed with its refund';
  end if;
  -- Accepting again (an unconfirmed answer) adopts the same refund.
  r := public.claim_refund_offer(o, buyer, t, 2000, key, 'Refund accepted', 'buyer:' || buyer, 'buyer', 'pi_offer_claim');
  select count(*) into n from public.refund_operations where order_id = o;
  if not coalesce((r->>'adopted')::boolean, false) or n <> 1 then
    raise exception 'FAIL 3: accepting again made a second refund: % (% operations)', r, n;
  end if;

  -- 2. A claimed offer can't be replaced while its refund is on its way.
  rejected := false;
  begin
    update public.orders set refund_offer_cents = 3000, refund_offered_at = now() where id = o;
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'FAIL 4: a claimed offer was replaced by a new amount'; end if;
  rejected := false;
  begin
    update public.orders set refund_offered_at = now() where id = o;
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'FAIL 5: a claimed offer was offered again while its refund is on its way'; end if;

  -- 3. A second offer can't be claimed on top of the first.
  r := public.claim_refund_offer(o, buyer, now(), 3000, 'offer:' || o || ':guard-b', 'Refund accepted', 'buyer:' || buyer, 'buyer', 'pi_offer_claim');
  select count(*) into n from public.refund_operations where order_id = o;
  if coalesce((r->>'ok')::boolean, false) or n <> 1 then
    raise exception 'FAIL 6: a second offer was accepted on the same dispute: % (% operations)', r, n;
  end if;

  -- 4. The refund failed at the card provider: the same offer stands again,
  --    and the buyer may accept it again.
  update public.refund_operations set status = 'failed' where order_id = o;
  update public.orders set refund_offered_at = t where id = o;
  -- A different offer the buyer never saw is refused; so is a changed amount.
  r := public.claim_refund_offer(o, buyer, t + interval '1 second', 2000, 'offer:' || o || ':guard-c', 'x', 'buyer:' || buyer, 'buyer', 'pi_offer_claim');
  if coalesce((r->>'ok')::boolean, false) or r->>'code' <> 'changed' then raise exception 'FAIL 7: another time was accepted: %', r; end if;
  r := public.claim_refund_offer(o, buyer, t, 2500, 'offer:' || o || ':guard-c', 'x', 'buyer:' || buyer, 'buyer', 'pi_offer_claim');
  if coalesce((r->>'ok')::boolean, false) or r->>'code' <> 'changed' then raise exception 'FAIL 8: another amount was accepted: %', r; end if;
  r := public.claim_refund_offer(o, seller, t, 2000, key, 'x', 'x', 'buyer', 'pi_offer_claim');
  if coalesce((r->>'ok')::boolean, false) then raise exception 'FAIL 9: someone else accepted the buyer''s offer: %', r; end if;

  -- 5. Another refund on its way: wait, claim nothing.
  insert into public.refund_operations(order_id, payment_reference, amount_cents, currency, remaining_before_cents,
                                       reason, requested_by, actor_role, idempotency_key, status)
  values (o, 'pi_offer_claim', 1000, 'USD', 10000, 'x', 'x', 'admin', 'refund:offer-claim-other', 'provider_pending');
  r := public.claim_refund_offer(o, buyer, t, 2000, key, 'x', 'buyer:' || buyer, 'buyer', 'pi_offer_claim');
  if coalesce((r->>'ok')::boolean, false) or not coalesce((r->>'waiting')::boolean, false)
     or (select refund_offered_at from public.orders where id = o) is distinct from t then
    raise exception 'FAIL 10: claimed on top of another refund on its way: %', r;
  end if;
  delete from public.refund_operations where idempotency_key = 'refund:offer-claim-other';

  -- 6. An expired offer can't be claimed.
  t2 := now() - interval '49 hours';
  update public.orders set refund_offered_at = t2 where id = o;
  r := public.claim_refund_offer(o, buyer, t2, 2000, 'offer:' || o || ':guard-d', 'x', 'buyer:' || buyer, 'buyer', 'pi_offer_claim');
  if coalesce((r->>'ok')::boolean, false) or r->>'code' <> 'expired' then raise exception 'FAIL 11: an expired offer was claimed: %', r; end if;

  -- 7. A claim whose refund failed and was never offered again is started
  --    again by the worker, under the same request, once things are quiet.
  update public.orders set refund_offered_at = t where id = o;
  update public.orders set refund_offered_at = null where id = o;  -- claimed, as an older app left it
  r := public.resume_claimed_refund_offer(o, 'Accepted refund resumed', 'system:dispute-sla', 'system', 'pi_offer_claim');
  if coalesce((r->>'ok')::boolean, false) then raise exception 'FAIL 12: resumed while the failed refund is fresh: %', r; end if;
  update public.refund_operations set updated_at = now() - interval '20 minutes', created_at = now() - interval '20 minutes' where order_id = o;
  -- (the order's own touch trigger would put its time back to now)
  perform set_config('session_replication_role', 'replica', true);
  update public.orders set updated_at = now() - interval '20 minutes' where id = o;
  perform set_config('session_replication_role', 'origin', true);
  if not exists (select 1 from public.claimed_refund_offers_due(50) d where d.order_id = o) then
    raise exception 'FAIL 13: the worker''s list misses a stalled claim';
  end if;
  r := public.resume_claimed_refund_offer(o, 'Accepted refund resumed', 'system:dispute-sla', 'system', 'pi_offer_claim');
  if not coalesce((r->>'ok')::boolean, false) or (r->>'amount_cents')::int <> 2000
     or (select request_key from public.refund_operations where id = (r->>'operation_id')::uuid) <> key then
    raise exception 'FAIL 13: a stalled claim was not started again under its request: %', r;
  end if;
  -- While that refund is on its way, nothing more starts.
  r := public.resume_claimed_refund_offer(o, 'Accepted refund resumed', 'system:dispute-sla', 'system', 'pi_offer_claim');
  select count(*) into n from public.refund_operations where order_id = o and status <> 'failed';
  if n <> 1 then raise exception 'FAIL 14: resuming twice started % refunds', n; end if;
  if exists (select 1 from public.claimed_refund_offers_due(50) d where d.order_id = o) then
    raise exception 'FAIL 14: the worker''s list holds a claim whose refund is on its way';
  end if;

  -- 8. A claim with no refund at all (stopped between the two, before this)
  --    is started too.
  insert into public.orders(buyer_id, seller_id, status, pre_dispute_status, dispute_category, disputed_at, disputed_by,
                            subtotal_cents, platform_fee_cents, total_cents, currency, refund_offer_cents)
  values (buyer, seller, 'disputed', 'delivered', 'item_not_as_described', now() - interval '5 days', buyer, 10000, 1000, 10000, 'USD', 4000)
  returning id into o;
  insert into public.payments(order_id, provider, provider_reference, status, amount_cents, currency)
  values (o, 'stripe', 'pi_offer_claim_2', 'succeeded', 10000, 'USD');
  perform set_config('session_replication_role', 'replica', true);
  update public.orders set updated_at = now() - interval '20 minutes' where id = o;
  perform set_config('session_replication_role', 'origin', true);
  r := public.resume_claimed_refund_offer(o, 'Accepted refund resumed', 'system:dispute-sla', 'system', 'pi_offer_claim_2');
  if not coalesce((r->>'ok')::boolean, false) or (r->>'amount_cents')::int <> 4000 then
    raise exception 'FAIL 15: a claim that never started was not started: %', r;
  end if;

  if has_function_privilege('anon', claim_fn, 'execute') or has_function_privilege('authenticated', claim_fn, 'execute')
     or has_function_privilege('anon', resume_fn, 'execute') or has_function_privilege('authenticated', resume_fn, 'execute')
     or has_function_privilege('anon', due_fn, 'execute') or has_function_privilege('authenticated', due_fn, 'execute') then
    raise exception 'FAIL 16: clients can claim or resume refunds';
  end if;
  raise notice 'all refund offer claim checks passed';
end $$;

rollback;
