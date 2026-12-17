-- An automatic refund the card provider refuses stops (20261223090000).
--   1. A final refusal: however many passes follow, one operation, one open
--      recovery, one "case opened" alert and one "attempts stopped" alert.
--      Both dispute clocks for the case stop, under the order's lock and in
--      their lists.
--   2. A temporary refusal is tried again after growing gaps, then stops.
--   3. An unknown outcome (a timeout) is not a refusal: it is adopted, and
--      nothing is counted.
--   4. Only staff trying again from the console lets the clock run again;
--      a refund that then succeeds closes the recovery. Closing the recovery
--      (a person dealt with it) starts nothing again.
--   5. A new case on the same order starts clean.
--   6. The same rule for a claimed offer, a completed return and the payout
--      deadline, in their lists and where they reserve. Staff refunds are
--      never held, and a refund staff or a buyer asked for doesn't count.
--   7. Closing the recovery after a temporary refusal stops attempts too,
--      for the day-ten clock, not-received, a claimed offer, a received
--      return and the payout deadline: many passes reserve nothing. "Try
--      again" is refused on a closed case; a staff refund still goes through.

-- A not-received case due on both clocks: escalated, unanswered for 11 days.
create function pg_temp.due_case(p_buyer uuid, p_seller uuid) returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.orders(buyer_id, seller_id, status, pre_dispute_status, subtotal_cents, platform_fee_cents, total_cents, currency,
                            shipped_at, disputed_at, disputed_by, dispute_category, dispute_reason,
                            dispute_escalated_at, dispute_respond_by)
  values (p_buyer, p_seller, 'disputed', 'shipped', 10000, 1000, 10000, 'USD',
          now() - interval '20 days', now() - interval '11 days', p_buyer, 'item_not_received', 'Never arrived',
          now() - interval '10 days', now() - interval '5 days')
  returning id into v;
  insert into public.payments(order_id, provider, provider_reference, status, amount_cents, currency)
  values (v, 'stripe', 'pi_' || replace(v::text, '-', ''), 'succeeded', 10000, 'USD');
  return v;
end $$;

create function pg_temp.sla(p_order uuid) returns jsonb language sql as $$
  select public.begin_dispute_sla_refund(p_order, (select disputed_at from public.orders where id = p_order), 10,
    'Day 10', 'scheduler:dispute_sla', 'system', 'pi_' || replace(p_order::text, '-', ''));
$$;
create function pg_temp.nr(p_order uuid) returns jsonb language sql as $$
  select public.begin_not_received_refund(p_order, (select disputed_at from public.orders where id = p_order),
    'Not received', 'scheduler:dispute_sla', 'system', 'auto_refunded', 'pi_' || replace(p_order::text, '-', ''));
$$;
create function pg_temp.reserved(r jsonb) returns boolean language sql as $$
  select coalesce((r->>'ok')::boolean, false) and coalesce((r->>'adopted')::boolean, false) = false;
$$;
-- What the app records when the card provider refuses (refunds.ts).
create function pg_temp.refuse(r jsonb, p_kind text, p_reason text) returns void language sql as $$
  update public.refund_operations set status = 'failed', failure_kind = p_kind, last_error = p_reason
   where id = (r->>'operation_id')::uuid;
$$;
-- Time passes past every gap.
create function pg_temp.later(p_order uuid) returns void language sql as $$
  update public.refund_operations set failed_at = failed_at - interval '2 days' where order_id = p_order and status = 'failed';
$$;
create function pg_temp.ops(p_order uuid) returns integer language sql as $$
  select count(*)::int from public.refund_operations where order_id = p_order;
$$;
create function pg_temp.recoveries(p_order uuid) returns integer language sql as $$
  select count(*)::int from public.payment_recoveries where order_id = p_order and kind = 'refund_failed';
