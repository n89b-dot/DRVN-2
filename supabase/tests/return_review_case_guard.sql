-- A return sent to staff review opens the order's case in the same step as
-- the return's own change, and a repeat never resets a case staff have taken
-- (20261222030000, open_return_review_case). A late tracking review of a
-- return that is no longer in transit changes nothing.
begin;

do $$
declare
  seller uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  staff uuid := gen_random_uuid();
  o uuid;
  ret uuid;
  r jsonb;
  c public.ops_cases;
begin
  insert into auth.users(id, email) values (seller, 'review-seller@example.test'), (buyer, 'review-buyer@example.test'), (staff, 'review-staff@example.test');
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency, delivered_at)
  values (buyer, seller, 'delivered', 10000, 1000, 10000, 'USD', now() - interval '3 days') returning id into o;
  insert into public.returns(order_id, requested_by, return_type, reason, responsibility, status, refund_amount_cents)
  values (o, buyer, 'shop_policy', 'x', 'buyer', 'requested', 10000) returning id into ret;
  perform set_config('session_replication_role', 'replica', true);
  update public.returns set status = 'in_transit' where id = ret;
  perform set_config('session_replication_role', 'origin', true);

  -- 1. No case yet: one is opened, high priority, and the return is unchanged.
  r := public.open_return_review_case(ret, 'Return delivery to check', false);
  select * into c from public.ops_cases where order_id = o;
  if not coalesce((r->>'ok')::boolean, false) or c.status <> 'open' or c.priority <> 'high' then
    raise exception 'FAIL 1: no open review case: % %', r, c;
  end if;
  if (select status from public.returns where id = ret) <> 'in_transit' then raise exception 'FAIL 1b: the review moved the return'; end if;

  -- 2. Staff take it; a repeat keeps their claim, assignee and summary.
  update public.ops_cases set status = 'claimed', assigned_to = staff, summary = 'Looking into it' where id = c.id;
  r := public.open_return_review_case(ret, 'Return delivery to check', false);
  select * into c from public.ops_cases where order_id = o;
  if c.status <> 'claimed' or c.assigned_to is distinct from staff or c.summary <> 'Looking into it' then
    raise exception 'FAIL 2: a repeat reset a case staff had taken: %', c;
  end if;

  -- 3. A resolved case opens again.
  update public.ops_cases set status = 'resolved', resolved_at = now() where id = c.id;
  r := public.open_return_review_case(ret, 'Return-condition dispute', true);
  select * into c from public.ops_cases where order_id = o;
  if c.status <> 'open' or c.resolved_at is not null then raise exception 'FAIL 3: a resolved case was not opened again: %', c; end if;
  -- 3b. Escalating: in transit to escalated, with the case, in one step.
  if (select status from public.returns where id = ret) <> 'escalated' then
    raise exception 'FAIL 3b: the return was not escalated with its case';
  end if;
  -- 3c. Again: nothing changes, still fine.
  r := public.open_return_review_case(ret, 'Return-condition dispute', true);
  if not coalesce((r->>'ok')::boolean, false) then raise exception 'FAIL 3c: a repeat escalation was refused: %', r; end if;

  -- 4. A return not at inspection can't be escalated, and no case is touched.
  update public.ops_cases set status = 'resolved', resolved_at = now() where order_id = o;
  perform set_config('session_replication_role', 'replica', true);
  update public.returns set status = 'completed' where id = ret;
  perform set_config('session_replication_role', 'origin', true);
  r := public.open_return_review_case(ret, 'Return-condition dispute', true);
  if coalesce((r->>'ok')::boolean, false) or (select status from public.ops_cases where order_id = o) <> 'resolved' then
    raise exception 'FAIL 4: a finished return was escalated or its case reopened: %', r;
  end if;

  -- 4b. (review five, 10) Tracking's review of a return that has since been
  --     finished (a full refund cancelled it) is a finished no-op under the
  --     lock: the resolved case stays resolved.
  perform set_config('session_replication_role', 'replica', true);
  update public.returns set status = 'cancelled' where id = ret;
  perform set_config('session_replication_role', 'origin', true);
  r := public.open_return_review_case(ret, 'Return delivery to check', false);
  if not coalesce((r->>'ok')::boolean, false) or not coalesce((r->>'skipped')::boolean, false)
     or (select status from public.ops_cases where order_id = o) <> 'resolved' then
    raise exception 'FAIL 4b: a late tracking review reopened the case of a finished return: %', r;
  end if;
  -- 4c. Nor one that moved on in the meantime (the seller confirmed it).
  perform set_config('session_replication_role', 'replica', true);
  update public.returns set status = 'received' where id = ret;
  perform set_config('session_replication_role', 'origin', true);
  r := public.open_return_review_case(ret, 'Return delivery to check', false);
  if not coalesce((r->>'skipped')::boolean, false) or (select status from public.ops_cases where order_id = o) <> 'resolved' then
    raise exception 'FAIL 4c: a late tracking review reopened the case of a return that moved on: %', r;
  end if;

  -- 5. Only the server calls it.
  if has_function_privilege('authenticated', 'public.open_return_review_case(uuid,text,boolean)', 'execute') then
    raise exception 'FAIL 5: members can open review cases';
  end if;
  raise notice 'all return review case checks passed';
end $$;

rollback;
