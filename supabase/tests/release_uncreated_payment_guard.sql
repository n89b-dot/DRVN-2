-- Staff release a checkout whose payment was never created (20261221190000).
-- Reconciliation never takes an empty Stripe search as proof, so such a
-- checkout kept its parts reserved for good. One audited admin command now
-- records staff's confirmation that nothing was charged, refuses the request
-- and releases its parts in one transaction, and closes the recovery case.
-- It refuses a request with a reference, one already refused, and one under
-- 24 hours old (its payment could still be created).
begin;


do $$
declare
  actor uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  seller uuid := gen_random_uuid();
  part uuid := gen_random_uuid();
  fresh_part uuid := gen_random_uuid();
  o uuid;
  fresh_order uuid;
  rec uuid;
  fresh_rec uuid;
  r jsonb;
  c text;
begin
  insert into auth.users(id, email) values
    (actor, 'release-uncreated-admin@example.test'),
    (buyer, 'release-uncreated-buyer@example.test'),
    (seller, 'release-uncreated-seller@example.test');
  insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status, created_at, updated_at)
  values (gen_random_uuid(), actor, 'guard', 'totp', 'verified', now(), now());
  insert into public.admin_users(user_id, mfa_factor_id) select actor, id from auth.mfa_factors where user_id = actor;
  insert into auth.sessions(id, user_id, factor_id, aal, created_at, updated_at)
  select f.user_id, f.user_id, f.id, 'aal2', now(), now() from auth.mfa_factors f where f.user_id = actor;

  insert into public.listings(id, seller_id, title, category, price_cents, shipping_cents, status, reserved_until)
  values (part, seller, 'Release guard turbo', 'performance', 5000, 0, 'reserved', now() + interval '1 day'),
         (fresh_part, seller, 'Release guard intercooler', 'performance', 5000, 0, 'reserved', now() + interval '1 day');
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'pending', 5000, 500, 5000, 'USD') returning id into o;
  insert into public.orders(buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency)
  values (buyer, seller, 'pending', 5000, 500, 5000, 'USD') returning id into fresh_order;
  insert into public.order_items(order_id, listing_id, title, price_cents, shipping_cents)
  values (o, part, 'Release guard turbo', 5000, 0), (fresh_order, fresh_part, 'Release guard intercooler', 5000, 0);
  insert into public.payments(order_id, amount_cents, currency, status, idempotency_key)
  values (o, 5000, 'USD', 'pending', 'release-guard-' || o), (fresh_order, 5000, 'USD', 'pending', 'release-guard-' || fresh_order);
  insert into public.payment_requests(operation_key, request, created_at) values
    ('checkout:release-guard-old', jsonb_build_object('orderIds', jsonb_build_array(o::text), 'buyerId', buyer::text,
      'sellerId', seller::text, 'totalCents', 5000, 'currency', 'usd', 'customerId', null), now() - interval '25 hours'),
    ('checkout:release-guard-new', jsonb_build_object('orderIds', jsonb_build_array(fresh_order::text), 'buyerId', buyer::text,
      'sellerId', seller::text, 'totalCents', 5000, 'currency', 'usd', 'customerId', null), now() - interval '1 hour');
  rec := public.record_capture_recovery('request:checkout:release-guard-old', 'Provider mapping unresolved', null);
  fresh_rec := public.record_capture_recovery('request:checkout:release-guard-new', 'Provider mapping unresolved', null);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', actor, 'role', 'authenticated', 'aal', 'aal2', 'session_id', actor,
    'amr', json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))::text, true);

  -- 1. Under 24 hours old: refused, nothing moves.
  begin
    perform public.execute_admin_command('recovery.release_uncreated', fresh_rec, 'Searched Stripe, nothing there');
    c := 'ok';
  exception when others then c := sqlerrm;
  end;
  if c = 'ok' then raise exception 'FAIL 1: a request under 24 hours old was released'; end if;

  -- 2. Old enough, no reference: released, refused, case closed, audited.
  r := public.execute_admin_command('recovery.release_uncreated', rec, 'Searched Stripe for the correlation id: no payment');
  perform set_config('role', 'none', true);
  if (select provider_rejected_at from public.payment_requests where operation_key = 'checkout:release-guard-old') is null then
    raise exception 'FAIL 2: the request was not marked refused: %', r;
  end if;
  if (select status from public.listings where id = part) <> 'active' then
    raise exception 'FAIL 3: the part was not released: %', (select status from public.listings where id = part);
  end if;
  if (select status from public.orders where id = o) in ('pending', 'requires_action') then
    raise exception 'FAIL 4: the order stayed open';
  end if;
  if (select status || ':' || coalesce(resolved_by::text, '-') from public.payment_recoveries where id = rec) <> 'recovered:' || actor then
    raise exception 'FAIL 5: the recovery case was not closed by the staff member';
  end if;
  if not exists (select 1 from public.admin_audit_log where action = 'recovery.release_uncreated' and subject_id = rec and actor_id = actor) then
    raise exception 'FAIL 6: the release was not audited';
  end if;
  if (select status from public.listings where id = fresh_part) <> 'reserved'
     or (select provider_rejected_at from public.payment_requests where operation_key = 'checkout:release-guard-new') is not null then
    raise exception 'FAIL 7: the refused release moved something';
  end if;

  -- 3. A request with a reference is never released this way.
  update public.payment_requests set created_at = now() - interval '25 hours', provider_reference = 'pi_release_guard'
   where operation_key = 'checkout:release-guard-new';
  perform set_config('role', 'authenticated', true);
  begin
    perform public.execute_admin_command('recovery.release_uncreated', fresh_rec, 'Searched Stripe, nothing there');
    c := 'ok';
  exception when others then c := sqlerrm;
  end;
  perform set_config('role', 'none', true);
  if c = 'ok' or (select status from public.listings where id = fresh_part) <> 'reserved' then
    raise exception 'FAIL 8: a request with a payment reference was released';
  end if;

  -- 4. (Round 9, second pass, section 4) Staff were wrong: the payment
  --    turns up after the release. The capture webhook maps it by the
  --    intent's own order ids; the released order takes the late-capture
  --    path, which records the payment and reserves its refund to the buyer
  --    (a refund the worker runs), and the refused request keeps no
  --    reference, so reconciliation never claims it again.
  r := public.settle_payment_capture('pi_release_guard_late', array[o], 5000, 'usd', 'ch_release_guard_late', buyer);
  if r->>'outcome' <> 'compensation_queued' then
    raise exception 'FAIL 9: a late payment after a release was not compensated: %', r;
  end if;
  if not exists (select 1 from public.refund_operations where order_id = o and purpose = 'late_capture'
                  and status = 'requested' and amount_cents = 5000 and payment_reference = 'pi_release_guard_late') then
    raise exception 'FAIL 10: no refund to the buyer was reserved for the late payment';
  end if;
  if (select provider_reference from public.payments where order_id = o) is distinct from 'pi_release_guard_late' then
    raise exception 'FAIL 11: the late payment was not recorded on the order';
  end if;
  if (select status from public.listings where id = part) <> 'active' then
    raise exception 'FAIL 12: the late payment took the released part back';
  end if;
  if exists (select 1 from public.payment_requests p where p.operation_key = 'checkout:release-guard-old'
              and private.payment_request_unresolved(p)) then
    raise exception 'FAIL 13: the refused request is open to reconciliation again';
  end if;
  -- The same answer again changes nothing.
  r := public.settle_payment_capture('pi_release_guard_late', array[o], 5000, 'usd', 'ch_release_guard_late', buyer);
  if (select count(*) from public.refund_operations where order_id = o) <> 1 then
    raise exception 'FAIL 14: a repeated late payment reserved a second refund';
  end if;
  raise notice 'all release uncreated payment checks passed';
end $$;

rollback;