$$;
create function pg_temp.alerts(p_order uuid, p_kind text) returns integer language sql as $$
  select count(*)::int from public.admin_alert_outbox where order_id = p_order and kind = p_kind;
$$;
create function pg_temp.sla_listed(p_order uuid) returns boolean language sql as $$
  select exists (select 1 from public.dispute_sla_due(now() - interval '10 days', 50) d where d.id = p_order);
$$;
create function pg_temp.nr_listed(p_order uuid) returns boolean language sql as $$
  select exists (select 1 from public.not_received_refunds_due(50) d where d.order_id = p_order);
$$;
create function pg_temp.as_admin(p_actor uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_actor, 'role', 'authenticated', 'aal', 'aal2', 'session_id', p_actor,
    'amr', json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))::text, true);
end $$;
create function pg_temp.as_server() returns void language plpgsql as $$
begin
  perform set_config('role', 'supabase_admin', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

grant execute on all routines in schema pg_temp to public;

begin;
do $$
declare
  buyer uuid := gen_random_uuid();
  seller uuid := gen_random_uuid();
  actor uuid := gen_random_uuid();
  o uuid;
  o2 uuid;
  r jsonb;
  first_op uuid;
  rec uuid;
  i integer;
begin
  insert into auth.users(id, email) values
    (buyer, 'retry-buyer@example.test'), (seller, 'retry-seller@example.test'), (actor, 'retry-admin@example.test');
  insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status, created_at, updated_at)
  values (gen_random_uuid(), actor, 'guard', 'totp', 'verified', now(), now());
  insert into public.admin_users(user_id, mfa_factor_id) select actor, id from auth.mfa_factors where user_id = actor;
  insert into auth.sessions(id, user_id, factor_id, aal, created_at, updated_at)
  select f.user_id, f.user_id, f.id, 'aal2', now(), now() from auth.mfa_factors f where f.user_id = actor;

  -- 1. A final refusal (no such payment), then many passes.
  o := pg_temp.due_case(buyer, seller);
  r := pg_temp.sla(o);
  if not pg_temp.reserved(r) then raise exception 'Fixture 1: the first pass reserved nothing: %', r; end if;
  first_op := (r->>'operation_id')::uuid;
  perform pg_temp.refuse(r, 'final', 'No such payment_intent');
  for i in 1..5 loop
    r := pg_temp.sla(o);
    if coalesce((r->>'ok')::boolean, false) or r->>'code' is distinct from 'refund_stopped' then
      raise exception 'FAIL 1a: pass % after a final refusal was not stopped: %', i, r;
    end if;
    r := pg_temp.nr(o);
    if coalesce((r->>'ok')::boolean, false) or r->>'code' is distinct from 'refund_stopped' then
      raise exception 'FAIL 1b: the not-received clock for the same case was not stopped: %', r;
    end if;
  end loop;
  if pg_temp.ops(o) <> 1 then raise exception 'FAIL 1c: % operations after a final refusal', pg_temp.ops(o); end if;
  if pg_temp.recoveries(o) <> 1 or (select count(*) from public.payment_recoveries where order_id = o and status = 'open') <> 1 then
    raise exception 'FAIL 1d: % recoveries after a final refusal', pg_temp.recoveries(o);
  end if;
  if (select recovery_id from public.refund_operations where id = first_op) is distinct from
     (select id from public.payment_recoveries where order_id = o) then
    raise exception 'FAIL 1e: the refused operation is not linked to its recovery';
  end if;
  -- A final refusal is told once, as a stop.
  if pg_temp.alerts(o, 'recovery_case_opened') <> 0 or pg_temp.alerts(o, 'refund_attempts_stopped') <> 1 then
    raise exception 'FAIL 1f: alerts after a final refusal: opened %, stopped %',
      pg_temp.alerts(o, 'recovery_case_opened'), pg_temp.alerts(o, 'refund_attempts_stopped');
  end if;
  if (select detail from public.payment_recoveries where order_id = o) not like '%still owed%' then
    raise exception 'FAIL 1g: the recovery does not say the buyer is still owed the refund: %',
      (select detail from public.payment_recoveries where order_id = o);
  end if;
  if pg_temp.sla_listed(o) or pg_temp.nr_listed(o) then
    raise exception 'FAIL 1h: a stopped case still takes a place in a clock''s list';
  end if;
  -- Staff are never held: their refund is their decision.
  r := public.begin_refund_operation(o, null, 'Admin refund', 'admin:x', 'admin', true, 'admin_refunded',
    'pi_' || replace(o::text, '-', ''), null, false);
  if not coalesce((r->>'ok')::boolean, false) then raise exception 'FAIL 1i: a stopped case held a staff refund: %', r; end if;

  -- 2. A temporary refusal: tried again after growing gaps, then stopped.
  o2 := pg_temp.due_case(buyer, seller);
  r := pg_temp.sla(o2);
  perform pg_temp.refuse(r, 'temporary', 'balance_insufficient');
  r := pg_temp.sla(o2);
  if coalesce((r->>'ok')::boolean, false) or r->>'code' is distinct from 'refund_backoff' then
    raise exception 'FAIL 2a: a temporary refusal was tried again at once: %', r;
  end if;
  if pg_temp.sla_listed(o2) then raise exception 'FAIL 2b: a case waiting out its gap is in the list'; end if;
  for i in 2..4 loop
    perform pg_temp.later(o2);
    if not pg_temp.sla_listed(o2) then raise exception 'FAIL 2c: attempt % is not listed once its gap passed', i; end if;
    r := pg_temp.sla(o2);
    if not pg_temp.reserved(r) then raise exception 'FAIL 2d: attempt % was not made after its gap: %', i, r; end if;
    perform pg_temp.refuse(r, 'temporary', 'balance_insufficient');
  end loop;
  perform pg_temp.later(o2);
  r := pg_temp.sla(o2);
  if coalesce((r->>'ok')::boolean, false) or r->>'code' is distinct from 'refund_stopped' then
    raise exception 'FAIL 2e: temporary refusals did not stop after their limit: %', r;
  end if;
  if pg_temp.ops(o2) <> 4 or pg_temp.recoveries(o2) <> 1
     or pg_temp.alerts(o2, 'recovery_case_opened') <> 1 or pg_temp.alerts(o2, 'refund_attempts_stopped') <> 1 then
    raise exception 'FAIL 2f: temporary refusals made ops %, recoveries %, opened %, stopped %',
      pg_temp.ops(o2), pg_temp.recoveries(o2), pg_temp.alerts(o2, 'recovery_case_opened'), pg_temp.alerts(o2, 'refund_attempts_stopped');
  end if;
  if (select detail from public.payment_recoveries where order_id = o2) not like '%4 times%' then
    raise exception 'FAIL 2g: the recovery does not count the attempts: %', (select detail from public.payment_recoveries where order_id = o2);
  end if;

  -- 3. A timeout is not a refusal: the same operation is adopted, nothing counted.
  o := pg_temp.due_case(buyer, seller);
  r := pg_temp.sla(o);
  first_op := (r->>'operation_id')::uuid;
  update public.refund_operations set status = 'provider_pending', attempts = 3, last_error = 'Request timed out' where id = first_op;
  r := pg_temp.sla(o);
  if not coalesce((r->>'adopted')::boolean, false) or (r->>'operation_id')::uuid is distinct from first_op then
    raise exception 'FAIL 3a: a timed-out refund was not adopted: %', r;
  end if;
  if pg_temp.recoveries(o) <> 0 or pg_temp.alerts(o, 'refund_attempts_stopped') <> 0 then
    raise exception 'FAIL 3b: a timeout was counted as a refusal';
  end if;
  raise notice 'PASS 1-3';
