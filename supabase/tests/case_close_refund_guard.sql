-- A case can't be closed or reopened while its refund is on its way, and a
-- refund settles only the case it was reserved for (20261221210000).
--   1. One session: with a refund reserved on an open case, the buyer's
--      close (order_close_dispute) and staff resolving for the seller (the
--      admin_resolved write) are refused; with a refund in flight after a
--      case closed by refund, reopening is refused. Once the refund has
--      settled, the close goes through.
--   2. A refund reserved for one case doesn't settle another: an operation
--      stamped with case A, settled after the order moved to case B, leaves
--      case B open.
--   3. Two sessions (dblink): the day-10 clock reserves the case's refund
--      while the buyer's close waits on the order's lock; when the clock
--      commits, the waiting close is refused.
-- Part 3 commits its fixtures and removes them at the end (and at the start).

create function pg_temp.cc_cleanup() returns void language plpgsql as $$
declare
  v_users uuid[] := array(select id from auth.users where email in ('cc-race-seller@example.test', 'cc-race-buyer@example.test'));
  v_orders uuid[] := array(select id from public.orders where buyer_id = any(v_users) or seller_id = any(v_users));
begin
  perform set_config('session_replication_role', 'replica', true);
  delete from public.refund_operations where order_id = any(v_orders);
  delete from public.order_dispute_history where order_id = any(v_orders);
  delete from public.ops_cases where order_id = any(v_orders);
  delete from public.notifications where user_id = any(v_users);
  delete from public.payments where order_id = any(v_orders);
  delete from public.orders where id = any(v_orders);
  delete from public.profiles where id = any(v_users);
  delete from auth.users where id = any(v_users);
  -- Replica mode skips the trigger that keeps this index in step.
  delete from public.account_emails where email in ('cc-race-seller@example.test', 'cc-race-buyer@example.test');
  perform set_config('session_replication_role', 'origin', true);
end $$;

create function pg_temp.disputed(p_buyer uuid, p_seller uuid, p_age interval) returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.orders(buyer_id, seller_id, status, pre_dispute_status, subtotal_cents, platform_fee_cents, total_cents, currency,
                            delivered_at, disputed_at, disputed_by, dispute_category, dispute_reason)
  values (p_buyer, p_seller, 'disputed', 'delivered', 10000, 1000, 10000, 'USD', now() - p_age - interval '1 day',
          now() - p_age, p_buyer, 'item_not_as_described', 'Not the part shown')
  returning id into v;
  insert into public.payments(order_id, provider, provider_reference, status, amount_cents, currency)
  values (v, 'stripe', 'pi_' || replace(v::text, '-', ''), 'succeeded', 10000, 'USD');
  return v;
end $$;

grant execute on all routines in schema pg_temp to public;

select pg_temp.cc_cleanup();

-- 1 and 2: one session, rolled back.
begin;
do $$
declare
  buyer uuid := gen_random_uuid();
  seller uuid := gen_random_uuid();
  o uuid;
  r jsonb;
  op uuid;
  c text;
  case_a timestamptz;
begin
  insert into auth.users(id, email) values (buyer, 'cc-one-buyer@example.test'), (seller, 'cc-one-seller@example.test');

  -- 1a. A refund reserved on the open case: the buyer's close is refused.
  o := pg_temp.disputed(buyer, seller, interval '2 days');
  r := public.begin_refund_operation(o, 3000, 'Partial for the case', 'admin', 'admin', true, 'admin_refunded', 'pi_' || replace(o::text, '-', ''));
  if not coalesce((r->>'ok')::boolean, false) then raise exception 'Fixture 1a: no refund reserved: %', r; end if;
  begin
    c := public.order_close_dispute(o, 'closed_by_buyer', now(), buyer);
    raise exception 'FAIL 1a: the buyer closed the case with its refund reserved (%)', c;
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;

  -- 1b. Staff resolving it for the seller (the same write the admin command makes).
  begin
    update public.orders set status = 'delivered', dispute_resolved_at = now(), dispute_outcome = 'admin_resolved',
      refund_offer_cents = null, refund_offered_at = null where id = o;
    raise exception 'FAIL 1b: staff resolved the case for the seller with its refund reserved';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  if (select status from public.orders where id = o) <> 'disputed' then
    raise exception 'FAIL 1c: the case did not stay open';
  end if;

  -- 2. The operation is stamped with case A. Case A is closed and case B
  --    opened around it (bypassing the rule above, as only a fault could);
  --    settling the operation leaves case B open.
  select id into op from public.refund_operations where order_id = o;
  case_a := (select disputed_at from public.orders where id = o);
  if (select dispute_opened_at from public.refund_operations where id = op) is distinct from case_a then
    raise exception 'FAIL 2a: the refund was not stamped with its case';
  end if;
  perform set_config('session_replication_role', 'replica', true);
  update public.orders set disputed_at = now(), dispute_outcome = null where id = o;
  perform set_config('session_replication_role', 'origin', true);
  update public.refund_operations set status = 'provider_succeeded', provider_status = 'succeeded',
    refund_reference = 're_' || replace(op::text, '-', '') where id = op;
  perform public.settle_refund_operation(op);
  if (select status from public.orders where id = o) <> 'disputed' then
    raise exception 'FAIL 2b: a refund reserved for case A closed case B';
  end if;

  -- 1d. A case closed by its refund, with another refund still in flight:
  --     reopening is refused.
  o := pg_temp.disputed(buyer, seller, interval '2 days');
  r := public.begin_refund_operation(o, 2000, 'Partial', 'admin', 'admin', false, null, 'pi_' || replace(o::text, '-', ''));
  perform set_config('session_replication_role', 'replica', true);
  update public.orders set status = 'delivered', dispute_resolved_at = now(), dispute_outcome = 'admin_refunded' where id = o;
  insert into public.order_dispute_history(order_id, event, kind, category, reason, opened_at, opened_by, pre_dispute_status, outcome)
  values (o, 'resolved', 'in_app', 'item_not_as_described', 'Not the part shown', now() - interval '2 days', buyer, 'delivered', 'admin_refunded');
  perform set_config('session_replication_role', 'origin', true);
  begin
    perform set_config('drvn.dispute_reopen', 'admin', true);
    update public.orders set status = 'disputed', pre_dispute_status = 'delivered', disputed_at = now(),
      dispute_resolved_at = null, dispute_outcome = null where id = o;
    perform set_config('drvn.dispute_reopen', '', true);
    raise exception 'FAIL 1d: a case was reopened with a refund in flight';
  exception when others then
    perform set_config('drvn.dispute_reopen', '', true);
    if sqlerrm like 'FAIL%' then raise; end if;
  end;

  -- 1e. Control: with nothing in flight, the buyer's close goes through.
  o := pg_temp.disputed(buyer, seller, interval '2 days');
  if public.order_close_dispute(o, 'closed_by_buyer', now(), buyer) is null then
    raise exception 'FAIL 1e: a case with no refund on its way did not close';
  end if;
  raise notice 'PASS 1-2: close, resolve and reopen wait for the case''s refund; a refund settles only its own case';
