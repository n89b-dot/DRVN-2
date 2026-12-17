-- A return and a staff refund never add up to more than the order
-- (20261222000000).
--   1. While a return is under way, staff can't make a partial refund beside
--      it; a full refund is made, and closes the return once it settles.
--   2. A new return's amount is never more than what is left to refund:
--      protection and shop-policy returns alike. A shop-policy return isn't
--      opened while a refund is on its way.
--   3. What a return asks for at the end is cut to what is left.
--   4. While a return is active, a staff refund waits for any refund on its
--      way, and is measured against what has settled.
begin;

create function pg_temp.order_with_items(p_buyer uuid, p_seller uuid, p_status text) returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.orders(buyer_id, seller_id, status, pre_dispute_status, subtotal_cents, platform_fee_cents, total_cents, currency,
                            shipped_at, delivered_at, disputed_at, disputed_by, dispute_category, dispute_reason)
  values (p_buyer, p_seller, p_status, case when p_status = 'disputed' then 'delivered' end, 10000, 1000, 10000, 'USD',
          now() - interval '6 days', now() - interval '3 days',
          case when p_status = 'disputed' then now() - interval '1 day' end, case when p_status = 'disputed' then p_buyer end,
          case when p_status = 'disputed' then 'item_not_as_described' end, case when p_status = 'disputed' then 'Wrong part' end)
  returning id into v;
  insert into public.order_items(order_id, title, price_cents, shipping_cents, commercial_snapshot)
  values (v, 'Part', 10000, 0,
          '{"commercial": {"return_policy": {"returns_accepted": true, "window_days": 30}}}'::jsonb);
  insert into public.payments(order_id, provider, provider_reference, status, amount_cents, currency)
  values (v, 'stripe', 'pi_' || replace(v::text, '-', ''), 'succeeded', 10000, 'USD');
  return v;
end $$;

-- A refund made in full at the card provider and settled.
create function pg_temp.settle(p_op uuid) returns void language plpgsql as $$
begin
  update public.refund_operations set status = 'provider_succeeded', provider_status = 'succeeded',
    refund_reference = 're_' || replace(p_op::text, '-', '') where id = p_op;
  perform public.settle_refund_operation(p_op);
end $$;

grant execute on all routines in schema pg_temp to public;

do $$
declare
  buyer uuid := gen_random_uuid();
  seller uuid := gen_random_uuid();
  o uuid;
  r jsonb;
  ret uuid;
  op uuid;
  amt int;
