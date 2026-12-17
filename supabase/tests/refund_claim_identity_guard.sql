-- A claimed refund offer is started again under its own claim, never an
-- earlier case's (Round 9, second pass, section 4): a case that is closed
-- and reopened, a refund that fails terminally at the card provider, and a
-- late "succeeded" for that failed refund, together. The late answer never
-- turns the failed refund back on, the recovery it opened stays open, and
-- the worker starts the current claim's refund, at the current amount,
-- under the current claim's request.
begin;

do $$
declare
  seller uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  o uuid;
  t1 timestamptz := date_trunc('milliseconds', now() - interval '3 hours');
  t2 timestamptz := date_trunc('milliseconds', now() - interval '1 hour');
  k1 text;
  k2 text;
  op1 uuid;
  op2 uuid;
  r jsonb;
  n int;
begin
  insert into auth.users(id, email) values (seller, 'claim-id-seller@example.test'), (buyer, 'claim-id-buyer@example.test');
  insert into public.orders(buyer_id, seller_id, status, pre_dispute_status, dispute_category, disputed_at, disputed_by,
                            subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'disputed', 'delivered', 'item_not_as_described', now() - interval '6 days', buyer, 10000, 1000, 10000, 'USD')
  returning id into o;
  insert into public.payments(order_id, provider, provider_reference, status, amount_cents, currency)
  values (o, 'stripe', 'pi_claim_identity', 'succeeded', 10000, 'USD');
  k1 := 'offer:' || o || ':' || t1;
  k2 := 'offer:' || o || ':' || t2;

  -- Case one: the buyer accepts $20; the card provider fails that refund.
  update public.orders set refund_offer_cents = 2000, refund_offered_at = t1 where id = o;
  r := public.claim_refund_offer(o, buyer, t1, 2000, k1, 'Refund accepted', 'buyer:' || buyer, 'buyer', 'pi_claim_identity');
  op1 := (r->>'operation_id')::uuid;
  -- (one transaction has one now(): put case one's refund at its own time)
  update public.refund_operations set status = 'provider_pending', created_at = t1 where id = op1;
  r := public.record_refund_provider_event('evt_claim_id_1f', 're_claim_id_1', op1, o, 'pi_claim_identity', 2000, 'usd',
                                           'failed', now() - interval '2 hours', null, null, 'expired_or_canceled_card');
  if (select status from public.refund_operations where id = op1) <> 'failed' then
    raise exception 'FAIL 1: the failed refund was not recorded as failed: %', r;
  end if;

  -- The buyer closes the case; support reopens it.
  update public.orders set status = 'delivered', dispute_resolved_at = now(), dispute_outcome = 'closed_by_buyer',
                           refund_offer_cents = null, refund_offered_at = null where id = o;
  perform set_config('drvn.dispute_reopen', 'admin', true);
  update public.orders set status = 'disputed', pre_dispute_status = 'delivered', disputed_at = now() - interval '90 minutes',
                           dispute_resolved_at = null, dispute_outcome = null where id = o;
  perform set_config('drvn.dispute_reopen', '', true);

  -- Case two: a new offer of $30, accepted.
  update public.orders set refund_offer_cents = 3000, refund_offered_at = t2 where id = o;
  r := public.claim_refund_offer(o, buyer, t2, 3000, k2, 'Refund accepted', 'buyer:' || buyer, 'buyer', 'pi_claim_identity');
  op2 := (r->>'operation_id')::uuid;
  if not coalesce((r->>'ok')::boolean, false) then raise exception 'FAIL 2: the reopened case''s offer was not claimed: %', r; end if;
  -- Its refund fails at the provider too.
  update public.refund_operations set status = 'provider_pending' where id = op2;
  r := public.record_refund_provider_event('evt_claim_id_2f', 're_claim_id_2', op2, o, 'pi_claim_identity', 3000, 'usd',
                                           'failed', now() - interval '50 minutes', null, null, 'expired_or_canceled_card');

  -- A late "succeeded" for case one's refund, sent before its failure.
  r := public.record_refund_provider_event('evt_claim_id_1s', 're_claim_id_1', op1, o, 'pi_claim_identity', 2000, 'usd',
                                           'succeeded', now() - interval '150 minutes');
  if r->>'action' <> 'recovery_recorded'
     or (select (status, provider_status) from public.refund_operations where id = op1) is distinct from ('failed'::text, 'failed'::text) then
    raise exception 'FAIL 3: a late success turned a terminally failed refund back on: %', r;
  end if;
  if not exists (select 1 from public.payment_recoveries where recovery_key = 'refund-failed:re_claim_id_1' and status = 'open')
     or not exists (select 1 from public.payment_recoveries where recovery_key = 'refund-failed:re_claim_id_2' and status = 'open') then
    raise exception 'FAIL 4: a failed refund''s recovery is not open';
  end if;

  -- Quiet now: the worker starts case two's claim, not case one's.
  update public.refund_operations set created_at = created_at - interval '20 minutes', updated_at = now() - interval '20 minutes' where order_id = o;
  perform set_config('session_replication_role', 'replica', true);
  update public.orders set updated_at = now() - interval '20 minutes' where id = o;
  perform set_config('session_replication_role', 'origin', true);
  r := public.resume_claimed_refund_offer(o, 'Accepted refund resumed', 'system:dispute-sla', 'system', 'pi_claim_identity');
  if not coalesce((r->>'ok')::boolean, false) or (r->>'amount_cents')::int <> 3000
     or (select request_key from public.refund_operations where id = (r->>'operation_id')::uuid) <> k2
     or (select dispute_opened_at from public.refund_operations where id = (r->>'operation_id')::uuid)
        is distinct from (select disputed_at from public.orders where id = o) then
    raise exception 'FAIL 5: the resumed refund is not the current claim''s: %', r;
  end if;
  select count(*) into n from public.refund_operations where order_id = o and status <> 'failed';
  if n <> 1 then raise exception 'FAIL 6: % refunds are on their way', n; end if;
  -- A late "succeeded" for case two's failed refund doesn't start a second.
  r := public.record_refund_provider_event('evt_claim_id_2s', 're_claim_id_2', op2, o, 'pi_claim_identity', 3000, 'usd',
                                           'succeeded', now() - interval '55 minutes');
  select count(*) into n from public.refund_operations where order_id = o and status <> 'failed';
  if n <> 1 or (select status from public.refund_operations where id = op2) <> 'failed' then
    raise exception 'FAIL 7: a late success revived a failed refund beside its replacement: %', r;
  end if;
  raise notice 'all refund claim identity checks passed';
end $$;

rollback;