end $$;
rollback;

begin;
do $$
declare
  buyer uuid := gen_random_uuid();
  seller uuid := gen_random_uuid();
  actor uuid := gen_random_uuid();
  o uuid;
  o2 uuid;
  r jsonb;
  rec uuid;
  op uuid;
begin
  insert into auth.users(id, email) values
    (buyer, 'retry4-buyer@example.test'), (seller, 'retry4-seller@example.test'), (actor, 'retry4-admin@example.test');
  insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status, created_at, updated_at)
  values (gen_random_uuid(), actor, 'guard', 'totp', 'verified', now(), now());
  insert into public.admin_users(user_id, mfa_factor_id) select actor, id from auth.mfa_factors where user_id = actor;
  insert into auth.sessions(id, user_id, factor_id, aal, created_at, updated_at)
  select f.user_id, f.user_id, f.id, 'aal2', now(), now() from auth.mfa_factors f where f.user_id = actor;

  -- 4a. Staff try again from the console: the clock runs again.
  o := pg_temp.due_case(buyer, seller);
  r := pg_temp.sla(o);
  perform pg_temp.refuse(r, 'final', 'No such payment_intent');
  rec := (select id from public.payment_recoveries where order_id = o);
  perform pg_temp.as_admin(actor);
  perform public.execute_admin_command('recovery.retry_refund', rec, 'The payment record was corrected', jsonb_build_object('orderId', o));
  perform pg_temp.as_server();
  if not exists (select 1 from public.admin_audit_log where action = 'recovery.retry_refund' and subject_id = rec) then
    raise exception 'FAIL 4a: trying again is not audited';
  end if;
  if not pg_temp.sla_listed(o) then raise exception 'FAIL 4b: the case is not listed after staff tried again'; end if;
  r := pg_temp.sla(o);
  if not pg_temp.reserved(r) then raise exception 'FAIL 4c: the clock did not run again after staff tried again: %', r; end if;
  op := (r->>'operation_id')::uuid;
  -- 4d. That refund succeeds: the recovery closes on its own.
  update public.refund_operations set status = 'provider_succeeded', provider_status = 'succeeded',
    refund_reference = 're_' || replace(op::text, '-', '') where id = op;
  if (select status from public.payment_recoveries where id = rec) <> 'recovered' then
    raise exception 'FAIL 4d: a refund that went through left its recovery open';
  end if;
  -- 4e. Refused again after staff tried again: told again, on the same recovery.
  o2 := pg_temp.due_case(buyer, seller);
  r := pg_temp.sla(o2);
  perform pg_temp.refuse(r, 'final', 'No such payment_intent');
  rec := (select id from public.payment_recoveries where order_id = o2);
  perform pg_temp.as_admin(actor);
  perform public.execute_admin_command('recovery.retry_refund', rec, 'Tried a fix', jsonb_build_object('orderId', o2));
  perform pg_temp.as_server();
  r := pg_temp.sla(o2);
  perform pg_temp.refuse(r, 'final', 'No such payment_intent');
  if pg_temp.recoveries(o2) <> 1 or pg_temp.alerts(o2, 'refund_attempts_stopped') <> 2
     or (select status from public.payment_recoveries where id = rec) <> 'open' then
    raise exception 'FAIL 4e: a refusal after a retry: recoveries %, stopped alerts %',
      pg_temp.recoveries(o2), pg_temp.alerts(o2, 'refund_attempts_stopped');
  end if;
  -- 4f. Closing the recovery starts nothing again: a person dealt with it.
  perform pg_temp.as_admin(actor);
  perform public.execute_admin_command('recovery.written_off', rec, 'Refunded by hand', jsonb_build_object('orderId', o2));
  perform pg_temp.as_server();
  r := pg_temp.sla(o2);
  if coalesce((r->>'ok')::boolean, false) or r->>'code' is distinct from 'refund_stopped' then
    raise exception 'FAIL 4f: closing the recovery let the clock run again: %', r;
  end if;
  if pg_temp.sla_listed(o2) then raise exception 'FAIL 4g: a case whose recovery staff closed is listed again'; end if;

  -- 5. A new case on the same order starts clean.
  o := pg_temp.due_case(buyer, seller);
  r := pg_temp.sla(o);
  perform pg_temp.refuse(r, 'final', 'No such payment_intent');
  perform set_config('session_replication_role', 'replica', true);
  update public.orders set disputed_at = now() - interval '12 days' where id = o;
  perform set_config('session_replication_role', 'origin', true);
  r := pg_temp.sla(o);
  if not pg_temp.reserved(r) then raise exception 'FAIL 5: a new case inherited the last case''s stop: %', r; end if;
  raise notice 'PASS 4-5';
