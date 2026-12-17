-- When Stripe says the seller can be paid, the payout deadline cancels
-- nothing (20261221230000).
--   1. A failed old deadline reservation doesn't keep the claim from being
--      released; one still on its way does.
--   2. The deadline's reservation reads the stored flag again under the
--      order's lock: a payable seller's sale is not refunded, unless the
--      deadline's own refund is already in flight (it is adopted).
--   3. store_connect_account_read keeps the newest answer: an answer to an
--      older read never overwrites one to a newer read, in one session and
--      (dblink) in two, where the older write waits on the newer and then
--      leaves it in place.

create function pg_temp.pp_cleanup() returns void language plpgsql as $$
declare
  v_users uuid[] := array(select id from auth.users where email = 'pp-race-seller@example.test');
begin
  perform set_config('session_replication_role', 'replica', true);
  delete from public.profiles where id = any(v_users);
  delete from auth.users where id = any(v_users);
  delete from public.account_emails where email = 'pp-race-seller@example.test';
  perform set_config('session_replication_role', 'origin', true);
end $$;

create function pg_temp.sale(p_buyer uuid, p_seller uuid) returns uuid language plpgsql as $$
declare v uuid; l uuid;
begin
  insert into public.listings(seller_id, title, category, price_cents, shipping_cents, status)
  values (p_seller, 'Deadline part', 'performance', 10000, 0, 'sold') returning id into l;
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (p_buyer, p_seller, 'paid', 10000, 1000, 10000, 'USD') returning id into v;
  insert into public.order_items(order_id, listing_id, title, price_cents, shipping_cents) values (v, l, 'Deadline part', 10000, 0);
  insert into public.payments(order_id, provider, provider_reference, status, amount_cents, currency)
  values (v, 'stripe', 'pi_' || replace(v::text, '-', ''), 'succeeded', 10000, 'USD');
  insert into private.payout_deadline_cancellations(order_id, seller_id) values (v, p_seller);
  return v;
end $$;

create function pg_temp.deadline_op(p_order uuid, p_status text) returns void language sql as $$
  insert into public.refund_operations(order_id, request_key, idempotency_key, amount_cents, currency, remaining_before_cents, status, reason, requested_by, actor_role)
  values (p_order, 'payout_deadline:' || p_order, 'refund:order:' || p_order || ':10000', 10000, 'USD', 10000, p_status, 'deadline', 'system', 'system');
$$;

create function pg_temp.reserve(p_order uuid) returns jsonb language sql as $$
  select public.begin_payout_deadline_refund(p_order, 'Deadline', 'payout_deadline', 'system', null, 'pi_' || replace(p_order::text, '-', ''));
$$;

grant execute on all routines in schema pg_temp to public;

select pg_temp.pp_cleanup();

begin;
do $$
declare
  seller uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  o uuid;
  r jsonb;
  t0 timestamptz := now() - interval '1 minute';
begin
  insert into auth.users(id, email) values (seller, 'pp-one-seller@example.test'), (buyer, 'pp-one-buyer@example.test');
  update public.profiles set stripe_account_id = 'acct_pp_one', payouts_enabled = true where id = seller;

  -- 1a. A failed deadline reservation from an earlier pass: released.
  o := pg_temp.sale(buyer, seller);
  perform pg_temp.deadline_op(o, 'failed');
  r := public.release_payout_deadline_claim(o);
  if not coalesce((r->>'released')::boolean, false) then
    raise exception 'FAIL 1a: a failed old deadline reservation kept a payable seller''s claim: %', r;
  end if;
  -- 1b. One still on its way: kept, and said so.
  o := pg_temp.sale(buyer, seller);
  perform pg_temp.deadline_op(o, 'provider_pending');
  r := public.release_payout_deadline_claim(o);
  if coalesce((r->>'released')::boolean, false) or r->>'reason' is distinct from 'refund_in_flight' then
    raise exception 'FAIL 1b: a claim whose deadline refund is on its way was not kept as in flight: %', r;
  end if;
  -- 2b. ... and that refund is adopted although the seller is payable.
  r := pg_temp.reserve(o);
  if not coalesce((r->>'adopted')::boolean, false) then
    raise exception 'FAIL 2b: the deadline refund in flight was not adopted: %', r;
  end if;

  -- 2a. Payable as stored, no deadline refund in flight: nothing reserved.
  o := pg_temp.sale(buyer, seller);
  r := pg_temp.reserve(o);
  if coalesce((r->>'ok')::boolean, false) or exists (select 1 from public.refund_operations where order_id = o) then
    raise exception 'FAIL 2a: the deadline reserved a refund for a payable seller: %', r;
  end if;
  -- Control: payouts off, the same claim is refunded.
  update public.profiles set payouts_enabled = false where id = seller;
  r := pg_temp.reserve(o);
  if not coalesce((r->>'ok')::boolean, false) then
    raise exception 'FAIL 2c: the deadline did not refund an unpayable seller''s sale: %', r;
  end if;

  -- 3. Answers in the wrong order, one session.
  r := public.store_connect_account_read('acct_pp_one', t0 + interval '20 seconds', true, true, false);
  if not coalesce((r->>'applied')::boolean, false) or not coalesce((r->>'payouts_enabled')::boolean, false) then
    raise exception 'FAIL 3a: the newer answer was not stored: %', r;
  end if;
  r := public.store_connect_account_read('acct_pp_one', t0, false, true, true);
  if coalesce((r->>'applied')::boolean, false) or not coalesce((r->>'payouts_enabled')::boolean, false)
     or not (select payouts_enabled from public.profiles where id = seller) then
    raise exception 'FAIL 3b: an older answer overwrote a newer one: %', r;
  end if;
  -- 3b'. An answer asked for at the same moment as the stored one never
  --      replaces it: only a strictly newer one does (review five, 6).
  r := public.store_connect_account_read('acct_pp_one', t0 + interval '20 seconds', false, true, true);
  if coalesce((r->>'applied')::boolean, false) or not (select payouts_enabled from public.profiles where id = seller) then
    raise exception 'FAIL 3b2: an answer from the same moment overwrote the stored one: %', r;
  end if;
  r := public.store_connect_account_read('acct_pp_unknown', now(), true, true, false);
  if coalesce((r->>'ours')::boolean, true) then
    raise exception 'FAIL 3c: an account that is not ours was claimed as ours: %', r;
  end if;
  raise notice 'PASS 1-3: a payable seller''s sale is kept; the newest Stripe answer stands';
