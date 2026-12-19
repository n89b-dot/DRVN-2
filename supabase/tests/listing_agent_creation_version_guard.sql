-- Second review, finding 2 (20261227090000): a new listing's agent step
-- belongs to the version its creation wrote. Run as the signed-in seller,
-- through save_listing_creation, save_listing_edit and
-- apply_listing_agent_request:
--   1. the creation returns the version it wrote; a replay after a later edit
--      returns the same one, and finishing the request again keeps it
--   2. an interrupted creation cannot apply an agent after a later listing
--      edit: not with the creation's version, and not with the newer one; the
--      edit stays, with no mandate, task or event
--   3. an interrupted creation with no edit since applies once, and a replay
--      of it writes nothing
--   4. a request finished before the version was recorded answers stale
-- now() stands still inside a transaction, so listings.updated_at would be the
-- same on every write here. touch_updated_at is replaced, for this rolled-back
-- transaction only, with one that reads the running clock: each write gets its
-- own version, as separate requests do.
-- Disposable database only; one transaction, rolled back.
begin;

create or replace function public.touch_updated_at() returns trigger language plpgsql
set search_path to 'public', 'extensions', 'pg_temp' as $$
begin
  new.updated_at = clock_timestamp();
  return new;
end $$;

create function pg_temp.act(p_member uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true), set_config('request.jwt.claims', jsonb_build_object('sub', p_member, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.reset() returns void language sql as $$
  select set_config('role', 'none', true), set_config('request.jwt.claims', '', true);
$$;

create function pg_temp.fields(p_description text) returns jsonb language sql as $$
  select jsonb_build_object(
    'source_car_id', null, 'title', 'Creation version turbo', 'description', p_description,
    'category', 'performance', 'subcategory', null, 'condition', 'used', 'grade', null,
    'condition_checklist', null, 'price_cents', 50000, 'shipping_cents', 0,
    'shipping_mode', 'flat', 'weight_oz', null, 'length_in', null, 'width_in', null,
    'height_in', null, 'offer_floor_cents', 40000, 'allows_collection', false,
    'location', null, 'compatibility_notes', null, 'part_number', null,
    'brand', null, 'part_miles', null, 'part_miles_unit', null);
$$;

create function pg_temp.make(p_seller uuid, p_request uuid, p_hash text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.act(p_seller);
  r := public.save_listing_creation(p_request, p_hash, pg_temp.fields('As created') || '{"status": "active"}',
    jsonb_build_array(jsonb_build_object('url', 'https://proj.supabase.co/storage/v1/object/public/listing-images/' || p_seller || '/' || p_request || '.webp', 'alt', null)),
    '[]'::jsonb, '[]'::jsonb, null);
  perform pg_temp.reset();
  return r;
end $$;

create function pg_temp.edit(p_seller uuid, p_listing uuid, p_expected timestamptz) returns timestamptz language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.act(p_seller);
  r := public.save_listing_edit(gen_random_uuid(), repeat('e', 64), p_listing, p_expected, pg_temp.fields('Edited since'), null, '[]'::jsonb, '[]'::jsonb);
  perform pg_temp.reset();
  return (r->>'updated_at')::timestamptz;
end $$;

create function pg_temp.apply(p_seller uuid, p_listing uuid, p_request uuid, p_hash text, p_version timestamptz) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.act(p_seller);
  r := public.apply_listing_agent_request(p_request, p_listing, p_hash, true, p_version, 'none', true, 40000, null, 'balanced', true);
  perform pg_temp.reset();
  return r;
end $$;

create function pg_temp.trail(p_listing uuid) returns text language sql as $$
  select (select count(*) from public.agent_mandates m where m.listing_id = p_listing)
      || '/' || (select count(*) from public.agent_tasks t join public.agent_mandates m on m.id = t.mandate_id where m.listing_id = p_listing)
      || '/' || (select count(*) from public.agent_events e join public.agent_mandates m on m.id = e.mandate_id where m.listing_id = p_listing);
$$;

grant execute on all routines in schema pg_temp to public;

do $$
declare
  seller uuid := gen_random_uuid();
  req uuid;
  hash text;
  part uuid;
  wrote timestamptz;
  edited timestamptz;
  sent timestamptz;
  r jsonb;
  a jsonb;
  before text;
  which text;
  fails text[] := '{}';
begin
  insert into public.job_config(key, value) values ('media_storage_origin', 'https://proj.supabase.co')
    on conflict (key) do update set value = excluded.value;
  update public.agent_controls set cleared_at = now() where scope = 'all' and cleared_at is null;
  update public.agent_beta_steps set open = true where step = 'seller';
  insert into auth.users(id, email, raw_user_meta_data) values (seller, 'creation-version-seller@drvn.test', '{}');
  -- Going live needs payouts (N244).
  update public.profiles set payouts_enabled = true where id = seller;

  foreach which in array array['the version it created', 'the newer version'] loop
    req := gen_random_uuid();
    hash := repeat(case which when 'the newer version' then 'b' else 'a' end, 64);
    r := pg_temp.make(seller, req, hash);
    part := (r->>'listing_id')::uuid;
    wrote := (r->>'listing_version')::timestamptz;

    -- ---------- 1. The version the creation wrote, whatever came after ----------
    if wrote is null or wrote is distinct from (select updated_at from public.listings where id = part) then
      raise exception 'FAIL 1: the creation returned version %, not the one it wrote', wrote;
    end if;
    edited := pg_temp.edit(seller, part, wrote);
    if edited is null or edited <= wrote then raise exception 'SETUP: the edit made no newer version (% after %)', edited, wrote; end if;
    r := pg_temp.make(seller, req, hash);
    if not (r->>'replayed')::boolean or (r->>'listing_version')::timestamptz is distinct from wrote then
      fails := fails || format('FAIL 1: a replay after an edit returned %s, not version %s', r, wrote);
    end if;
    perform pg_temp.act(seller);
    perform public.complete_listing_creation(req, hash, part);
    perform pg_temp.reset();
    if (select listing_version from private.listing_creation_requests where seller_id = seller and request_id = req) is distinct from wrote then
      fails := fails || 'FAIL 1: finishing the request again moved its version'::text;
    end if;

    -- ---------- 2. Interrupted, then edited: the old step is stale ----------
    sent := case which when 'the newer version' then edited else wrote end;
    a := pg_temp.apply(seller, part, req, hash, sent);
    if a->>'code' is distinct from 'stale' or pg_temp.trail(part) <> '0/0/0' then
      fails := fails || format('FAIL 2: the step sent with %s was applied over a later edit: %s, %s', which, a, pg_temp.trail(part));
    end if;
    if (select description from public.listings where id = part) is distinct from 'Edited since' then
      fails := fails || format('FAIL 2: the later edit did not stay (sent with %s)', which);
    end if;
    a := pg_temp.apply(seller, part, req, hash, sent);
    if a->>'code' is distinct from 'stale' or not (a->>'replayed')::boolean then
      fails := fails || format('FAIL 2: the stale step was not recorded: %s', a);
    end if;
  end loop;

  -- ---------- 3. Interrupted, nothing since: once ----------
  req := gen_random_uuid();
  hash := repeat('c', 64);
  r := pg_temp.make(seller, req, hash);
  part := (r->>'listing_id')::uuid;
  r := pg_temp.make(seller, req, hash);
  a := pg_temp.apply(seller, part, req, hash, (r->>'listing_version')::timestamptz);
  if not (a->>'ok')::boolean or a->>'status' is distinct from 'active' or (a->>'replayed')::boolean then
    fails := fails || format('FAIL 3: an unchanged new listing''s agent was refused: %s', a);
  end if;
  before := pg_temp.trail(part);
  if before not like '1/1/%' then fails := fails || format('FAIL 3: one step made %s mandates/tasks/events', before); end if;
  a := pg_temp.apply(seller, part, req, hash, (r->>'listing_version')::timestamptz);
  if not (a->>'replayed')::boolean or not (a->>'ok')::boolean or pg_temp.trail(part) <> before then
    fails := fails || format('FAIL 3: the step asked again wrote more: %s, %s -> %s', a, before, pg_temp.trail(part));
  end if;

  -- ---------- 4. Finished before the version was recorded ----------
  req := gen_random_uuid();
  hash := repeat('d', 64);
  r := pg_temp.make(seller, req, hash);
  part := (r->>'listing_id')::uuid;
  update private.listing_creation_requests set listing_version = null where seller_id = seller and request_id = req;
  r := pg_temp.make(seller, req, hash);
  if not (r->>'replayed')::boolean or r->>'listing_version' is not null then
    fails := fails || format('FAIL 4: an old request was given a version: %s', r);
  end if;
  a := pg_temp.apply(seller, part, req, hash, (select updated_at from public.listings where id = part));
  if a->>'code' is distinct from 'stale' or pg_temp.trail(part) <> '0/0/0' then
    fails := fails || format('FAIL 4: an old request with no recorded version was applied: %s', a);
  end if;

  if cardinality(fails) > 0 then raise exception '%', array_to_string(fails, E'\n'); end if;
  raise notice 'all listing agent creation version checks passed';
end $$;
rollback;
