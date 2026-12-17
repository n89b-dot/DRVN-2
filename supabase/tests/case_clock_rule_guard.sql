-- One rule decides whether a clock may refund a case (20261221220000):
-- no claimed offer, no refund in flight, no active return, no unresolved
-- bank dispute (the journal, whether or not the order carries the
-- dispute's id). The day-10 clock and the shorter not-received clock both
-- use it, in their lists and in their locked reservations. Accepting a
-- refund offer and restarting a claimed one check the bank dispute too.
--   1-4. One session: each condition, for each clock; the offer paths.
--   5.   Two sessions (dblink): the buyer claims an offer while the
--        not-received clock waits on the order's lock; once the claim
--        commits, the clock reserves nothing.

create function pg_temp.ck_cleanup() returns void language plpgsql as $$
declare
  v_users uuid[] := array(select id from auth.users where email in ('ck-race-seller@example.test', 'ck-race-buyer@example.test'));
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
  delete from public.account_emails where email in ('ck-race-seller@example.test', 'ck-race-buyer@example.test');
  perform set_config('session_replication_role', 'origin', true);
end $$;

-- A case due on both clocks: not received, escalated, unanswered for 11 days.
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

create function pg_temp.nr(p_order uuid) returns jsonb language sql as $$
  select public.begin_not_received_refund(p_order, (select disputed_at from public.orders where id = p_order),
    'Not received', 'not_received', 'system', 'auto_refunded', 'pi_' || replace(p_order::text, '-', ''));
$$;
create function pg_temp.sla(p_order uuid) returns jsonb language sql as $$
  select public.begin_dispute_sla_refund(p_order, (select disputed_at from public.orders where id = p_order), 10,
    'Day 10', 'dispute_sla', 'system', 'pi_' || replace(p_order::text, '-', ''));
$$;
create function pg_temp.listed(p_order uuid) returns boolean language sql as $$
  select exists (select 1 from public.not_received_refunds_due(50) d where d.order_id = p_order);
$$;
create function pg_temp.reserved(r jsonb) returns boolean language sql as $$
  select coalesce((r->>'ok')::boolean, false);
$$;

grant execute on all routines in schema pg_temp to public;

select pg_temp.ck_cleanup();

begin;
do $$
declare
  buyer uuid := gen_random_uuid();
  seller uuid := gen_random_uuid();
  o uuid;
  t timestamptz;
  r jsonb;
begin
  insert into auth.users(id, email) values (buyer, 'ck-one-buyer@example.test'), (seller, 'ck-one-seller@example.test');

  -- Control: an unanswered case is due on both clocks.
  o := pg_temp.due_case(buyer, seller);
  if not pg_temp.listed(o) then raise exception 'FAIL 0a: the control case is not listed'; end if;
  if not pg_temp.reserved(pg_temp.nr(o)) then raise exception 'FAIL 0b: the not-received clock did not reserve the control case'; end if;
  o := pg_temp.due_case(buyer, seller);
  if not pg_temp.reserved(pg_temp.sla(o)) then raise exception 'FAIL 0c: the day-10 clock did not reserve the control case'; end if;

  -- 1. A claimed offer (accepted, its refund refused at the card provider
  --    and not yet restarted): neither clock refunds the case.
  o := pg_temp.due_case(buyer, seller);
  update public.orders set refund_offer_cents = 2000, refund_offered_at = now() - interval '1 hour',
    refund_offer_expires_at = now() + interval '1 day' where id = o;
  perform set_config('session_replication_role', 'replica', true);
  update public.orders set refund_offered_at = null where id = o;
  perform set_config('session_replication_role', 'origin', true);
  if pg_temp.listed(o) then raise exception 'FAIL 1a: the not-received clock lists a case with a claimed offer'; end if;
  if pg_temp.reserved(pg_temp.nr(o)) then raise exception 'FAIL 1b: the not-received clock refunded a case with a claimed offer'; end if;
  if pg_temp.reserved(pg_temp.sla(o)) then raise exception 'FAIL 1c: the day-10 clock refunded a case with a claimed offer'; end if;

  -- 2. A refund on its way.
  o := pg_temp.due_case(buyer, seller);
  r := public.begin_refund_operation(o, 1000, 'Staff partial', 'admin', 'admin', false, null, 'pi_' || replace(o::text, '-', ''));
  if not pg_temp.reserved(r) then raise exception 'Fixture 2: %', r; end if;
  if pg_temp.listed(o) then raise exception 'FAIL 2a: the not-received clock lists a case with a refund in flight'; end if;
  if pg_temp.reserved(pg_temp.nr(o)) then raise exception 'FAIL 2b: the not-received clock refunded beside a refund in flight'; end if;
  if pg_temp.reserved(pg_temp.sla(o)) then raise exception 'FAIL 2c: the day-10 clock refunded beside a refund in flight'; end if;

  -- 3. An unresolved bank dispute known only to the journal (the order
  --    carries no dispute id: the hold and the event paths can leave it so).
  o := pg_temp.due_case(buyer, seller);
  insert into public.stripe_dispute_journal(dispute_id, payment_reference, amount_cents, currency, state, last_event_id, last_event_created, order_ids)
  values ('dp_ck_' || replace(o::text, '-', ''), 'pi_' || replace(o::text, '-', ''), 4000, 'usd', 'recovery', 'evt_ck', 1, array[o]);
  if (select stripe_dispute_id from public.orders where id = o) is not null then raise exception 'Fixture 3: the order carries the id'; end if;
  if pg_temp.listed(o) then raise exception 'FAIL 3a: the not-received clock lists a case under a bank dispute'; end if;
  if pg_temp.reserved(pg_temp.nr(o)) then raise exception 'FAIL 3b: the not-received clock refunded under a bank dispute'; end if;
  if pg_temp.reserved(pg_temp.sla(o)) then raise exception 'FAIL 3c: the day-10 clock refunded under a bank dispute the order does not carry'; end if;

  -- 4. Accepting an offer, and restarting a claimed one, under a bank dispute.
  o := pg_temp.due_case(buyer, seller);
  insert into public.stripe_dispute_journal(dispute_id, payment_reference, amount_cents, currency, state, last_event_id, last_event_created, order_ids)
  values ('dp_ck_' || replace(o::text, '-', ''), 'pi_' || replace(o::text, '-', ''), 4000, 'usd', 'open', 'evt_ck', 1, array[o]);
  t := date_trunc('milliseconds', now() - interval '1 hour');
  update public.orders set refund_offer_cents = 2000, refund_offered_at = t, refund_offer_expires_at = now() + interval '1 day' where id = o;
  r := public.claim_refund_offer(o, buyer, t, 2000, 'offer:' || o || ':ck', 'Accepted', 'buyer:' || buyer, 'buyer', 'pi_' || replace(o::text, '-', ''));
  if pg_temp.reserved(r) then raise exception 'FAIL 4a: an offer was accepted under a bank dispute: %', r; end if;
  perform set_config('session_replication_role', 'replica', true);
  update public.orders set refund_offered_at = null, updated_at = now() - interval '1 hour' where id = o;
  perform set_config('session_replication_role', 'origin', true);
  r := public.resume_claimed_refund_offer(o, 'Accepted', 'system', 'system', 'pi_' || replace(o::text, '-', ''));
  if pg_temp.reserved(r) then raise exception 'FAIL 4b: a claimed offer was restarted under a bank dispute: %', r; end if;
  -- Control: without the bank dispute, the same claimed offer restarts.
  update public.stripe_dispute_journal set state = 'won' where dispute_id = 'dp_ck_' || replace(o::text, '-', '');
  r := public.resume_claimed_refund_offer(o, 'Accepted', 'system', 'system', 'pi_' || replace(o::text, '-', ''));
  if not pg_temp.reserved(r) then raise exception 'FAIL 4c: the claimed offer did not restart once the bank dispute was won: %', r; end if;

  -- 4d. (review five, 7) One rule for "a bank dispute is open": the
  --     journal's unresolved entry, or the order's Stripe dispute id with no
  --     journal entry yet. One that is won or closed blocks nothing, though
  --     the order keeps its id; the day-10 list follows the same rule.
  o := pg_temp.due_case(buyer, seller);
  perform set_config('session_replication_role', 'replica', true);
  update public.orders set dispute_category = 'item_not_as_described', stripe_dispute_id = 'dp_won_' || replace(o::text, '-', '') where id = o;
  perform set_config('session_replication_role', 'origin', true);
  insert into public.stripe_dispute_journal(dispute_id, payment_reference, amount_cents, currency, state, last_event_id, last_event_created, order_ids)
  values ('dp_won_' || replace(o::text, '-', ''), 'pi_' || replace(o::text, '-', ''), 4000, 'usd', 'won', 'evt_won', 1, array[o]);
  if not exists (select 1 from public.dispute_sla_due(now() - interval '10 days', 50) d where d.id = o) then
    raise exception 'FAIL 4d: the day-10 list skips a case whose bank dispute was won';
  end if;
  if not pg_temp.reserved(pg_temp.sla(o)) then
    raise exception 'FAIL 4e: a won bank dispute blocked the day-10 refund of a later in-app case';
  end if;
  -- The order's own id with no journal entry yet: open, and off the list.
  o := pg_temp.due_case(buyer, seller);
  perform set_config('session_replication_role', 'replica', true);
  update public.orders set dispute_category = 'item_not_as_described', stripe_dispute_id = 'dp_new_' || replace(o::text, '-', '') where id = o;
  perform set_config('session_replication_role', 'origin', true);
  if exists (select 1 from public.dispute_sla_due(now() - interval '10 days', 50) d where d.id = o)
     or pg_temp.reserved(pg_temp.sla(o)) then
    raise exception 'FAIL 4f: a bank dispute not yet journaled did not block the day-10 clock';
  end if;
  -- An open journal entry: off the list.
  o := pg_temp.due_case(buyer, seller);
  perform set_config('session_replication_role', 'replica', true);
  update public.orders set dispute_category = 'item_not_as_described' where id = o;
  perform set_config('session_replication_role', 'origin', true);
  insert into public.stripe_dispute_journal(dispute_id, payment_reference, amount_cents, currency, state, last_event_id, last_event_created, order_ids)
  values ('dp_open_' || replace(o::text, '-', ''), 'pi_' || replace(o::text, '-', ''), 4000, 'usd', 'open', 'evt_open', 1, array[o]);
  if exists (select 1 from public.dispute_sla_due(now() - interval '10 days', 50) d where d.id = o) then
    raise exception 'FAIL 4g: the day-10 list holds a case under an open bank dispute';
  end if;
  if has_function_privilege('authenticated', 'public.dispute_sla_due(timestamptz,integer)', 'execute') then
    raise exception 'FAIL 4h: members can read the day-10 list';
  end if;

  raise notice 'PASS 1-4: one rule for both clocks; offers wait for the bank';
end $$;
rollback;

-- 5. Two sessions: a claimed offer against the shorter clock.
create table pg_temp.ck_fx (k text primary key, id uuid not null);
do $$
declare
  buyer uuid := gen_random_uuid();
  seller uuid := gen_random_uuid();
  o uuid;
begin
  insert into auth.users(id, email) values (buyer, 'ck-race-buyer@example.test'), (seller, 'ck-race-seller@example.test');
  o := pg_temp.due_case(buyer, seller);
  update public.orders set refund_offer_cents = 2000, refund_offered_at = date_trunc('milliseconds', now() - interval '1 hour'),
    refund_offer_expires_at = now() + interval '1 day' where id = o;
  insert into pg_temp.ck_fx values ('order', o), ('buyer', buyer);
end $$;

do $$
declare
  had_dblink boolean := exists (select 1 from pg_extension where extname = 'dblink');
  ext text;
  remote_pid int;
  o uuid := (select id from pg_temp.ck_fx where k = 'order');
  buyer uuid := (select id from pg_temp.ck_fx where k = 'buyer');
  r jsonb;
  waited boolean := false;
  busy int;
  answer text;
  v_fail text;
  n int;
begin
  if not had_dblink then
    if not exists (select 1 from pg_available_extensions where name = 'dblink') then
      raise notice 'dblink is not available: the two-session check is skipped';
      perform pg_temp.ck_cleanup();
      return;
    end if;
    create extension dblink;
  end if;
  select n2.nspname into ext from pg_extension e join pg_namespace n2 on n2.oid = e.extnamespace where e.extname = 'dblink';
  begin
    execute format('select %I.dblink_connect(%L, %L)', ext, 'ckrace',
      format('host=127.0.0.1 port=%s dbname=%s user=%s password=postgres', current_setting('port'), current_database(), current_user));
  exception when others then
    raise notice 'dblink could not connect back (%): the two-session check is skipped', sqlerrm;
    if not had_dblink then drop extension if exists dblink; end if;
    perform pg_temp.ck_cleanup();
    return;
  end;
  execute format('select r from %I.dblink(%L, %L) as t(r int)', ext, 'ckrace', 'select pg_backend_pid()') into remote_pid;

  -- The buyer accepts here, uncommitted, holding the order.
  r := public.claim_refund_offer(o, buyer, (select refund_offered_at from public.orders where id = o), 2000,
    'offer:' || o || ':race', 'Accepted', 'buyer:' || buyer, 'buyer', 'pi_' || replace(o::text, '-', ''));
  if not pg_temp.reserved(r) then
    v_fail := format('Fixture 5: the offer was not claimed: %s', r);
  else
    execute format('select %I.dblink_exec(%L, %L)', ext, 'ckrace', 'begin; set local lock_timeout = ''20s''');
    execute format('select %I.dblink_send_query(%L, %L)', ext, 'ckrace',
      format('select public.begin_not_received_refund(%L, %L, %L, %L, %L, %L, %L)::text',
        o, (select disputed_at from public.orders where id = o), 'Not received', 'not_received', 'system', 'auto_refunded',
        'pi_' || replace(o::text, '-', '')));
    for i in 1..100 loop
      if exists (select 1 from pg_stat_activity where pid = remote_pid and wait_event_type = 'Lock') then
        waited := true;
        exit;
      end if;
      execute format('select %I.dblink_is_busy(%L)', ext, 'ckrace') into busy;
      exit when busy = 0;
      perform pg_sleep(0.05);
    end loop;
    commit;
    execute format('select r from %I.dblink_get_result(%L, false) as t(r text)', ext, 'ckrace') into answer;
    if answer is null then
      execute format('select %I.dblink_error_message(%L)', ext, 'ckrace') into answer;
      answer := 'error: ' || answer;
    end if;
    execute format('select count(*) from %I.dblink_get_result(%L, false) as t(r text)', ext, 'ckrace');
    execute format('select %I.dblink_exec(%L, %L)', ext, 'ckrace', 'commit');
    select count(*) into n from public.refund_operations where order_id = o;
    if not waited then
      v_fail := format('FAIL 5a: the clock did not wait for the claim (it returned %s)', answer);
    elsif n <> 1 or answer like '%"ok": true%' then
      v_fail := format('FAIL 5b: the shorter clock reserved a refund beside the claimed offer (%s; %s operations)', answer, n);
    end if;
  end if;
  execute format('select %I.dblink_disconnect(%L)', ext, 'ckrace');
  if not had_dblink then drop extension dblink; end if;
  perform pg_temp.ck_cleanup();
  commit;
  if v_fail is not null then raise exception '%', v_fail; end if;
  raise notice 'PASS 5: the shorter clock waiting on a claim reserves nothing once the claim commits';
end $$;

do $$ begin raise notice 'all case clock rule checks passed'; end $$;
