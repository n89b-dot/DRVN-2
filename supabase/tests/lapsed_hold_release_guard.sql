-- A hold past its end is over (20261228100000). The next buyer's request claims
-- the expiry of the checkout holding the part and finishes it; nothing is taken
-- from a hold still running, and Selling and the garage say the same.
--   1. a hold still running is never claimed, and reads as reserved
--   2. past its end it reads as for sale: the register, its counts, the garage
--   3. the buyer's own cart checkout is left to them; another buyer's request
--      claims it, with every order of the same basket
--   4. a claim is one worker's: a second claim, and the sweep, get nothing
--   5. finished, every part of the basket is for sale with its version
--      unmoved, its orders are closed, and the other buyer can reserve it
--   6. a payment that isn't known to be unpaid keeps the hold, and an expiry
--      waiting to be tried again after one is left to wait
--   7. an accepted offer past its time is over for its own buyer too
--   8. no member may call it, and more than 50 listings are refused
--   9. a seller's form, with the version it loaded: one opened before the
--      checkout must be reloaded (a checkout reserving the part is a change, as
--      before), and one opened once the hold had ended saves, though the part
--      is given back in between
-- Disposable database only; one transaction, rolled back.
begin;

create function pg_temp.said(p_seller uuid, p_car uuid) returns text language plpgsql as $$
declare t record; g record; n_live bigint; n_held bigint;
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_seller, 'role', 'authenticated')::text, true);
  select * into t from public.seller_register_tally(p_seller);
  select count(*) filter (where status = 'active'), count(*) filter (where status = 'reserved')
    into n_live, n_held from public.seller_listing_stats(p_seller, 'all');
  select * into g from public.garage_car_stats(array[p_car]);
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  return format('tally %s/%s rows %s/%s garage %s/%s', t.live_count, t.reserved_count, n_live, n_held, g.parts_live, g.parts_held);
end $$;

-- What the app does with each claimed job when no payment was ever made.
create function pg_temp.finish(p_jobs jsonb) returns void language plpgsql as $$
declare j jsonb;
begin
  for j in select * from jsonb_array_elements(p_jobs) loop
    perform public.finish_reservation_expiry((j->>'id')::uuid, (j->>'lease_id')::uuid, null);
    perform public.finish_remediation_job((j->>'id')::uuid, (j->>'lease_id')::uuid);
  end loop;
end $$;

-- A seller's save from a form that loaded this version: 'saved', or the code it was refused with.
create function pg_temp.save(p_seller uuid, p_listing uuid, p_version timestamptz) returns text language plpgsql as $$
declare said text := 'saved';
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_seller, 'role', 'authenticated')::text, true);
  begin
    perform public.save_listing_edit(gen_random_uuid(), repeat('a', 64), p_listing, p_version,
      '{"title": "Saved from the open form", "category": "performance", "price_cents": 5200, "currency": "USD", "shipping_cents": 0, "shipping_mode": "flat", "allows_collection": false}'::jsonb,
      null, '[]'::jsonb, '[]'::jsonb);
  exception when serialization_failure or object_not_in_prerequisite_state then said := sqlstate; end;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  return said;
end $$;

-- The clock stands still in a transaction, so a time is written past the triggers.
create function pg_temp.at(p_listing uuid, p_version timestamptz, p_held_until timestamptz) returns void language plpgsql as $$
begin
  perform set_config('session_replication_role', 'replica', true);
  update public.listings set updated_at = p_version, reserved_until = p_held_until where id = p_listing;
  perform set_config('session_replication_role', 'origin', true);
end $$;

grant execute on all routines in schema pg_temp to public;

do $$
declare
  seller uuid := gen_random_uuid(); seller2 uuid := gen_random_uuid();
  first_buyer uuid := gen_random_uuid(); next_buyer uuid := gen_random_uuid();
  car uuid := gen_random_uuid();
  part uuid := gen_random_uuid(); sibling uuid := gen_random_uuid(); paid_part uuid := gen_random_uuid(); offered uuid := gen_random_uuid(); edited uuid := gen_random_uuid();
  offer_id uuid; offer_order uuid; basket uuid[]; opened timestamptz;
  r jsonb; jobs jsonb; said text; fails text[] := '{}';
