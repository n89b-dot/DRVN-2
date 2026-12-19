-- Review finding 5 (20261226100000): a listing save's agent step belongs to
-- that save's request. Run as the signed-in seller, through save_listing_edit
-- and apply_listing_agent_request:
--   1. publish-and-apply, turn the agent off, replay the first save: one
--      revoked mandate, none active, no new task or event
--   2. save limits, change them, replay the first: the newer limits stay
--   3. an off choice, a newer mandate, replay the off: the newer one stays
--   4. a delayed first attempt from a form opened before the agent was
--      turned on and off again is refused as stale and changes nothing; so is
--      one whose listing was edited since
--   5. the same request with a different agent choice is refused
--   6. a lost answer asked again returns the record and writes nothing
--   7. a stranger can't read or apply anyone's; a suspended seller can't
--      either; a creation request that never committed is refused
--   8. second review, finding 5's weak test: a real draft is published and its
--      agent turned on, then revoked; replaying the publish leaves the one
--      revoked mandate and adds no task or event (20261227090000)
--   9. second review, finding 4: a refusal under Suggest is recorded, so the
--      same request is refused after the member is back on Act; a new save
--      goes through
--  10. second review, finding 4: closed where the app runs (p_refuse_only), or
--      closed in the database, is recorded the same way; p_refuse_only opens
--      nothing the database keeps closed
-- Disposable database only; one transaction, rolled back.
begin;