end $$;
rollback;

begin;
do $$
declare
  buyer uuid := gen_random_uuid();
  seller uuid := gen_random_uuid();
  o uuid;
  o2 uuid;
  ret uuid;
  r jsonb;
  pass jsonb;
begin
  insert into auth.users(id, email) values (buyer, 'retry6-buyer@example.test'), (seller, 'retry6-seller@example.test');

  -- 6a. A claimed offer whose refund was refused for good.
  o := pg_temp.due_case(buyer, seller);
  perform set_config('session_replication_role', 'replica', true);
  update public.orders set refund_offer_cents = 4000, refund_offered_at = null, updated_at = now() - interval '1 hour' where id = o;
  perform set_config('session_replication_role', 'origin', true);
  -- The buyer's own claim was refused: theirs, not counted.
  r := public.begin_request_refund_operation('offer:' || o || ':x', o, 4000, 'Accepted', 'buyer:' || buyer, 'buyer', true,
    'refund_accepted', 'pi_' || replace(o::text, '-', ''));
  perform pg_temp.refuse(r, 'final', 'No such payment_intent');
  if private.order_refund_attempts_hold(o) is not null then
    raise exception 'FAIL 6a: a buyer''s own refused claim held the automatic refund back';
  end if;
  -- The worker starts it again, and that is refused for good.
  r := public.begin_request_refund_operation('offer:' || o || ':x', o, 4000, 'Accepted', 'scheduler:dispute_sla', 'system', true,
    'refund_accepted', 'pi_' || replace(o::text, '-', ''));
  perform pg_temp.refuse(r, 'final', 'No such payment_intent');
  update public.refund_operations set created_at = now() - interval '1 hour', updated_at = now() - interval '1 hour' where order_id = o;
  perform set_config('session_replication_role', 'replica', true);
  update public.orders set updated_at = now() - interval '1 hour' where id = o;
  perform set_config('session_replication_role', 'origin', true);
  if exists (select 1 from public.claimed_refund_offers_due(50) d where d.order_id = o) then
    raise exception 'FAIL 6a: a stopped claimed offer is still listed';
  end if;
  r := public.resume_claimed_refund_offer(o, 'Accepted', 'scheduler:dispute_sla', 'system', 'pi_' || replace(o::text, '-', ''));
  if coalesce((r->>'ok')::boolean, false) or r->>'code' is distinct from 'refund_stopped' then
    raise exception 'FAIL 6b: a stopped claimed offer was started again: %', r;
  end if;

  -- 6c. A received return whose refund was refused for good.
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency, delivered_at)
  values (buyer, seller, 'delivered', 10000, 1000, 10000, 'USD', now() - interval '3 days') returning id into o2;
  insert into public.payments(order_id, provider, provider_reference, status, amount_cents, currency)
  values (o2, 'stripe', 'pi_' || replace(o2::text, '-', ''), 'succeeded', 10000, 'USD');
  insert into public.returns(order_id, requested_by, return_type, reason, responsibility, status, refund_amount_cents)
  values (o2, buyer, 'shop_policy', 'x', 'buyer', 'requested', 10000) returning id into ret;
  perform set_config('session_replication_role', 'replica', true);
  update public.returns set status = 'received', received_at = now() where id = ret;
  perform set_config('session_replication_role', 'origin', true);
  if not exists (select 1 from public.returns_due_completion(50) d where d.id = ret) then
    raise exception 'Fixture 6c: the received return is not due';
  end if;
  r := public.begin_request_refund_operation('return:' || ret, o2, 10000, 'Return received', 'return:' || ret, 'system', false,
    'refund_accepted', 'pi_' || replace(o2::text, '-', ''));
  perform pg_temp.refuse(r, 'final', 'charge_already_refunded');
  r := public.begin_request_refund_operation('return:' || ret, o2, 10000, 'Return received', 'return:' || ret, 'system', false,
    'refund_accepted', 'pi_' || replace(o2::text, '-', ''));
  if coalesce((r->>'ok')::boolean, false) or r->>'code' is distinct from 'refund_stopped' then
    raise exception 'FAIL 6c: a stopped return refund was reserved again: %', r;
  end if;
  if exists (select 1 from public.returns_due_completion(50) d where d.id = ret) then
    raise exception 'FAIL 6d: a stopped return still takes a place in the list';
  end if;

  -- 6e. The payout deadline: stopped where it reserves, and not handed out.
  delete from public.job_config where key = 'payments_mode';
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'paid', 10000, 1000, 10000, 'USD') returning id into o;
  insert into public.payments(order_id, provider, provider_reference, status, amount_cents, currency)
  values (o, 'stripe', 'pi_' || replace(o::text, '-', ''), 'succeeded', 10000, 'USD');
  insert into private.payout_deadline_cancellations(order_id, seller_id) values (o, seller);
  r := public.begin_payout_deadline_refund(o, 'Deadline', 'scheduler:payout_deadline', 'system', null, 'pi_' || replace(o::text, '-', ''));
  if not pg_temp.reserved(r) then raise exception 'Fixture 6e: the deadline reserved nothing: %', r; end if;
  perform pg_temp.refuse(r, 'final', 'No such payment_intent');
  r := public.begin_payout_deadline_refund(o, 'Deadline', 'scheduler:payout_deadline', 'system', null, 'pi_' || replace(o::text, '-', ''));
  if coalesce((r->>'ok')::boolean, false) or r->>'code' is distinct from 'refund_stopped' then
    raise exception 'FAIL 6e: a stopped deadline refund was reserved again: %', r;
  end if;
  update private.payout_deadline_cancellations set next_attempt_at = now() - interval '1 minute' where order_id = o;
  pass := public.claim_payout_deadline_cancellations(50);
  if exists (select 1 from jsonb_array_elements(pass->'orders') e where (e->>'order_id')::uuid = o) then
    raise exception 'FAIL 6f: a stopped deadline refund was handed out: %', pass;
  end if;
  raise notice 'PASS 6';