begin
  insert into auth.users(id, email, raw_user_meta_data) values
    (seller, 'lapsed-seller@drvn.test', '{}'), (seller2, 'lapsed-seller2@drvn.test', '{}'),
    (first_buyer, 'lapsed-first@drvn.test', '{}'), (next_buyer, 'lapsed-next@drvn.test', '{}');
  update public.profiles set payouts_enabled = true where id in (seller, seller2);
  insert into public.cars(id, owner_id, slug, make, model, year) values (car, seller, 'lapsed-hold-car', 'Mazda', 'RX-7', 1993);
  insert into public.listings(id, seller_id, title, category, price_cents, shipping_cents, currency, status, source_car_id) values
    (part, seller, 'Lapsed part', 'performance', 5000, 0, 'USD', 'active', car),
    (sibling, seller2, 'Same basket, other seller', 'performance', 6000, 0, 'USD', 'active', null),
    (paid_part, seller2, 'Payment not known', 'performance', 7000, 0, 'USD', 'active', null),
    (offered, seller2, 'Accepted offer part', 'performance', 8000, 0, 'USD', 'active', null),
    (edited, seller2, 'Being edited', 'performance', 5200, 0, 'USD', 'active', null);

  -- 1. Still running.
  r := public.purchase_begin(first_buyer, array[part, sibling], 'lapsed:first');
  select array_agg((o->>'order_id')::uuid order by o->>'order_id') into basket from jsonb_array_elements(r->'orders') o;
  if cardinality(basket) <> 2 then raise exception 'SETUP: the basket is not two orders: %', r; end if;
  select updated_at into opened from public.listings where id = part;
  if public.claim_lapsed_holds(array[part], next_buyer) <> '[]'::jsonb then
    fails := fails || 'FAIL 1: a hold still running was claimed'::text;
  end if;
  said := pg_temp.said(seller, car);
  if said <> 'tally 0/1 rows 0/1 garage 0/1' then fails := fails || format('FAIL 1: a held part reads as %s', said); end if;

  -- 2. Past its end.
  update public.listings set reserved_until = now() - interval '1 second' where id in (part, sibling);
  said := pg_temp.said(seller, car);
  if said <> 'tally 1/0 rows 1/0 garage 1/0' then fails := fails || format('FAIL 2: a part past its hold reads as %s', said); end if;

  -- 3 and 4.
  if public.claim_lapsed_holds(array[part], first_buyer) <> '[]'::jsonb then
    fails := fails || 'FAIL 3: a buyer''s request ended their own cart checkout'::text;
  end if;
  jobs := public.claim_lapsed_holds(array[part], next_buyer);
  if (select array_agg((j->'payload'->>'order_id')::uuid order by j->'payload'->>'order_id') from jsonb_array_elements(jobs) j) is distinct from basket then
    fails := fails || format('FAIL 3: the claim is not the basket''s two orders: %s', jobs);
  end if;
  if public.claim_lapsed_holds(array[part], next_buyer) <> '[]'::jsonb then
    fails := fails || 'FAIL 4: one expiry was claimed twice'::text;
  end if;
  perform public.release_expired_reservations();
  if exists (
    select 1 from jsonb_array_elements(to_jsonb(public.claim_remediation_jobs('reservation_expiry', 50))) j
    where (j->'payload'->>'order_id')::uuid = any (basket)
  ) then fails := fails || 'FAIL 4: the sweep claimed an expiry already being worked on'::text; end if;

  -- 5. Finished. (now() stands still here, so the version is set back first:
  -- an edit would bring it to now().)
  perform set_config('session_replication_role', 'replica', true);
  update public.listings set updated_at = now() - interval '1 day' where id = part;
  perform set_config('session_replication_role', 'origin', true);
  perform pg_temp.finish(jobs);
  if (select count(*) from public.listings where id in (part, sibling) and status = 'active' and reserved_until is null) <> 2 then
    fails := fails || 'FAIL 5: the basket''s parts were not all given back'::text;
  end if;
  if exists (select 1 from public.orders where id = any (basket) and status in ('pending', 'requires_action')) then
    fails := fails || 'FAIL 5: an order of the ended checkout can still be paid'::text;
  end if;
  if (select updated_at from public.listings where id = part) <> now() - interval '1 day' then
    fails := fails || 'FAIL 5: giving the part back moved its version'::text;
  end if;
  update public.listings set price_cents = 5100 where id = part;
  if (select updated_at from public.listings where id = part) <> now() then
    fails := fails || 'FAIL 5: an edit no longer moves the version'::text;
  end if;
  r := public.purchase_begin(next_buyer, array[part], 'lapsed:next');
  if jsonb_array_length(r->'orders') <> 1 then fails := fails || format('FAIL 5: the next buyer could not reserve it: %s', r); end if;

  -- 6. A payment was asked for and its answer never recorded.
  r := public.purchase_begin(first_buyer, array[paid_part], 'lapsed:unknown');
  perform public.prepare_payment_request('lapsed:request', jsonb_build_object('orderIds', jsonb_build_array(r->'orders'->0->>'order_id')));
  update public.listings set reserved_until = now() - interval '1 second' where id = paid_part;
  jobs := public.claim_lapsed_holds(array[paid_part], next_buyer);
  if jsonb_array_length(jobs) <> 1 then raise exception 'SETUP: the uncertain checkout was not claimed: %', jobs; end if;
  begin
    perform pg_temp.finish(jobs);
    fails := fails || 'FAIL 6: a part was given back while its payment is unknown'::text;
  exception when raise_exception then
    if sqlerrm not like 'Payment outcome unresolved%' then raise; end if;
  end;
  if not exists (select 1 from public.listings where id = paid_part and status = 'reserved') then
    fails := fails || 'FAIL 6: the uncertain part left its buyer'::text;
  end if;
  perform public.finish_remediation_job((jobs->0->>'id')::uuid, (jobs->0->>'lease_id')::uuid, 'Payment outcome unresolved');
  if public.claim_lapsed_holds(array[paid_part], next_buyer) <> '[]'::jsonb
     or not exists (select 1 from public.listings where id = paid_part and status = 'reserved') then
    fails := fails || 'FAIL 6: an expiry waiting to be tried again was not left to wait'::text;
  end if;

  -- 7. An accepted offer.
  alter table public.offers disable trigger user;
  insert into public.offers(listing_id, buyer_id, amount_cents, status, expires_at)
  values (offered, first_buyer, 7500, 'open', now() + interval '1 day') returning id into offer_id;
  alter table public.offers enable trigger user;
  offer_order := public.offer_accept_begin(offer_id, seller2);
  if public.claim_lapsed_holds(array[offered], first_buyer) <> '[]'::jsonb then
    fails := fails || 'FAIL 7: an accepted offer still running was claimed'::text;
  end if;
  update public.listings set reserved_until = now() - interval '1 second' where id = offered;
  jobs := public.claim_lapsed_holds(array[offered], first_buyer);
  if jobs->0->'payload'->>'order_id' is distinct from offer_order::text then
    fails := fails || format('FAIL 7: its buyer''s new request did not claim the ended offer: %s', jobs);
  else
    perform pg_temp.finish(jobs);
    if not exists (select 1 from public.listings where id = offered and status = 'active') then
      fails := fails || 'FAIL 7: the ended offer still holds the part'::text;
    end if;
  end if;

  -- 8.
  if has_function_privilege('authenticated', 'public.claim_lapsed_holds(uuid[],uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.claim_lapsed_holds(uuid[],uuid)', 'EXECUTE') then
    fails := fails || 'FAIL 8: a member can end a checkout'::text;
  end if;
  begin
    perform public.claim_lapsed_holds((select array_agg(gen_random_uuid()) from generate_series(1, 51)));
    fails := fails || 'FAIL 8: 51 listings were accepted'::text;
  exception when invalid_parameter_value then null; end;

  -- 9. Form opened; part reserved; hold ends; second form opened; given back; both saved.
  perform pg_temp.at(edited, now() - interval '2 days', null);
  perform public.purchase_begin(first_buyer, array[edited], 'lapsed:edited');
  if (select updated_at from public.listings where id = edited) = now() - interval '2 days' then raise exception 'SETUP: the checkout did not move the version'; end if;
  if pg_temp.save(seller2, edited, now() - interval '2 days') <> '55000' then fails := fails || 'FAIL 9: a part in a running checkout was edited'::text; end if;
  perform pg_temp.at(edited, now() - interval '1 day', now() - interval '1 second');
  perform pg_temp.finish(public.claim_lapsed_holds(array[edited], next_buyer));
  if not exists (select 1 from public.listings where id = edited and status = 'active') then raise exception 'SETUP: the part was not given back'; end if;
  said := pg_temp.save(seller2, edited, now() - interval '2 days');
  if said <> '40001' then fails := fails || format('FAIL 9: a form from before the checkout was %s, not asked to reload', said); end if;
  said := pg_temp.save(seller2, edited, now() - interval '1 day');
  if said <> 'saved' then fails := fails || format('FAIL 9: a form opened after the hold ended was refused (%s)', said); end if;

  if cardinality(fails) > 0 then raise exception 'lapsed hold release (20261228100000): %', array_to_string(fails, E'\n'); end if;
  raise notice 'all lapsed hold release checks passed';
end $$;
rollback;
