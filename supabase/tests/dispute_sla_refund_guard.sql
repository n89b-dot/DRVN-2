-- The day-10 refund of an unanswered dispute (dispute-sla.ts) reserves its
-- refund in one locked step that checks the same dispute is still open and
-- still unanswered (20261220090000). A dispute closed, resolved, answered with
-- an offer, accepted, or turned into a return between the sweep's read and
-- its refund is not refunded.
begin;

do $$
declare
  seller uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  o uuid;
  opened timestamptz := now() - interval '11 days';
  r jsonb;
  n int;
  fn text := 'public.begin_dispute_sla_refund(uuid,timestamptz,integer,text,text,text,text)';
begin
  insert into auth.users(id, email) values
    (seller, 'sla-refund-seller@example.test'), (buyer, 'sla-refund-buyer@example.test');

  -- 1. An open dispute, unanswered for eleven days, is refunded in full.
  insert into public.orders(buyer_id, seller_id, status, pre_dispute_status, dispute_category, disputed_at, disputed_by,
                            subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'disputed', 'delivered', 'item_not_as_described', opened, buyer, 10000, 1000, 10000, 'USD')
  returning id into o;
  insert into public.payments(order_id, provider, provider_reference, status, amount_cents, currency)
  values (o, 'stripe', 'pi_sla_guard_1', 'succeeded', 10000, 'USD');
  r := public.begin_dispute_sla_refund(o, opened, 10, 'Auto-refund', 'system:dispute-sla', 'system', 'pi_sla_guard_1');
  if not coalesce((r->>'ok')::boolean, false) or (r->>'amount_cents')::int <> 10000 then
    raise exception 'FAIL 1: an unanswered dispute was not refunded: %', r;
  end if;
  -- ...and running again adopts the same refund.
  r := public.begin_dispute_sla_refund(o, opened, 10, 'Auto-refund', 'system:dispute-sla', 'system', 'pi_sla_guard_1');
  select count(*) into n from public.refund_operations where order_id = o;
  if not coalesce((r->>'adopted')::boolean, false) or n <> 1 then
    raise exception 'FAIL 2: a second sweep refunded again: % (% operations)', r, n;
  end if;

  -- 2. The buyer closed it (the order is delivered again) before the refund.
  insert into public.orders(buyer_id, seller_id, status, dispute_category, disputed_at, disputed_by,
                            subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'delivered', 'item_not_as_described', opened, buyer, 10000, 1000, 10000, 'USD')
  returning id into o;
  insert into public.payments(order_id, provider, provider_reference, status, amount_cents, currency)
  values (o, 'stripe', 'pi_sla_guard_2', 'succeeded', 10000, 'USD');
  r := public.begin_dispute_sla_refund(o, opened, 10, 'Auto-refund', 'system:dispute-sla', 'system', 'pi_sla_guard_2');
  if coalesce((r->>'ok')::boolean, false) or exists (select 1 from public.refund_operations where order_id = o) then
    raise exception 'FAIL 3: a closed dispute was refunded: %', r;
  end if;

  -- 3. Still open, but not this case (another dispute opened since), not yet
  --    ten days old, answered with an offer, or with an accepted offer.
  insert into public.orders(buyer_id, seller_id, status, pre_dispute_status, dispute_category, disputed_at, disputed_by,
                            subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'disputed', 'delivered', 'item_not_as_described', opened, buyer, 10000, 1000, 10000, 'USD')
  returning id into o;
  insert into public.payments(order_id, provider, provider_reference, status, amount_cents, currency)
  values (o, 'stripe', 'pi_sla_guard_3', 'succeeded', 10000, 'USD');
  r := public.begin_dispute_sla_refund(o, opened - interval '1 day', 10, 'Auto-refund', 'system:dispute-sla', 'system', 'pi_sla_guard_3');
  if coalesce((r->>'ok')::boolean, false) then raise exception 'FAIL 4: another case''s sweep refunded this one: %', r; end if;
  r := public.begin_dispute_sla_refund(o, opened, 12, 'Auto-refund', 'system:dispute-sla', 'system', 'pi_sla_guard_3');
  if coalesce((r->>'ok')::boolean, false) then raise exception 'FAIL 5: a dispute was refunded before its time: %', r; end if;
  update public.orders set refund_offer_cents = 4000, refund_offered_at = now() where id = o;
  r := public.begin_dispute_sla_refund(o, opened, 10, 'Auto-refund', 'system:dispute-sla', 'system', 'pi_sla_guard_3');
  if coalesce((r->>'ok')::boolean, false) then raise exception 'FAIL 6: a dispute with a standing offer was refunded: %', r; end if;
  update public.orders set refund_offered_at = null where id = o; -- the buyer accepted it
  r := public.begin_dispute_sla_refund(o, opened, 10, 'Auto-refund', 'system:dispute-sla', 'system', 'pi_sla_guard_3');
  if coalesce((r->>'ok')::boolean, false) then raise exception 'FAIL 7: a dispute with an accepted offer was refunded: %', r; end if;

  -- 4. A refund already on its way, or a return under way.
  update public.orders set refund_offer_cents = null where id = o;
  insert into public.refund_operations(order_id, payment_reference, amount_cents, currency, remaining_before_cents,
                                       reason, requested_by, actor_role, idempotency_key, status)
  values (o, 'pi_sla_guard_3', 2000, 'USD', 10000, 'x', 'x', 'admin', 'refund:sla-guard-inflight', 'provider_pending');
  r := public.begin_dispute_sla_refund(o, opened, 10, 'Auto-refund', 'system:dispute-sla', 'system', 'pi_sla_guard_3');
  if coalesce((r->>'ok')::boolean, false) then raise exception 'FAIL 8: refunded on top of a refund on its way: %', r; end if;
  delete from public.refund_operations where order_id = o;
  insert into public.returns(order_id, requested_by, return_type, responsibility, status)
  values (o, buyer, 'protection', 'seller', 'requested');
  r := public.begin_dispute_sla_refund(o, opened, 10, 'Auto-refund', 'system:dispute-sla', 'system', 'pi_sla_guard_3');
  if coalesce((r->>'ok')::boolean, false) then raise exception 'FAIL 9: refunded while the part is on its way back: %', r; end if;

  if has_function_privilege('anon', fn, 'execute') or has_function_privilege('authenticated', fn, 'execute') then
    raise exception 'FAIL 10: clients can start a dispute refund';
  end if;
  raise notice 'all dispute SLA refund checks passed';
end $$;

rollback;