end $$;
rollback;

-- Closes a recovery as staff do from the console.
create function pg_temp.close_recovery(p_order uuid, p_actor uuid) returns uuid language plpgsql as $$
declare v uuid := (select id from public.payment_recoveries where order_id = p_order and status = 'open' and kind = 'refund_failed');
begin
  if v is null then raise exception 'Fixture 7: no open recovery on %', p_order; end if;
  perform pg_temp.as_admin(p_actor);
  perform public.execute_admin_command('recovery.recovered', v, 'Refunded the buyer another way', jsonb_build_object('orderId', p_order));
  perform pg_temp.as_server();
  return v;
end $$;
grant execute on all routines in schema pg_temp to public;

begin;
do $$
declare
  buyer uuid := gen_random_uuid();
  seller uuid := gen_random_uuid();
  actor uuid := gen_random_uuid();
  o uuid;
  ret uuid;
  rec uuid;
  r jsonb;
  pass jsonb;
  i integer;
  refused boolean;
begin
  insert into auth.users(id, email) values
    (buyer, 'retry7-buyer@example.test'), (seller, 'retry7-seller@example.test'), (actor, 'retry7-admin@example.test');
  insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status, created_at, updated_at)
  values (gen_random_uuid(), actor, 'guard', 'totp', 'verified', now(), now());
  insert into public.admin_users(user_id, mfa_factor_id) select actor, id from auth.mfa_factors where user_id = actor;
  insert into auth.sessions(id, user_id, factor_id, aal, created_at, updated_at)
  select f.user_id, f.user_id, f.id, 'aal2', now(), now() from auth.mfa_factors f where f.user_id = actor;

  -- 7a. The day-ten clock and not-received: a short balance, then staff
  --     close the recovery. However much time passes, nothing is reserved.
  o := pg_temp.due_case(buyer, seller);
  r := pg_temp.sla(o);
  perform pg_temp.refuse(r, 'temporary', 'balance_insufficient');
  rec := pg_temp.close_recovery(o, actor);
  perform pg_temp.later(o);
  for i in 1..5 loop
    r := pg_temp.sla(o);
    if coalesce((r->>'ok')::boolean, false) or r->>'code' is distinct from 'refund_stopped' then
      raise exception 'FAIL 7a: pass % after staff closed the recovery reserved or waited: %', i, r;
    end if;
    r := pg_temp.nr(o);
    if coalesce((r->>'ok')::boolean, false) or r->>'code' is distinct from 'refund_stopped' then
      raise exception 'FAIL 7a: not-received pass % after staff closed the recovery: %', i, r;
    end if;
  end loop;
  if pg_temp.ops(o) <> 1 or pg_temp.sla_listed(o) or pg_temp.nr_listed(o) then
    raise exception 'FAIL 7b: closing after a temporary refusal: % operations, listed %/%', pg_temp.ops(o), pg_temp.sla_listed(o), pg_temp.nr_listed(o);
  end if;
  -- 7c. "Try again" is refused on a closed case.
  refused := false;
  begin
    perform pg_temp.as_admin(actor);
    perform public.execute_admin_command('recovery.retry_refund', rec, 'Again', jsonb_build_object('orderId', o));
  exception when others then refused := true;
  end;
  perform pg_temp.as_server();
  if not refused then raise exception 'FAIL 7c: a closed case was tried again'; end if;
  -- 7d. A refund staff start from the order page still goes through.
  r := public.begin_refund_operation(o, null, 'Admin refund', 'admin:x', 'admin', true, 'admin_refunded',
    'pi_' || replace(o::text, '-', ''), null, false);
  if not coalesce((r->>'ok')::boolean, false) then raise exception 'FAIL 7d: a closed case held a staff refund: %', r; end if;

  -- 7e. A claimed offer.
  o := pg_temp.due_case(buyer, seller);
  perform set_config('session_replication_role', 'replica', true);
  update public.orders set refund_offer_cents = 4000, refund_offered_at = null where id = o;
  perform set_config('session_replication_role', 'origin', true);
  r := public.begin_request_refund_operation('offer:' || o || ':x', o, 4000, 'Accepted', 'scheduler:dispute_sla', 'system', true,
    'refund_accepted', 'pi_' || replace(o::text, '-', ''));
  perform pg_temp.refuse(r, 'temporary', 'balance_insufficient');
  perform pg_temp.close_recovery(o, actor);
  perform pg_temp.later(o);
  update public.refund_operations set created_at = now() - interval '1 hour', updated_at = now() - interval '1 hour' where order_id = o;
  perform set_config('session_replication_role', 'replica', true);
  update public.orders set updated_at = now() - interval '1 hour' where id = o;
  perform set_config('session_replication_role', 'origin', true);
  if exists (select 1 from public.claimed_refund_offers_due(50) d where d.order_id = o) then
    raise exception 'FAIL 7e: a claimed offer whose recovery staff closed is listed again';
  end if;
  r := public.resume_claimed_refund_offer(o, 'Accepted', 'scheduler:dispute_sla', 'system', 'pi_' || replace(o::text, '-', ''));
  if coalesce((r->>'ok')::boolean, false) or pg_temp.ops(o) <> 1 then
    raise exception 'FAIL 7e: a claimed offer whose recovery staff closed was started again: %', r;
  end if;

  -- 7f. A received return.
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency, delivered_at)
  values (buyer, seller, 'delivered', 10000, 1000, 10000, 'USD', now() - interval '3 days') returning id into o;
  insert into public.payments(order_id, provider, provider_reference, status, amount_cents, currency)
  values (o, 'stripe', 'pi_' || replace(o::text, '-', ''), 'succeeded', 10000, 'USD');
  insert into public.returns(order_id, requested_by, return_type, reason, responsibility, status, refund_amount_cents)
  values (o, buyer, 'shop_policy', 'x', 'buyer', 'requested', 10000) returning id into ret;
  perform set_config('session_replication_role', 'replica', true);
  update public.returns set status = 'received', received_at = now() where id = ret;
  perform set_config('session_replication_role', 'origin', true);
  r := public.begin_request_refund_operation('return:' || ret, o, 10000, 'Return received', 'return:' || ret, 'system', false,
    'refund_accepted', 'pi_' || replace(o::text, '-', ''));
  perform pg_temp.refuse(r, 'temporary', 'balance_insufficient');
  perform pg_temp.close_recovery(o, actor);
  perform pg_temp.later(o);
  if exists (select 1 from public.returns_due_completion(50) d where d.id = ret) then
    raise exception 'FAIL 7f: a return whose recovery staff closed is listed again';
  end if;
  r := public.begin_request_refund_operation('return:' || ret, o, 10000, 'Return received', 'return:' || ret, 'system', false,
    'refund_accepted', 'pi_' || replace(o::text, '-', ''));
  if coalesce((r->>'ok')::boolean, false) or pg_temp.ops(o) <> 1 then
    raise exception 'FAIL 7f: a return whose recovery staff closed reserved again: %', r;
  end if;

  -- 7g. The payout deadline.
  delete from public.job_config where key = 'payments_mode';
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'paid', 10000, 1000, 10000, 'USD') returning id into o;
  insert into public.payments(order_id, provider, provider_reference, status, amount_cents, currency)
  values (o, 'stripe', 'pi_' || replace(o::text, '-', ''), 'succeeded', 10000, 'USD');
  insert into private.payout_deadline_cancellations(order_id, seller_id) values (o, seller);
  r := public.begin_payout_deadline_refund(o, 'Deadline', 'scheduler:payout_deadline', 'system', null, 'pi_' || replace(o::text, '-', ''));
  perform pg_temp.refuse(r, 'temporary', 'balance_insufficient');
  perform pg_temp.close_recovery(o, actor);
  perform pg_temp.later(o);
  update private.payout_deadline_cancellations set next_attempt_at = now() - interval '1 minute' where order_id = o;
  pass := public.claim_payout_deadline_cancellations(50);
  if exists (select 1 from jsonb_array_elements(pass->'orders') e where (e->>'order_id')::uuid = o) then
    raise exception 'FAIL 7g: a deadline refund whose recovery staff closed was handed out: %', pass;
  end if;
  r := public.begin_payout_deadline_refund(o, 'Deadline', 'scheduler:payout_deadline', 'system', null, 'pi_' || replace(o::text, '-', ''));
  if coalesce((r->>'ok')::boolean, false) or pg_temp.ops(o) <> 1 then
    raise exception 'FAIL 7g: a deadline refund whose recovery staff closed reserved again: %', r;
  end if;
  raise notice 'PASS 7';
  raise notice 'all refund retry limit checks passed';
end $$;
rollback;
