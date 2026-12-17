-- A replacement refund belongs to the case its original refund was reserved
-- under, never the one open when it is replaced (20261221210000): it
-- carries the original's case, none included, and is never stamped from the
-- order. So replacing a refund that closed case A never closes a later
-- case B.
begin;

-- A refund of $30 that closed the case it was reserved under (or none), was
-- reversed from the seller, then failed late at the provider, with the
-- seller's recredit proven: ready for staff to replace.
create function pg_temp.failed_refund(p_order uuid, p_tag text, p_operator uuid, p_resolve boolean)
returns uuid language plpgsql as $$
declare op uuid; adjustment uuid; recovery uuid; r jsonb;
begin
  r := public.record_refund_provider_event('evt_' || p_tag || '_ok', 're_' || p_tag, null, p_order, 'pi_' || p_tag, 3000, 'usd',
                                           'succeeded', clock_timestamp(), 'txn_' || p_tag);
  op := (r->>'operation_id')::uuid;
  if p_resolve then
    update public.refund_operations set resolve_dispute = true, dispute_outcome = 'admin_refunded' where id = op;
  end if;
  perform public.settle_refund_operation(op);
  if public.claim_refund_reversal(op, 'case-guard', 'tr_' || p_tag, 2700, 'usd', 'reversal:' || op) <> 'claimed'
     or public.complete_refund_reversal(op, 'case-guard', 'reversal:' || op, 'tr_' || p_tag, 2700, 'usd', 'trr_' || p_tag) <> 'completed' then
    raise exception 'fixture reversal failed';
  end if;
  perform public.record_refund_provider_event('evt_' || p_tag || '_failed', 're_' || p_tag, op, p_order, 'pi_' || p_tag, 3000, 'usd',
                                              'failed', clock_timestamp() + interval '1 second', 'txn_' || p_tag, 'txn_' || p_tag || '_f', 'insufficient_funds');
  select id into strict adjustment from public.refund_lifecycle_adjustments where refund_operation_id = op;
  select id into strict recovery from public.payment_recoveries where recovery_key = 'refund-late-failure:re_' || p_tag;
  perform public.record_refund_recredit_proof(recovery, adjustment, p_operator, 2700, 'usd', 'tr_' || p_tag || '_recredit', 'trr_' || p_tag, 'txn_' || p_tag || '_recredit');
  return recovery;
end $$;

create function pg_temp.reopen(p_order uuid, p_at timestamptz) returns void language plpgsql as $$
begin
  perform set_config('drvn.dispute_reopen', 'admin', true);
  update public.orders set status = 'disputed', pre_dispute_status = status, disputed_at = p_at, dispute_category = 'item_not_as_described',
                           dispute_resolved_at = null, dispute_outcome = null where id = p_order;
  perform set_config('drvn.dispute_reopen', '', true);
end $$;

grant execute on all routines in schema pg_temp to public;

do $$
declare
  seller uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  operator uuid := gen_random_uuid();
  case_a timestamptz := date_trunc('milliseconds', now() - interval '20 days');
  case_b timestamptz := date_trunc('milliseconds', now() - interval '1 day');
  o uuid;
  o2 uuid;
  recovery uuid;
  replacement uuid;
begin
  insert into auth.users(id, email) values
    (seller, 'replacement-case-seller@example.test'), (buyer, 'replacement-case-buyer@example.test'), (operator, 'replacement-case-admin@example.test');
  insert into public.admin_users(user_id, role) values (operator, 'admin');

  -- 1. The refund was reserved under case A and closed it.
  insert into public.orders(buyer_id, seller_id, status, pre_dispute_status, disputed_at, disputed_by, dispute_category,
                            subtotal_cents, platform_fee_cents, total_cents, currency, transfer_reference)
  values (buyer, seller, 'disputed', 'delivered', case_a, buyer, 'item_not_as_described', 10000, 1000, 10000, 'USD', 'tr_case_a')
  returning id into o;
  insert into public.payments(order_id, provider, provider_reference, status, amount_cents, currency)
  values (o, 'stripe', 'pi_case_a', 'succeeded', 10000, 'USD');
  recovery := pg_temp.failed_refund(o, 'case_a', operator, true);
  if (select status from public.orders where id = o) = 'disputed' then raise exception 'fixture: case A did not close'; end if;

  -- Staff reopen it as case B, then replace the failed refund.
  perform pg_temp.reopen(o, case_b);
  replacement := public.begin_refund_replacement(recovery, operator);
  if (select dispute_opened_at from public.refund_operations where id = replacement) is distinct from case_a then
    raise exception 'FAIL 1: the replacement took case B: %', (select dispute_opened_at from public.refund_operations where id = replacement);
  end if;
  -- Settling it leaves case B open.
  update public.refund_operations set status = 'provider_succeeded', provider_status = 'succeeded', refund_reference = 're_case_a_2' where id = replacement;
  perform public.settle_refund_operation(replacement);
  if (select (status, disputed_at) from public.orders where id = o) is distinct from ('disputed'::text, case_b) then
    raise exception 'FAIL 2: replacing case A''s refund closed case B';
  end if;

  -- 3. A refund reserved under no case keeps none, even with a case open now.
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency, transfer_reference)
  values (buyer, seller, 'delivered', 10000, 1000, 10000, 'USD', 'tr_case_none') returning id into o2;
  insert into public.payments(order_id, provider, provider_reference, status, amount_cents, currency)
  values (o2, 'stripe', 'pi_case_none', 'succeeded', 10000, 'USD');
  recovery := pg_temp.failed_refund(o2, 'case_none', operator, false);
  update public.orders set status = 'disputed', pre_dispute_status = 'delivered', disputed_at = case_b, disputed_by = buyer,
                           dispute_category = 'item_not_as_described' where id = o2;
  replacement := public.begin_refund_replacement(recovery, operator);
  if (select dispute_opened_at from public.refund_operations where id = replacement) is not null then
    raise exception 'FAIL 3: a replacement of a refund under no case was stamped with the open one';
  end if;
  raise notice 'all refund replacement case checks passed';
end $$;

rollback;