create function pg_temp.act(p_member uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true), set_config('request.jwt.claims', jsonb_build_object('sub', p_member, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.reset() returns void language sql as $$
  select set_config('role', 'none', true), set_config('request.jwt.claims', '', true);
$$;

-- One edit of the listing, as the seller would save it, from the version the form opened at.
create function pg_temp.save(p_seller uuid, p_listing uuid, p_request uuid, p_hash text, p_expected timestamptz, p_price integer default 50000)
returns timestamptz language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.act(p_seller);
  r := public.save_listing_edit(p_request, p_hash, p_listing, p_expected, jsonb_build_object(
    'source_car_id', null, 'title', 'Agent request turbo', 'description', null,
    'category', 'performance', 'subcategory', null, 'condition', 'used', 'grade', null,
    'condition_checklist', null, 'price_cents', p_price, 'shipping_cents', 0,
    'shipping_mode', 'flat', 'weight_oz', null, 'length_in', null, 'width_in', null,
    'height_in', null, 'offer_floor_cents', 40000, 'allows_collection', false,
    'location', null, 'compatibility_notes', null, 'part_number', null,
    'brand', null, 'part_miles', null, 'part_miles_unit', null), null, '[]'::jsonb, '[]'::jsonb);
  perform pg_temp.reset();
  return (r->>'updated_at')::timestamptz;
end $$;

create function pg_temp.apply(p_seller uuid, p_listing uuid, p_request uuid, p_hash text, p_version timestamptz, p_stamp text, p_on boolean, p_target integer default null, p_refuse_only boolean default false)
returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.act(p_seller);
  r := public.apply_listing_agent_request(p_request, p_listing, p_hash, false, p_version, p_stamp, p_on, 40000, p_target, 'balanced', true, p_refuse_only);
  perform pg_temp.reset();
  return r;
end $$;

create function pg_temp.stamp(p_seller uuid, p_listing uuid) returns text language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.act(p_seller);
  r := public.listing_agent_snapshot(p_listing);
  perform pg_temp.reset();
  return r->>'stamp';
end $$;

create function pg_temp.trail(p_listing uuid) returns text language sql as $$
  select (select count(*) from public.agent_events e join public.agent_mandates m on m.id = e.mandate_id where m.listing_id = p_listing)
      || '/' || (select count(*) from public.agent_tasks t join public.agent_mandates m on m.id = t.mandate_id where m.listing_id = p_listing)
      || '/' || (select coalesce(string_agg(m.status || ':' || m.version || ':' || coalesce(m.target_cents::text, '-'), ',' order by m.created_at, m.id), '')
                 from public.agent_mandates m where m.listing_id = p_listing);
$$;

grant execute on all routines in schema pg_temp to public;

do $$
declare
  seller uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  part uuid := gen_random_uuid();
  part_b uuid := gen_random_uuid();
  opened timestamptz := now() - interval '1 hour';
  r1 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid(); r3 uuid := gen_random_uuid();
  r4 uuid := gen_random_uuid(); r5 uuid := gen_random_uuid(); r6 uuid := gen_random_uuid();
  r7 uuid := gen_random_uuid(); r8 uuid := gen_random_uuid(); r9 uuid := gen_random_uuid();
  r10 uuid := gen_random_uuid();
  v1 timestamptz; v2 timestamptz; v3 timestamptz; v4 timestamptz; v5 timestamptz; v6 timestamptz;
  v7 timestamptz; v8 timestamptz; v9 timestamptz; v10 timestamptz;
  s0 text; s1 text; s2 text; s3 text; s4 text; s5 text; sb text;
  a jsonb;
  before text;
  refused text;
  fails text[] := '{}';
  other uuid := gen_random_uuid();
  draft uuid := gen_random_uuid();
  part_c uuid := gen_random_uuid();
  part_d uuid := gen_random_uuid();
  made uuid;
  kept text;
  vd timestamptz; vl timestamptz; vc timestamptz; vn timestamptz;
begin
  update public.agent_controls set cleared_at = now() where scope = 'all' and cleared_at is null;
  update public.agent_beta_steps set open = true where step = 'seller';
  insert into auth.users(id, email, raw_user_meta_data) values
    (seller, 'agent-request-seller@drvn.test', '{}'), (stranger, 'agent-request-stranger@drvn.test', '{}');
  insert into public.listings(id, seller_id, title, category, price_cents, shipping_cents, status, updated_at) values
    (part, seller, 'Agent request turbo', 'performance', 50000, 0, 'active', opened),
    (part_b, seller, 'Agent request turbo', 'performance', 50000, 0, 'active', opened);
  insert into public.listing_images(listing_id, url, position) values
    (part, 'https://example.test/a.webp', 0), (part_b, 'https://example.test/b.webp', 0);

  -- ---------- 1. Turned off since: a replay never turns it back on ----------
  s0 := pg_temp.stamp(seller, part);
  if s0 <> 'none' then raise exception 'SETUP: a listing with no agent has stamp %', s0; end if;
  v1 := pg_temp.save(seller, part, r1, repeat('1', 64), opened);
  a := pg_temp.apply(seller, part, r1, repeat('1', 64), v1, s0, true);
  if not (a->>'ok')::boolean or (a->>'replayed')::boolean or a->>'status' <> 'active' then
    raise exception 'SETUP: the first save did not turn the agent on: %', a;
  end if;
  s1 := pg_temp.stamp(seller, part);
  v2 := pg_temp.save(seller, part, r2, repeat('2', 64), v1);
  a := pg_temp.apply(seller, part, r2, repeat('2', 64), v2, s1, false);
  if not (a->>'ok')::boolean or a->>'status' <> 'off' then raise exception 'SETUP: turning the agent off failed: %', a; end if;
  before := pg_temp.trail(part);
  a := pg_temp.apply(seller, part, r1, repeat('1', 64), v1, s0, true);
  if not (a->>'replayed')::boolean or a->>'status' <> 'active' then
    fails := fails || format('FAIL 1: the replay was not answered from its record: %s', a);
  end if;
  if pg_temp.trail(part) <> before
     or exists (select 1 from public.agent_mandates where listing_id = part and status in ('active', 'paused'))
     or (select count(*) from public.agent_mandates where listing_id = part and status = 'revoked') <> 1 then
    fails := fails || format('FAIL 1: a replay changed the agent: %s -> %s', before, pg_temp.trail(part));
  end if;

  -- ---------- 2. New limits survive a replay of older ones ----------
  s2 := pg_temp.stamp(seller, part);
  v3 := pg_temp.save(seller, part, r3, repeat('3', 64), v2);
  a := pg_temp.apply(seller, part, r3, repeat('3', 64), v3, s2, true, 45000);
  if not (a->>'ok')::boolean then raise exception 'SETUP: limits at 450 failed: %', a; end if;
  s3 := pg_temp.stamp(seller, part);
  v4 := pg_temp.save(seller, part, r4, repeat('4', 64), v3);
  a := pg_temp.apply(seller, part, r4, repeat('4', 64), v4, s3, true, 48000);
  if not (a->>'ok')::boolean then raise exception 'SETUP: limits at 480 failed: %', a; end if;
  before := pg_temp.trail(part);
  a := pg_temp.apply(seller, part, r3, repeat('3', 64), v3, s2, true, 45000);
  if not (a->>'replayed')::boolean or pg_temp.trail(part) <> before
     or (select target_cents from public.agent_mandates where listing_id = part and status = 'active') is distinct from 48000 then
    fails := fails || format('FAIL 2: replaying older limits changed the newer ones: %s -> %s', before, pg_temp.trail(part));
  end if;

  -- ---------- 3. A replayed off never stops a newer agent ----------
  s4 := pg_temp.stamp(seller, part);
  v5 := pg_temp.save(seller, part, r5, repeat('5', 64), v4);
  a := pg_temp.apply(seller, part, r5, repeat('5', 64), v5, s4, false);
  s5 := pg_temp.stamp(seller, part);
  v6 := pg_temp.save(seller, part, r6, repeat('6', 64), v5);
  a := pg_temp.apply(seller, part, r6, repeat('6', 64), v6, s5, true, 47000);
  if not (a->>'ok')::boolean then raise exception 'SETUP: the newer agent failed: %', a; end if;
  before := pg_temp.trail(part);
  a := pg_temp.apply(seller, part, r5, repeat('5', 64), v5, s4, false);
  if not (a->>'replayed')::boolean or pg_temp.trail(part) <> before
     or not exists (select 1 from public.agent_mandates where listing_id = part and status = 'active' and target_cents = 47000) then
    fails := fails || format('FAIL 3: replaying an off stopped the newer agent: %s -> %s', before, pg_temp.trail(part));
  end if;

  -- ---------- 4. A delayed first attempt from before a change is stale ----------
  -- The form opened on part_b with no agent ('none'); the save commits; then,
  -- before its agent step runs, another save turns the agent on and a third
  -- turns it off. The delayed step must not turn it on again.
  sb := pg_temp.stamp(seller, part_b);
  v7 := pg_temp.save(seller, part_b, r7, repeat('7', 64), opened);
  v8 := pg_temp.save(seller, part_b, r8, repeat('8', 64), v7);
  perform pg_temp.apply(seller, part_b, r8, repeat('8', 64), v8, sb, true);
  v9 := pg_temp.save(seller, part_b, r9, repeat('9', 64), v8);
  perform pg_temp.apply(seller, part_b, r9, repeat('9', 64), v9, pg_temp.stamp(seller, part_b), false);
  before := pg_temp.trail(part_b);
  a := pg_temp.apply(seller, part_b, r7, repeat('7', 64), v7, sb, true);
  if a->>'code' is distinct from 'stale' or pg_temp.trail(part_b) <> before
     or exists (select 1 from public.agent_mandates where listing_id = part_b and status in ('active', 'paused')) then
    fails := fails || format('FAIL 4: an old "none" stamp turned the agent back on: %s / %s -> %s', a, before, pg_temp.trail(part_b));
  end if;
  -- Recorded as stale: asked again, the same answer, nothing written.
  a := pg_temp.apply(seller, part_b, r7, repeat('7', 64), v7, sb, true);
  if a->>'code' is distinct from 'stale' or not (a->>'replayed')::boolean or pg_temp.trail(part_b) <> before then
    fails := fails || format('FAIL 4: a stale step asked again did not answer from its record: %s', a);
  end if;
  -- The agent unchanged, but the listing is no longer at the version this
  -- save wrote (one transaction stamps every save with the same now(), so the
  -- step is handed the version the save would have had a second earlier).
  v10 := pg_temp.save(seller, part_b, r10, repeat('a', 64), v9, 49000);
  a := pg_temp.apply(seller, part_b, r10, repeat('a', 64), v10 - interval '1 second', pg_temp.stamp(seller, part_b), true);
  if a->>'code' is distinct from 'stale' or exists (select 1 from public.agent_mandates where listing_id = part_b and status in ('active', 'paused')) then
    fails := fails || format('FAIL 4: a step for a listing edited since was applied: %s', a);
  end if;

  -- ---------- 5. The same request with another choice is refused ----------
  before := pg_temp.trail(part);
  begin
    perform pg_temp.apply(seller, part, r6, repeat('6', 64), v6, s5, true, 46000);
    refused := null;
  exception when others then refused := sqlstate;
  end;
  if refused is distinct from '22023' or pg_temp.trail(part) <> before then
    fails := fails || format('FAIL 5: the same request with another target was %s', coalesce(refused, 'applied'));
  end if;
  begin
    perform pg_temp.apply(seller, part, r6, repeat('f', 64), v6, s5, true, 47000);
    refused := null;
  exception when others then refused := sqlstate;
  end;
  if refused is distinct from '22023' then
    fails := fails || format('FAIL 5: a different save''s hash on this request was %s', coalesce(refused, 'accepted'));
  end if;

  -- ---------- 6. A lost answer asked again writes nothing ----------
  before := pg_temp.trail(part);
  a := pg_temp.apply(seller, part, r6, repeat('6', 64), v6, s5, true, 47000);
  if not (a->>'replayed')::boolean or not (a->>'ok')::boolean or pg_temp.trail(part) <> before
     or (select agent_result - 'intent' from private.listing_edit_requests where seller_id = seller and request_id = r6) || jsonb_build_object('replayed', true) <> a then
    fails := fails || format('FAIL 6: asking again did not return the record unchanged: %s', a);
  end if;

  -- ---------- 8. A published draft's replay never turns a revoked agent on ----------
  -- A second seller: sections 9 and 10 change the member's own agent setting.
  insert into auth.users(id, email, raw_user_meta_data) values (other, 'agent-request-other@drvn.test', '{}');
  -- Going live needs payouts (N244).
  update public.profiles set payouts_enabled = true where id = other;
  insert into public.listings(id, seller_id, title, category, price_cents, shipping_cents, status, updated_at) values
    (draft, other, 'Agent request turbo', 'performance', 50000, 0, 'draft', opened),
    (part_c, other, 'Agent request turbo', 'performance', 50000, 0, 'active', opened),
    (part_d, other, 'Agent request turbo', 'performance', 50000, 0, 'active', opened);
  insert into public.listing_images(listing_id, url, position) values
    (draft, 'https://example.test/c.webp', 0), (part_c, 'https://example.test/d.webp', 0), (part_d, 'https://example.test/e.webp', 0);
  r1 := gen_random_uuid();
  vd := pg_temp.save(other, draft, r1, repeat('1', 64), opened);
  -- Publish, as the app does: the seller's own write, at the version the save wrote.
  perform pg_temp.act(other);
  update public.listings set status = 'active' where id = draft and status = 'draft' and updated_at = vd returning updated_at into vl;
  perform pg_temp.reset();
  if vl is null or not exists (select 1 from public.listings where id = draft and status = 'active') then
    raise exception 'SETUP: the draft did not go live';
  end if;
  a := pg_temp.apply(other, draft, r1, repeat('1', 64), vl, 'none', true);
  if not (a->>'ok')::boolean or a->>'status' <> 'active' then raise exception 'SETUP: the published draft''s agent failed: %', a; end if;
  made := (a->>'mandate_id')::uuid;
  perform pg_temp.act(other);
  perform public.agent_mandate_set_status(made, 'revoked');
  perform pg_temp.reset();
  kept := pg_temp.trail(draft);
  -- The replay is bound to the draft's own version, which publishing replaced.
  a := pg_temp.apply(other, draft, r1, repeat('1', 64), vd - interval '1 second', 'none', true);
  if not (a->>'replayed')::boolean or a->>'status' <> 'active' or (a->>'mandate_id')::uuid is distinct from made then
    fails := fails || format('FAIL 8: the publish''s replay was not answered from its record: %s', a);
  end if;
  if pg_temp.trail(draft) <> kept
     or (select count(*) from public.agent_mandates where listing_id = draft) <> 1
     or (select status from public.agent_mandates where id = made) <> 'revoked' then
    fails := fails || format('FAIL 8: replaying the publish changed the agent: %s -> %s', kept, pg_temp.trail(draft));
  end if;

  -- ---------- 9. Refused under Suggest, refused after returning to Act ----------
  r2 := gen_random_uuid();
  vc := pg_temp.save(other, part_c, r2, repeat('2', 64), opened);
  perform pg_temp.act(other);
  perform public.agent_mode_set('suggest');
  perform pg_temp.reset();
  a := pg_temp.apply(other, part_c, r2, repeat('2', 64), vc, 'none', true);
  if (a->>'ok')::boolean or a->>'code' is distinct from 'AG009'
     or (select agent_result->>'code' from private.listing_edit_requests where seller_id = other and request_id = r2) is distinct from 'AG009' then
    fails := fails || format('FAIL 9: a refusal under Suggest was not recorded: %s', a);
  end if;
  perform pg_temp.act(other);
  perform public.agent_mode_set('act');
  perform pg_temp.reset();
  a := pg_temp.apply(other, part_c, r2, repeat('2', 64), vc, 'none', true);
  if (a->>'ok')::boolean or a->>'code' is distinct from 'AG009' or not (a->>'replayed')::boolean or pg_temp.trail(part_c) <> '0/0/' then
    fails := fails || format('FAIL 9: the refused request was applied after returning to Act: %s / %s', a, pg_temp.trail(part_c));
  end if;
  r3 := gen_random_uuid();
  vn := pg_temp.save(other, part_c, r3, repeat('3', 64), vc);
  a := pg_temp.apply(other, part_c, r3, repeat('3', 64), vn, 'none', true);
  if not (a->>'ok')::boolean then fails := fails || format('FAIL 9: a new save after returning to Act was refused: %s', a); end if;

  -- ---------- 10. Closed, and closed for good for that request ----------
  r4 := gen_random_uuid();
  vc := pg_temp.save(other, part_d, r4, repeat('4', 64), opened);
  a := pg_temp.apply(other, part_d, r4, repeat('4', 64), vc, 'none', true, null, true);
  if (a->>'ok')::boolean or a->>'code' is distinct from 'closed' or pg_temp.trail(part_d) <> '0/0/' then
    fails := fails || format('FAIL 10: a step closed where the app runs was %s', a);
  end if;
  a := pg_temp.apply(other, part_d, r4, repeat('4', 64), vc, 'none', true);
  if a->>'code' is distinct from 'closed' or not (a->>'replayed')::boolean or pg_temp.trail(part_d) <> '0/0/' then
    fails := fails || format('FAIL 10: the closed request was applied once the app was open again: %s', a);
  end if;
  update public.agent_beta_steps set open = false where step = 'seller';
  r5 := gen_random_uuid();
  vn := pg_temp.save(other, part_d, r5, repeat('5', 64), vc);
  a := pg_temp.apply(other, part_d, r5, repeat('5', 64), vn, 'none', true, null, false);
  if a->>'code' is distinct from 'closed' or pg_temp.trail(part_d) <> '0/0/' then
    fails := fails || format('FAIL 10: a step the database keeps closed was %s', a);
  end if;
  update public.agent_beta_steps set open = true where step = 'seller';
  a := pg_temp.apply(other, part_d, r5, repeat('5', 64), vn, 'none', true);
  if a->>'code' is distinct from 'closed' or not (a->>'replayed')::boolean or pg_temp.trail(part_d) <> '0/0/' then
    fails := fails || format('FAIL 10: the closed request was applied once the step opened: %s', a);
  end if;
  r8 := gen_random_uuid();
  vc := pg_temp.save(other, part_d, r8, repeat('8', 64), vn);
  a := pg_temp.apply(other, part_d, r8, repeat('8', 64), vc, 'none', true);
  if not (a->>'ok')::boolean then fails := fails || format('FAIL 10: a new save once open was refused: %s', a); end if;

  -- ---------- 7. Strangers, a suspended seller, an uncommitted creation ----------
  begin
    perform pg_temp.apply(stranger, part, r6, repeat('6', 64), v6, s5, false);
    refused := null;
  exception when others then refused := sqlstate;
  end;
  if refused is distinct from 'P0002' or pg_temp.trail(part) <> before then
    fails := fails || format('FAIL 7: a stranger applying another seller''s request got %s', coalesce(refused, 'through'));
  end if;
  begin
    perform pg_temp.stamp(stranger, part);
    refused := null;
  exception when others then refused := sqlstate;
  end;
  if refused is distinct from 'P0002' then
    fails := fails || format('FAIL 7: a stranger read another seller''s agent: %s', coalesce(refused, 'read'));
  end if;
  begin
    perform pg_temp.act(seller);
    perform public.apply_listing_agent_request(gen_random_uuid(), part, repeat('c', 64), true, v6, s5, false, 40000, null, 'balanced', true);
    refused := null;
  exception when others then refused := sqlstate;
  end;
  perform pg_temp.reset();
  if refused is distinct from 'P0002' then
    fails := fails || format('FAIL 7: a creation request that never committed was %s', coalesce(refused, 'applied'));
  end if;
  update public.profiles set suspended_at = now() where id = seller;
  begin
    perform pg_temp.apply(seller, part, r6, repeat('6', 64), v6, s5, true, 47000);
    refused := null;
  exception when others then refused := sqlstate;
  end;
  if refused is distinct from '42501' then
    fails := fails || format('FAIL 7: a suspended seller''s request was %s', coalesce(refused, 'answered'));
  end if;
  begin
    perform pg_temp.stamp(seller, part);
    refused := null;
  exception when others then refused := sqlstate;
  end;
  if refused is distinct from '42501' then
    fails := fails || format('FAIL 7: a suspended seller read the agent: %s', coalesce(refused, 'read'));
  end if;

  if cardinality(fails) > 0 then raise exception '%', array_to_string(fails, E'\n'); end if;
  raise notice 'all listing agent request checks passed';
end $$;
rollback;