end $$;
rollback;

-- 3: two sessions.
create table pg_temp.cc_fx (k text primary key, id uuid not null);
do $$
declare
  buyer uuid := gen_random_uuid();
  seller uuid := gen_random_uuid();
begin
  insert into auth.users(id, email) values (buyer, 'cc-race-buyer@example.test'), (seller, 'cc-race-seller@example.test');
  insert into pg_temp.cc_fx values ('order', pg_temp.disputed(buyer, seller, interval '11 days')), ('buyer', buyer);
end $$;

do $$
declare
  had_dblink boolean := exists (select 1 from pg_extension where extname = 'dblink');
  ext text;
  remote_pid int;
  o uuid := (select id from pg_temp.cc_fx where k = 'order');
  buyer uuid := (select id from pg_temp.cc_fx where k = 'buyer');
  r jsonb;
  waited boolean := false;
  busy int;
  answer text;
  v_fail text;
begin
  if not had_dblink then
    if not exists (select 1 from pg_available_extensions where name = 'dblink') then
      raise notice 'dblink is not available: the two-session check is skipped';
      perform pg_temp.cc_cleanup();
      return;
    end if;
    create extension dblink;
  end if;
  select n.nspname into ext from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'dblink';
  begin
    execute format('select %I.dblink_connect(%L, %L)', ext, 'ccrace',
      format('host=127.0.0.1 port=%s dbname=%s user=%s password=postgres', current_setting('port'), current_database(), current_user));
  exception when others then
    raise notice 'dblink could not connect back (%): the two-session check is skipped', sqlerrm;
    if not had_dblink then drop extension if exists dblink; end if;
    perform pg_temp.cc_cleanup();
    return;
  end;
  execute format('select r from %I.dblink(%L, %L) as t(r int)', ext, 'ccrace', 'select pg_backend_pid()') into remote_pid;

  -- The clock reserves the case's refund here, uncommitted, holding the order.
  r := public.begin_dispute_sla_refund(o, (select disputed_at from public.orders where id = o), 10,
    'Day 10', 'dispute_sla', 'system', 'pi_' || replace(o::text, '-', ''));
  if not coalesce((r->>'ok')::boolean, false) then
    v_fail := format('Fixture 3: the clock did not reserve: %s', r);
  else
    execute format('select %I.dblink_exec(%L, %L)', ext, 'ccrace', 'begin; set local lock_timeout = ''20s''');
    execute format('select %I.dblink_send_query(%L, %L)', ext, 'ccrace',
      format('select coalesce(public.order_close_dispute(%L, %L, now(), %L), ''none'')', o, 'closed_by_buyer', buyer));
    for i in 1..100 loop
      if exists (select 1 from pg_stat_activity where pid = remote_pid and wait_event_type = 'Lock') then
        waited := true;
        exit;
      end if;
      execute format('select %I.dblink_is_busy(%L)', ext, 'ccrace') into busy;
      exit when busy = 0;
      perform pg_sleep(0.05);
    end loop;
    commit;
    -- Read without raising: a refusal comes back as the remote's error.
    execute format('select r from %I.dblink_get_result(%L, false) as t(r text)', ext, 'ccrace') into answer;
    if answer is null then
      execute format('select %I.dblink_error_message(%L)', ext, 'ccrace') into answer;
      answer := 'refused: ' || answer;
    end if;
    execute format('select count(*) from %I.dblink_get_result(%L, false) as t(r text)', ext, 'ccrace');
    execute format('select %I.dblink_exec(%L, %L)', ext, 'ccrace', 'rollback');
    if not waited then
      v_fail := format('FAIL 3a: the close did not wait for the clock''s reservation (it returned %s)', answer);
    elsif answer not like 'refused:%' then
      v_fail := format('FAIL 3b: the buyer closed the case after the clock reserved its refund (%s)', answer);
    end if;
  end if;
  execute format('select %I.dblink_disconnect(%L)', ext, 'ccrace');
  if not had_dblink then drop extension dblink; end if;
  perform pg_temp.cc_cleanup();
  commit;
  if v_fail is not null then raise exception '%', v_fail; end if;
  raise notice 'PASS 3: a close waiting on the clock''s reservation is refused once it commits';
end $$;

do $$ begin raise notice 'all case close refund checks passed'; end $$;
