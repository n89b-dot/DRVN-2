-- Support decides an escalated return (20261222050000), audited in the same
-- transaction as the change (execute_admin_command):
--   1. return.settle: the return moves to received with the decided amount,
--      and its normal completion then refunds exactly that.
--   2. Never above what is left to refund on the order, never zero, and only
--      for an escalated return.
--   3. return.reject: the seller's side, the return is rejected.
begin;

create function pg_temp.disputed_order(p_buyer uuid, p_seller uuid) returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.orders(buyer_id, seller_id, status, pre_dispute_status, subtotal_cents, platform_fee_cents, total_cents, currency,
                            shipped_at, delivered_at, disputed_at, disputed_by, dispute_category, dispute_reason)
  values (p_buyer, p_seller, 'disputed', 'delivered', 10000, 1000, 10000, 'USD',
          now() - interval '6 days', now() - interval '3 days', now() - interval '1 day', p_buyer,
          'item_not_as_described', 'Wrong part')
  returning id into v;
  insert into public.order_items(order_id, title, price_cents, shipping_cents)
  values (v, 'Part', 10000, 0);
  insert into public.payments(order_id, provider, provider_reference, status, amount_cents, currency)
  values (v, 'stripe', 'pi_' || replace(v::text, '-', ''), 'succeeded', 10000, 'USD');
  return v;
end $$;

create function pg_temp.escalated_return(p_order uuid, p_seller uuid) returns uuid language plpgsql as $$
declare r jsonb; v uuid;
begin
  r := public.create_protection_return(p_order, p_seller, null, 7);
  v := (r->>'return_id')::uuid;
  if v is null then raise exception 'Fixture: no return: %', r; end if;
  update public.returns set status = 'escalated' where id = v;
  return v;
end $$;

grant execute on all routines in schema pg_temp to public;

do $$
declare
  actor uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  seller uuid := gen_random_uuid();
  o uuid;
  ret uuid;
  r jsonb;
  raised boolean;
begin
  insert into auth.users(id, email) values
    (actor, 'return-decision-admin@example.test'),
    (buyer, 'return-decision-buyer@example.test'),
    (seller, 'return-decision-seller@example.test');
  insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status, created_at, updated_at)
  values (gen_random_uuid(), actor, 'guard', 'totp', 'verified', now(), now());
  insert into public.admin_users(user_id, mfa_factor_id) select actor, id from auth.mfa_factors where user_id = actor;
  insert into auth.sessions(id, user_id, factor_id, aal, created_at, updated_at)
  select f.user_id, f.user_id, f.id, 'aal2', now(), now() from auth.mfa_factors f where f.user_id = actor;

  o := pg_temp.disputed_order(buyer, seller);
  ret := pg_temp.escalated_return(o, seller);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', actor, 'role', 'authenticated', 'aal', 'aal2', 'session_id', actor,
    'amr', json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))::text, true);

  -- 2a. More than is left to refund: refused, nothing changes.
  raised := false;
  begin
    perform public.execute_admin_command('return.settle', ret, 'Seller contests; the buyer is owed the part',
      jsonb_build_object('orderId', o, 'amountCents', 10001));
  exception when others then raised := true;
  end;
  if not raised or (select status from public.returns where id = ret) <> 'escalated' then
    raise exception 'FAIL 2a: support settled a return for more than is left to refund';
  end if;
  -- 2b. Nothing, or no amount: refused.
  raised := false;
  begin
    perform public.execute_admin_command('return.settle', ret, 'Zero', jsonb_build_object('orderId', o, 'amountCents', 0));
  exception when others then raised := true;
  end;
  if not raised then raise exception 'FAIL 2b: support settled a return for nothing'; end if;

  -- 1. The decided amount: received, for exactly that.
  r := public.execute_admin_command('return.settle', ret, 'Seller contests; the buyer is owed the part',
    jsonb_build_object('orderId', o, 'amountCents', 3000));
  if (select status from public.returns where id = ret) <> 'received'
     or (select refund_amount_cents from public.returns where id = ret) <> 3000
     or (select label_deduction_cents from public.returns where id = ret) <> 0
     or (select received_at from public.returns where id = ret) is null then
    raise exception 'FAIL 1a: the settled return is not received for the decided amount: %',
      (select row_to_json(x) from public.returns x where x.id = ret);
  end if;
  if not exists (select 1 from public.admin_audit_log l
                  where l.action = 'return.settle' and l.subject_id = ret and l.order_id = o and l.actor_id = actor
                    and l.subject_type = 'return' and (l.metadata->'result'->>'amountCents')::int = 3000) then
    raise exception 'FAIL 1b: the decision is not in the audit log';
  end if;

  -- 2c. Only an escalated return: a second decision is refused.
  raised := false;
  begin
    perform public.execute_admin_command('return.reject', ret, 'Changed my mind', jsonb_build_object('orderId', o));
  exception when others then raised := true;
  end;
  if not raised or (select status from public.returns where id = ret) <> 'received' then
    raise exception 'FAIL 2c: support decided a return that is no longer escalated';
  end if;

  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);

  -- 1c. Its normal completion refunds the decided amount, not the order.
  r := public.begin_refund_operation(o, 3000, 'Protection return received', 'return:' || ret, 'system', true,
    'refund_accepted', 'pi_' || replace(o::text, '-', ''));
  if not coalesce((r->>'ok')::boolean, false)
     or (select amount_cents from public.refund_operations where id = (r->>'operation_id')::uuid) <> 3000 then
    raise exception 'FAIL 1c: the return''s completion did not reserve the decided amount: %', r;
  end if;

  -- 3. Decided for the seller: rejected.
  o := pg_temp.disputed_order(buyer, seller);
  ret := pg_temp.escalated_return(o, seller);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', actor, 'role', 'authenticated', 'aal', 'aal2', 'session_id', actor,
    'amr', json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))::text, true);
  perform public.execute_admin_command('return.reject', ret, 'The box held the buyer''s old part', jsonb_build_object('orderId', o));
  if (select status from public.returns where id = ret) <> 'rejected' then
    raise exception 'FAIL 3a: support could not decide a return for the seller';
  end if;
  if not exists (select 1 from public.admin_audit_log l where l.action = 'return.reject' and l.subject_id = ret) then
    raise exception 'FAIL 3b: the rejection is not in the audit log';
  end if;
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);

  raise notice 'all staff return decision checks passed';
end $$;
rollback;
