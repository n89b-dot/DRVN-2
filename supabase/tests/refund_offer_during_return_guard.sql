-- No refund offer is made or accepted while a return is under way
-- (20261221110000): the return's own refund settles the case, so a buyer who
-- sends the part back is never left with a partial refund instead.
begin;

do $$
declare
  seller uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  o uuid;
  ret uuid;
  t timestamptz := date_trunc('milliseconds', now() - interval '1 hour');
  r jsonb;
  rejected boolean;
begin
  insert into auth.users(id, email) values
    (seller, 'offer-return-seller@example.test'), (buyer, 'offer-return-buyer@example.test');
  insert into public.orders(buyer_id, seller_id, status, pre_dispute_status, dispute_category, disputed_at, disputed_by,
                            subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'disputed', 'delivered', 'item_not_as_described', now() - interval '5 days', buyer, 10000, 1000, 10000, 'USD')
  returning id into o;
  insert into public.payments(order_id, provider, provider_reference, status, amount_cents, currency)
  values (o, 'stripe', 'pi_offer_return', 'succeeded', 10000, 'USD');

  -- 1. An offer stands; then a return starts. The offer can't be accepted.
  update public.orders set refund_offer_cents = 2000, refund_offered_at = t where id = o;
  insert into public.returns(order_id, requested_by, return_type, responsibility, status)
  values (o, buyer, 'protection', 'seller', 'requested') returning id into ret;
  r := public.claim_refund_offer(o, buyer, t, 2000, 'offer:' || o || ':return-guard', 'x', 'buyer:' || buyer, 'buyer', 'pi_offer_return');
  if coalesce((r->>'ok')::boolean, false) or r->>'code' <> 'return'
     or exists (select 1 from public.refund_operations where order_id = o) then
    raise exception 'FAIL 1: an offer was accepted while a return is under way: %', r;
  end if;
  rejected := false;
  begin
    update public.orders set refund_offered_at = null where id = o;
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'FAIL 2: an offer was claimed while a return is under way'; end if;

  -- 2. No new offer while it runs.
  update public.orders set refund_offer_cents = null, refund_offered_at = null where id = o;
  rejected := false;
  begin
    update public.orders set refund_offer_cents = 2000, refund_offered_at = now() where id = o;
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'FAIL 3: a refund offer was made while a return is under way'; end if;

  -- 3. Once the return ends without a refund, offers are open again.
  update public.returns set status = 'cancelled' where id = ret;
  update public.orders set refund_offer_cents = 2000, refund_offered_at = t where id = o;
  r := public.claim_refund_offer(o, buyer, t, 2000, 'offer:' || o || ':return-guard', 'x', 'buyer:' || buyer, 'buyer', 'pi_offer_return');
  if not coalesce((r->>'ok')::boolean, false) then
    raise exception 'FAIL 4: an offer could not be accepted after the return ended: %', r;
  end if;
  raise notice 'all refund offer during return checks passed';
end $$;

rollback;
