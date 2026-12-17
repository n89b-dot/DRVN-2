-- A checkout's recovery case closes only with the checkout settled
-- (20261220145900): a request:<key> case whose payment request is still
-- unresolved (no reference, not refused) holds that checkout's parts. Staff
-- closing it as recovered or written off would leave the parts held with no
-- case open, so the close is refused until the payment is found or the
-- checkout released (recovery.release_uncreated). Other cases close as before.
begin;

do $$
declare
  actor uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  rec uuid;
  found_rec uuid;
  other_rec uuid;
  c text;
begin
  insert into auth.users(id, email) values
    (actor, 'request-close-admin@example.test'), (buyer, 'request-close-buyer@example.test');
  insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status, created_at, updated_at)
  values (gen_random_uuid(), actor, 'guard', 'totp', 'verified', now(), now());
  insert into public.admin_users(user_id, mfa_factor_id) select actor, id from auth.mfa_factors where user_id = actor;
  insert into auth.sessions(id, user_id, factor_id, aal, created_at, updated_at)
  select f.user_id, f.user_id, f.id, 'aal2', now(), now() from auth.mfa_factors f where f.user_id = actor;

  insert into public.payment_requests(operation_key, request, created_at) values
    ('checkout:request-close-open', jsonb_build_object('orderIds', jsonb_build_array(), 'buyerId', buyer::text, 'totalCents', 5000, 'currency', 'usd'), now() - interval '2 days'),
    ('checkout:request-close-found', jsonb_build_object('orderIds', jsonb_build_array(), 'buyerId', buyer::text, 'totalCents', 5000, 'currency', 'usd'), now() - interval '2 days');
  rec := public.record_capture_recovery('request:checkout:request-close-open', 'Provider mapping unresolved', null);
  found_rec := public.record_capture_recovery('request:checkout:request-close-found', 'Provider mapping unresolved', null);
  other_rec := public.record_capture_recovery('capture:pi_request_close_other', 'Capture mismatch', null);
  update public.payment_requests set provider_reference = 'pi_request_close_found' where operation_key = 'checkout:request-close-found';

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', actor, 'role', 'authenticated', 'aal', 'aal2', 'session_id', actor,
    'amr', json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))::text, true);

  -- 1. Unresolved request: neither close goes through, and the case stays open.
  foreach c in array array['recovery.recovered', 'recovery.written_off'] loop
    begin
      perform public.execute_admin_command(c, rec, 'Closing without releasing');
      raise exception 'FAIL 1: % closed a case whose checkout still holds its parts', c;
    exception when others then
      if sqlerrm like 'FAIL%' then raise; end if;
    end;
  end loop;

  -- 2. The payment was found: the case closes.
  perform public.execute_admin_command('recovery.recovered', found_rec, 'Payment found in Stripe and recorded');

  -- 3. Any other case closes as before.
  perform public.execute_admin_command('recovery.written_off', other_rec, 'Checked, nothing owed');

  perform set_config('role', 'none', true);
  if (select status from public.payment_recoveries where id = rec) <> 'open' then
    raise exception 'FAIL 1b: the unresolved checkout''s case was closed';
  end if;
  if (select status from public.payment_recoveries where id = found_rec) <> 'recovered'
     or (select status from public.payment_recoveries where id = other_rec) <> 'written_off' then
    raise exception 'FAIL 2: a case that may close was kept open';
  end if;

  -- 4. Not by a direct write either.
  begin
    update public.payment_recoveries set status = 'written_off' where id = rec;
    raise exception 'FAIL 4: a direct write closed the unresolved checkout''s case';
  exception when others then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  raise notice 'all request recovery closure checks passed';
end $$;

rollback;