begin
  insert into auth.users(id, email) values (buyer, 'cap-buyer@example.test'), (seller, 'cap-seller@example.test');

  -- 1. A protection return under way.
  o := pg_temp.order_with_items(buyer, seller, 'disputed');
  r := public.create_protection_return(o, seller, null, 7);
  ret := (r->>'return_id')::uuid;
  if ret is null then raise exception 'Fixture 1: no return: %', r; end if;
  -- 1a. Staff partial refund beside it: refused, nothing reserved.
  r := public.begin_refund_operation(o, 3000, 'Admin refund: goodwill', 'admin:x', 'admin', true, 'admin_refunded', 'pi_' || replace(o::text, '-', ''));
  if coalesce((r->>'ok')::boolean, false) or exists (select 1 from public.refund_operations where order_id = o) then
    raise exception 'FAIL 1a: staff made a partial refund beside an active return: %', r;
  end if;
  if r->>'code' is distinct from 'return' then
    raise exception 'FAIL 1b: the refusal does not point to the return: %', r;
  end if;
  -- Other paths' partial refunds are their own business (the return's own refund, below).
  -- 1c. Staff full refund: made, and the return is closed when it settles.
  r := public.begin_refund_operation(o, null, 'Admin refund: full', 'admin:x', 'admin', true, 'admin_refunded', 'pi_' || replace(o::text, '-', ''));
  if not coalesce((r->>'ok')::boolean, false) then raise exception 'FAIL 1c: staff could not refund in full: %', r; end if;
  perform pg_temp.settle((r->>'operation_id')::uuid);
  if (select status from public.returns where id = ret) <> 'cancelled' then
    raise exception 'FAIL 1d: a full refund left the return open (%)', (select status from public.returns where id = ret);
  end if;

  -- 2a. A protection return after an earlier partial refund: capped.
  o := pg_temp.order_with_items(buyer, seller, 'disputed');
  r := public.begin_refund_operation(o, 3000, 'Admin refund: goodwill', 'admin:x', 'admin', false, null, 'pi_' || replace(o::text, '-', ''));
  perform pg_temp.settle((r->>'operation_id')::uuid);
  r := public.create_protection_return(o, seller, null, 7);
  select refund_amount_cents into amt from public.returns where id = (r->>'return_id')::uuid;
  if amt is distinct from 7000 then
    raise exception 'FAIL 2a: a protection return asks for % with 7000 left to refund', amt;
  end if;

  -- 2b. A shop-policy return after an earlier partial refund: capped.
  o := pg_temp.order_with_items(buyer, seller, 'delivered');
  r := public.begin_refund_operation(o, 2500, 'Admin refund: goodwill', 'admin:x', 'admin', false, null, 'pi_' || replace(o::text, '-', ''));
  op := (r->>'operation_id')::uuid;
  -- 2c. ... but not while that refund is on its way.
  r := public.create_shop_policy_return(o, buyer, 'Changed my mind');
  if coalesce((r->>'ok')::boolean, false) then
    raise exception 'FAIL 2c: a shop-policy return was opened while a refund is on its way: %', r;
  end if;
  perform pg_temp.settle(op);
  r := public.create_shop_policy_return(o, buyer, 'Changed my mind');
  select refund_amount_cents into amt from public.returns where id = (r->>'return_id')::uuid;
  if amt is distinct from 7500 then
    raise exception 'FAIL 2b: a shop-policy return asks for % with 7500 left to refund', amt;
  end if;

  -- 3. At the end: a return asking for more than is left is cut to it.
  o := pg_temp.order_with_items(buyer, seller, 'delivered');
  r := public.begin_refund_operation(o, 4000, 'Admin refund: goodwill', 'admin:x', 'admin', false, null, 'pi_' || replace(o::text, '-', ''));
  perform pg_temp.settle((r->>'operation_id')::uuid);
  insert into public.returns(order_id, requested_by, return_type, reason, responsibility, status, refund_amount_cents)
  values (o, buyer, 'shop_policy', 'x', 'buyer', 'requested', 10000) returning id into ret;
  perform set_config('session_replication_role', 'replica', true);
  update public.returns set status = 'received', refund_amount_cents = 10000 where id = ret;
  perform set_config('session_replication_role', 'origin', true);
  r := public.begin_request_refund_operation('return:' || ret, o, 10000, 'Shop-policy return received', 'return:' || ret,
    'system', false, null, 'pi_' || replace(o::text, '-', ''));
  if not coalesce((r->>'ok')::boolean, false) or (r->>'amount_cents')::int <> 6000 then
    raise exception 'FAIL 3: a return''s refund at the end was not cut to what is left (6000): %', r;
  end if;

  -- 4. (review five, 5) A return's $80 refund is on its way: staff can't
  --    refund the $20 beside it as if it were "the rest", nor anything,
  --    until that refund settles; then they are measured against what has
  --    settled.
  o := pg_temp.order_with_items(buyer, seller, 'delivered');
  insert into public.returns(order_id, requested_by, return_type, reason, responsibility, status, refund_amount_cents)
  values (o, buyer, 'shop_policy', 'x', 'buyer', 'requested', 8000) returning id into ret;
  perform set_config('session_replication_role', 'replica', true);
  update public.returns set status = 'received' where id = ret;
  perform set_config('session_replication_role', 'origin', true);
  r := public.begin_request_refund_operation('return:' || ret, o, 8000, 'Shop-policy return received', 'return:' || ret,
    'system', false, null, 'pi_' || replace(o::text, '-', ''));
  op := (r->>'operation_id')::uuid;
  r := public.begin_refund_operation(o, 2000, 'Admin refund: the rest', 'admin:x', 'admin', false, null, 'pi_' || replace(o::text, '-', ''));
  if coalesce((r->>'ok')::boolean, false) or r->>'code' is distinct from 'refunding' then
    raise exception 'FAIL 4a: staff refunded beside a return whose refund is on its way: %', r;
  end if;
  r := public.begin_refund_operation(o, null, 'Admin refund: full', 'admin:x', 'admin', false, null, 'pi_' || replace(o::text, '-', ''));
  if coalesce((r->>'ok')::boolean, false) then
    raise exception 'FAIL 4b: a staff "full" refund was taken from what is left after a refund still on its way: %', r;
  end if;
  if (select count(*) from public.refund_operations where order_id = o) <> 1 then
    raise exception 'FAIL 4c: a staff refund was reserved beside the return''s';
  end if;

  raise notice 'all return refund cap checks passed';
end $$;

rollback;