end $$;
rollback;

-- 3d. Two sessions.
do $$
declare
  seller uuid := gen_random_uuid();
begin
  insert into auth.users(id, email) values (seller, 'pp-race-seller@example.test');
  update public.profiles set stripe_account_id = 'acct_pp_race', payouts_enabled = false where id = seller;
end $$;

do $$
declare
  had_dblink boolean := exists (select 1 from pg_extension where extname = 'dblink');
  ext text;
  remote_pid int;
  waited boolean := false;
  busy int;
  answer text;
  v_fail text;
  t0 timestamptz := now();
  r jsonb;
begin
  if not had_dblink then
    if not exists (select 1 from pg_available_extensions where name = 'dblink') then
      raise notice 'dblink is not available: the two-session check is skipped';
      perform pg_temp.pp_cleanup();
      return;
    end if;
    create extension dblink;
  end if;
  select n.nspname into ext from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'dblink';
  begin
    execute format('select %I.dblink_connect(%L, %L)', ext, 'pprace',
      format('host=127.0.0.1 port=%s dbname=%s user=%s password=postgres', current_setting('port'), current_database(), current_user));
  exception when others then
    raise notice 'dblink could not connect back (%): the two-session check is skipped', sqlerrm;
    if not had_dblink then drop extension if exists dblink; end if;
    perform pg_temp.pp_cleanup();
    return;
  end;
  execute format('select r from %I.dblink(%L, %L) as t(r int)', ext, 'pprace', 'select pg_backend_pid()') into remote_pid;

  -- The newer answer (payable) is being stored here, uncommitted.
  r := public.store_connect_account_read('acct_pp_race', t0 + interval '10 seconds', true, true, false);
  if not coalesce((r->>'applied')::boolean, false) then
    v_fail := format('Fixture 3d: the newer answer was not stored: %s', r);
  else
    -- The older answer (not payable) arrives in the other session.
    execute format('select %I.dblink_exec(%L, %L)', ext, 'pprace', 'begin; set local lock_timeout = ''20s''');
    execute format('select %I.dblink_send_query(%L, %L)', ext, 'pprace',
      format('select public.store_connect_account_read(%L, %L, false, true, true)::text', 'acct_pp_race', t0));
    for i in 1..100 loop
      if exists (select 1 from pg_stat_activity where pid = remote_pid and wait_event_type = 'Lock') then
        waited := true;
        exit;
      end if;
      execute format('select %I.dblink_is_busy(%L)', ext, 'pprace') into busy;
      exit when busy = 0;
      perform pg_sleep(0.05);
    end loop;
    commit;
    execute format('select r from %I.dblink_get_result(%L, false) as t(r text)', ext, 'pprace') into answer;
    if answer is null then
      execute format('select %I.dblink_error_message(%L)', ext, 'pprace') into answer;
      answer := 'error: ' || answer;
    end if;
    execute format('select count(*) from %I.dblink_get_result(%L, false) as t(r text)', ext, 'pprace');
    execute format('select %I.dblink_exec(%L, %L)', ext, 'pprace', 'commit');
    if not waited then
      v_fail := format('FAIL 3d: the older answer did not wait for the newer one (%s)', answer);
    elsif not (select payouts_enabled from public.profiles where stripe_account_id = 'acct_pp_race') then
      v_fail := format('FAIL 3e: the older answer overwrote the newer one (%s)', answer);
    end if;
  end if;
  execute format('select %I.dblink_disconnect(%L)', ext, 'pprace');
  if not had_dblink then drop extension dblink; end if;
  perform pg_temp.pp_cleanup();
  commit;
  if v_fail is not null then raise exception '%', v_fail; end if;
  raise notice 'PASS 3d: of two answers stored at once, the newer stands';
end $$;

do $$ begin raise notice 'all payout deadline payable checks passed'; end $$;
