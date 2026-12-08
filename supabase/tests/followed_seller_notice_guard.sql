-- 20261208150000_followed_seller_notices.sql (PRD 2026-12 B-2). Disposable
-- database only; everything is rolled back.
--
-- A member is told when a seller they follow lists a part:
--   A. One notice per follower and seller per run, with the right count,
--      wording, link and record: several parts, one part, and more than ten.
--   B. Nobody else is told: not the seller, not across a block in either
--      direction, not from a suspended seller, not a suspended member, not
--      with the switch off, not for a car follow, not a member who followed
--      after the part went on sale. A sold, reserved, paused or draft part
--      is not counted. A different switch being off changes nothing.
--   C. A part whose transaction has not finished is left for the next run:
--      the marker stops at or below it.
--   D. A second run with nothing new writes nothing, and parts below the
--      marker are never read again.
--   E. An edit, a pause and a relist change neither the moment nor the
--      transaction a part was first put on sale, so none of them re-sends.
--   F. A run reads a bounded number of parts and always moves forward, even
--      when one transaction listed more than the bound.
--   G. When the seller leaves, the notice loses their name, titles and link.
--   I. The first run ever places the marker and announces nothing, though
--      parts are waiting.
--   H. The function is the server's only: not executable by a visitor or a
--      member, runs as its owner with a pinned search_path, and the marker
--      table is open to no role and holds one row.
--
-- Parts are placed below "now" by writing their publishing transaction with
-- the triggers off: inside one transaction every part published the ordinary
-- way carries this transaction's own id, which is exactly the case C proves
-- is left alone.
begin;

do $$
declare
  kaito uuid := gen_random_uuid();
  mari uuid := gen_random_uuid();
  bulk uuid := gen_random_uuid();
  banned uuid := gen_random_uuid();
  fan uuid := gen_random_uuid();
  fan2 uuid := gen_random_uuid();
  muted uuid := gen_random_uuid();
  blocker uuid := gen_random_uuid();
  blockee uuid := gen_random_uuid();
  gone uuid := gen_random_uuid();
  late uuid := gen_random_uuid();
  carfan uuid := gen_random_uuid();
  cast_ids uuid[];
  v_base bigint;
  v_xmin bigint;
  v_mine bigint := pg_current_xact_id()::text::bigint;
  v_then timestamptz := now() - interval '1 hour';
  k1 uuid; k2 uuid; k3 uuid; m1 uuid; v_inflight uuid; v_id uuid;
  v_bulk uuid[] := '{}';
  v_out jsonb;
  v_row record;
  v_count integer;
  v_marker bigint;
  v_at timestamptz;
  v_xact bigint;
  v_refused boolean;
  left_drvn constant text := 'A member who has since left DRVN';
begin
  cast_ids := array[kaito, mari, bulk, banned, fan, fan2, muted, blocker, blockee, gone, late, carfan];
  insert into auth.users(id, email, confirmed_at)
  select u, 'fsn-guard-' || ord || '@drvn.test', now() from unnest(cast_ids) with ordinality as c(u, ord);
  insert into public.profiles(id, username, display_name, payouts_enabled) values
    (kaito, 'fsn_kaito', 'Kaito', true), (mari, 'fsn_mari', null, true), (bulk, 'fsn_bulk', 'Bulk', true),
    (banned, 'fsn_banned', 'Banned', true), (fan, 'fsn_fan', null, false), (fan2, 'fsn_fan2', null, false),
    (muted, 'fsn_muted', null, false), (blocker, 'fsn_blocker', null, false), (blockee, 'fsn_blockee', null, false),
    (gone, 'fsn_gone', null, false), (late, 'fsn_late', null, false), (carfan, 'fsn_carfan', null, false)
  on conflict (id) do update set username = excluded.username, display_name = excluded.display_name, payouts_enabled = excluded.payouts_enabled;
  update public.profiles set display_name = null where id = mari;
  update public.profiles set suspended_at = now(), suspended_reason = 'guard' where id in (banned, gone);
  update public.profiles set notification_prefs = '{"followed_sellers": false}'::jsonb where id = muted;
  -- A different switch off: this one is still on.
  update public.profiles set notification_prefs = '{"saved_searches": false, "listing_saves": false}'::jsonb where id = fan2;

  -- C's part first, published the ordinary way: it carries this transaction's id.
  insert into public.listings(seller_id, title, category, price_cents, currency, status)
  values (kaito, 'Fsn in flight', 'engine', 1000, 'USD', 'draft') returning id into v_inflight;
  update public.listings set status = 'active' where id = v_inflight;
  if (select published_xact from public.listings where id = v_inflight) is distinct from v_mine then
    raise exception 'FAIL setup: a part published here does not carry this transaction''s id';
  end if;

  v_xmin := private.snapshot_xmin();
  v_base := v_xmin - 1000;

  -- Round 1's parts are listed the ordinary way, as drafts and then put on
  -- sale, so every rule a part must meet has run. Each carries this
  -- transaction's id until it is moved below.
  insert into public.listings(seller_id, title, category, price_cents, currency, status) values
    (kaito, 'Fsn coilovers', 'engine', 90000, 'USD', 'draft') returning id into k1;
  insert into public.listings(seller_id, title, category, price_cents, currency, status) values
    (kaito, 'Fsn bucket seat', 'engine', 40000, 'USD', 'draft') returning id into k2;
  insert into public.listings(seller_id, title, category, price_cents, currency, status) values
    (kaito, 'Fsn · manifold', 'engine', 30000, 'USD', 'draft') returning id into k3;
  insert into public.listings(seller_id, title, category, price_cents, currency, status) values
    (mari, 'Fsn intake', 'engine', 20000, 'USD', 'draft') returning id into m1;
  insert into public.listings(seller_id, title, category, price_cents, currency, status) values
    (kaito, 'Fsn sold', 'engine', 1000, 'USD', 'draft'),
    (kaito, 'Fsn reserved', 'engine', 1000, 'USD', 'draft'),
    (kaito, 'Fsn paused', 'engine', 1000, 'USD', 'draft'),
    (kaito, 'Fsn draft', 'engine', 1000, 'USD', 'draft'),
    (banned, 'Fsn banned part', 'engine', 1000, 'USD', 'draft');
  for i in 1..12 loop
    insert into public.listings(seller_id, title, category, price_cents, currency, status) values
      (bulk, 'Fsn bulk ' || lpad(i::text, 2, '0'), 'engine', 1000, 'USD', 'draft') returning id into v_id;
    v_bulk := v_bulk || v_id;
  end loop;
  update public.listings set status = 'active'
   where seller_id = any(cast_ids) and title like 'Fsn %' and title not in ('Fsn draft', 'Fsn in flight');

  -- From here the triggers are off where the guard has to write what they
  -- own: a part's first publication, follows across a block, a self-follow
  -- and a car follow.
  perform set_config('session_replication_role', 'replica', true);

  insert into public.follows(follower_id, target_type, target_id, created_at)
  select f, 'profile', kaito, now() - interval '1 day'
    from unnest(array[fan, fan2, muted, blocker, blockee, gone]) as f;
  insert into public.follows(follower_id, target_type, target_id, created_at) values
    (fan, 'profile', mari, now() - interval '1 day'),
    (fan, 'profile', bulk, now() - interval '1 day'),
    (fan, 'profile', banned, now() - interval '1 day'),
    -- Followed after the parts went on sale.
    (late, 'profile', kaito, now()),
    -- A car follow whose target happens to be the seller's id.
    (carfan, 'car', kaito, now() - interval '1 day'),
    -- Their own parts.
    (kaito, 'profile', kaito, now() - interval '1 day');
  insert into public.member_blocks(blocker_id, blocked_id) values (blocker, kaito), (kaito, blockee);

  -- Round 1 moved to transactions v_base+1 .. v_base+10, an hour ago.
  update public.listings set published_at = v_then, published_xact = v_base + 1 where id = k1;
  update public.listings set published_at = v_then + interval '1 minute', published_xact = v_base + 2 where id = k2;
  update public.listings set published_at = v_then + interval '2 minutes', published_xact = v_base + 2 where id = k3;
  update public.listings set published_at = v_then, published_xact = v_base + 3, status = replace(title, 'Fsn ', '')
   where seller_id = kaito and title in ('Fsn sold', 'Fsn reserved', 'Fsn paused');
  update public.listings set published_at = v_then, published_xact = v_base + 4 where seller_id = banned;
  update public.listings set published_at = v_then, published_xact = v_base + 5 where id = m1;
  update public.listings l set published_at = v_then + b.ord * interval '1 minute', published_xact = v_base + 10
    from unnest(v_bulk) with ordinality as b(id, ord) where l.id = b.id;
  perform set_config('session_replication_role', 'origin', true);

  -- I. The first run ever. Round 1's parts are all waiting, below "now".
  delete from private.followed_seller_notice_cursor where one_row;
  v_out := public.deliver_followed_seller_notices();
  select count(*) into v_count from public.notifications n where n.user_id = any(cast_ids) and n.kind = 'followed_seller_listing';
  if v_count <> 0 or (v_out->>'notified')::int <> 0 then
    raise exception 'FAIL I1: the first run announced parts listed before it (% notices, job said %)', v_count, v_out;
  end if;
  select c.checked_xact into v_marker from private.followed_seller_notice_cursor c;
  -- The oldest open transaction: this one, unless another was open when the
  -- guard started.
  if v_marker is null or v_marker < v_xmin or v_marker > v_mine then
    raise exception 'FAIL I2: the first run left the marker at %, expected the oldest open transaction (% to %)', v_marker, v_xmin, v_mine;
  end if;

  -- From here the marker is put back below round 1, as if the job had last
  -- run before those parts were listed.
  update private.followed_seller_notice_cursor set checked_xact = v_base where one_row;

  -- H. Whose function it is, before anything runs.
  if has_function_privilege('anon', 'public.deliver_followed_seller_notices(integer)', 'execute')
     or has_function_privilege('authenticated', 'public.deliver_followed_seller_notices(integer)', 'execute') then
    raise exception 'FAIL H1: a visitor or a member can run the followed-seller notice job';
  end if;
  if not has_function_privilege('service_role', 'public.deliver_followed_seller_notices(integer)', 'execute') then
    raise exception 'FAIL H2: the server cannot run the followed-seller notice job';
  end if;
  if not exists (
    select 1 from pg_proc p
     where p.oid = 'public.deliver_followed_seller_notices(integer)'::regprocedure
       and p.prosecdef
       and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')
  ) then
    raise exception 'FAIL H3: the job does not run as its owner with a pinned search_path';
  end if;
  if exists (
    select 1 from unnest(array['anon', 'authenticated', 'service_role']) as r(name),
                  unnest(array['select', 'insert', 'update', 'delete', 'truncate']) as p(priv)
     where has_table_privilege(r.name, 'private.followed_seller_notice_cursor', p.priv)
  ) then
    raise exception 'FAIL H4: a role other than the owner can touch the marker';
  end if;
  v_refused := false;
  begin
    insert into private.followed_seller_notice_cursor (one_row, checked_xact) values (false, 1);
  exception when check_violation then v_refused := true;
  end;
  if not v_refused or (select count(*) from private.followed_seller_notice_cursor) <> 1 then
    raise exception 'FAIL H5: the marker can hold more than one row';
  end if;
  v_refused := false;
  begin
    set local role authenticated;
    perform public.deliver_followed_seller_notices();
  exception when insufficient_privilege then v_refused := true;
  end;
  reset role;
  if not v_refused then
    raise exception 'FAIL H6: a member''s call to the job was not refused';
  end if;
  if private.notification_member_text('followed_seller_listing') is distinct from 'actor' then
    raise exception 'FAIL H7: the kind is not classified as carrying the seller''s words';
  end if;

  -- A. One run, called as the server calls it.
  set local role service_role;
  v_out := public.deliver_followed_seller_notices();
  reset role;

  select count(*) into v_count from public.notifications n where n.user_id = any(cast_ids) and n.kind = 'followed_seller_listing';
  if v_count <> 4 or (v_out->>'notified')::int <> 4 then
    raise exception 'FAIL A1: expected 4 notices (fan: three sellers; fan2: one), got % and the job said %', v_count, v_out;
  end if;
  if (v_out->>'parts')::int < 17 or (v_out->>'more')::boolean then
    raise exception 'FAIL A2: the job read % parts and said more=%, expected at least 17 and no more', v_out->>'parts', v_out->>'more';
  end if;

  select * into v_row from public.notifications n where n.user_id = fan and n.actor_id = kaito;
  if v_row.title is distinct from 'Kaito listed 3 new parts'
     or v_row.body is distinct from 'Fsn · manifold · Fsn bucket seat · Fsn coilovers'
     or v_row.href is distinct from '/u/fsn_kaito?view=parts'
     or v_row.section is distinct from 'marketplace'
     or v_row.target_id is distinct from kaito
     or v_row.read_at is not null then
    raise exception 'FAIL A3: several parts: title %, body %, href %, section %, target %', v_row.title, v_row.body, v_row.href, v_row.section, v_row.target_id;
  end if;
  if v_row.listing_refs is distinct from jsonb_build_array(
       jsonb_build_object('id', k3, 'seller_id', kaito, 'title', 'Fsn · manifold'),
       jsonb_build_object('id', k2, 'seller_id', kaito, 'title', 'Fsn bucket seat'),
       jsonb_build_object('id', k1, 'seller_id', kaito, 'title', 'Fsn coilovers')) then
    raise exception 'FAIL A4: the record of the parts named is %', v_row.listing_refs;
  end if;

  select * into v_row from public.notifications n where n.user_id = fan and n.actor_id = mari;
  if v_row.title is distinct from '@fsn_mari listed a new part: Fsn intake'
     or v_row.body is not null
     or v_row.href is distinct from '/listings/' || m1
     or v_row.target_id is distinct from m1
     or v_row.listing_refs is distinct from jsonb_build_array(jsonb_build_object('id', m1, 'seller_id', mari, 'title', 'Fsn intake')) then
    raise exception 'FAIL A5: one part: title %, body %, href %, target %, record %', v_row.title, v_row.body, v_row.href, v_row.target_id, v_row.listing_refs;
  end if;

  select * into v_row from public.notifications n where n.user_id = fan and n.actor_id = bulk;
  if v_row.title is distinct from 'Bulk listed 12 new parts'
     or v_row.body is distinct from 'Fsn bulk 12 · Fsn bulk 11 · Fsn bulk 10'
     or v_row.href is distinct from '/u/fsn_bulk?view=parts' then
    raise exception 'FAIL A6: twelve parts: title %, body %, href %', v_row.title, v_row.body, v_row.href;
  end if;
  if jsonb_array_length(v_row.listing_refs) <> 10
     or v_row.listing_refs->0->>'id' is distinct from v_bulk[12]::text
     or v_row.listing_refs->9->>'id' is distinct from v_bulk[3]::text then
    raise exception 'FAIL A7: twelve parts keep the newest ten in the record, newest first; got %', v_row.listing_refs;
  end if;

  -- B. Nobody else.
  if not exists (select 1 from public.notifications n where n.user_id = fan2 and n.actor_id = kaito and n.title = 'Kaito listed 3 new parts') then
    raise exception 'FAIL B1: a member with a different switch off was not told';
  end if;
  for v_row in
    select c.who, c.label from (values
      (kaito, 'the seller, about their own parts'), (muted, 'a member with the switch off'),
      (blocker, 'a member who blocked the seller'), (blockee, 'a member the seller blocked'),
      (gone, 'a suspended member'), (late, 'a member who followed after the parts went on sale'),
      (carfan, 'a member who follows a car')) as c(who, label)
     where exists (select 1 from public.notifications n where n.user_id = c.who and n.kind = 'followed_seller_listing')
  loop
    raise exception 'FAIL B2: % was told', v_row.label;
  end loop;
  if exists (select 1 from public.notifications n where n.kind = 'followed_seller_listing' and n.actor_id = banned) then
    raise exception 'FAIL B3: a suspended seller''s part was announced';
  end if;
  if exists (
    select 1 from public.notifications n, jsonb_array_elements(n.listing_refs) r
     where n.kind = 'followed_seller_listing' and n.user_id = any(cast_ids)
       and r->>'title' in ('Fsn sold', 'Fsn reserved', 'Fsn paused', 'Fsn draft', 'Fsn in flight')
  ) then
    raise exception 'FAIL B4: a part that is not for sale, or whose transaction is still open, was announced';
  end if;

  -- C. The marker stops at or below the part still in flight.
  select c.checked_xact into v_marker from private.followed_seller_notice_cursor c;
  if v_marker > v_mine or v_marker <= v_base + 10 then
    raise exception 'FAIL C1: the marker is at %, expected above % and at or below this transaction (%)', v_marker, v_base + 10, v_mine;
  end if;

  -- D. Nothing new: nothing written. Then the marker put just above round 1:
  --    the parts below it are not read again.
  v_out := public.deliver_followed_seller_notices();
  select count(*) into v_count from public.notifications n where n.user_id = any(cast_ids) and n.kind = 'followed_seller_listing';
  if v_count <> 4 or (v_out->>'notified')::int <> 0 then
    raise exception 'FAIL D1: a second run with nothing new wrote notices (% in all, job said %)', v_count, v_out;
  end if;
  update private.followed_seller_notice_cursor set checked_xact = v_base + 50 where one_row;
  v_out := public.deliver_followed_seller_notices();
  select count(*) into v_count from public.notifications n where n.user_id = any(cast_ids) and n.kind = 'followed_seller_listing';
  if v_count <> 4 or (v_out->>'notified')::int <> 0 then
    raise exception 'FAIL D2: parts below the marker were announced again (% in all, job said %)', v_count, v_out;
  end if;

  -- E. An edit, a pause and a relist keep the first publication.
  select l.published_at, l.published_xact into v_at, v_xact from public.listings l where l.id = k1;
  update public.listings set title = 'Fsn coilovers, now cheaper', price_cents = 80000 where id = k1;
  update public.listings set status = 'paused' where id = k1;
  update public.listings set status = 'active' where id = k1;
  if (select (l.published_at, l.published_xact) is distinct from (v_at, v_xact) from public.listings l where l.id = k1)
     or v_xact <> v_base + 1 then
    raise exception 'FAIL E1: an edit or a relist moved the part''s first publication, so it would be announced again';
  end if;
  v_out := public.deliver_followed_seller_notices();
  select count(*) into v_count from public.notifications n where n.user_id = any(cast_ids) and n.kind = 'followed_seller_listing';
  if v_count <> 4 then
    raise exception 'FAIL E2: an edited and relisted part was announced again';
  end if;

  -- F. A bounded run. Transactions +201, +202 (Kaito), +203 (Mari and Bulk), +204 (Bulk).
  insert into public.listings(seller_id, title, category, price_cents, currency, status) values
    (kaito, 'Fsn F one', 'engine', 1000, 'USD', 'draft'), (kaito, 'Fsn F two', 'engine', 1000, 'USD', 'draft'),
    (mari, 'Fsn F three', 'engine', 1000, 'USD', 'draft'), (bulk, 'Fsn F four', 'engine', 1000, 'USD', 'draft'),
    (bulk, 'Fsn F five', 'engine', 1000, 'USD', 'draft');
  update public.listings set status = 'active' where seller_id = any(cast_ids) and title like 'Fsn F %';
  perform set_config('session_replication_role', 'replica', true);
  update public.listings l set published_at = v_then, published_xact = v_base + f.x
    from (values ('Fsn F one', 201), ('Fsn F two', 202), ('Fsn F three', 203), ('Fsn F four', 203), ('Fsn F five', 204)) as f(title, x)
   where l.seller_id = any(cast_ids) and l.title = f.title;
  perform set_config('session_replication_role', 'origin', true);
  update private.followed_seller_notice_cursor set checked_xact = v_base + 200 where one_row;

  v_out := public.deliver_followed_seller_notices(2);
  select c.checked_xact into v_marker from private.followed_seller_notice_cursor c;
  if v_marker <> v_base + 203 or not (v_out->>'more')::boolean or (v_out->>'parts')::int <> 2
     or (select count(*) from public.notifications n where n.user_id = fan and n.title = 'Kaito listed 2 new parts') <> 1 then
    raise exception 'FAIL F1: a run of at most two parts read % and left the marker at % (expected two parts, marker %)', v_out, v_marker, v_base + 203;
  end if;
  v_out := public.deliver_followed_seller_notices(2);
  select c.checked_xact into v_marker from private.followed_seller_notice_cursor c;
  if v_marker <> v_base + 204 or not (v_out->>'more')::boolean
     or (select count(*) from public.notifications n where n.user_id = fan and n.title in ('@fsn_mari listed a new part: Fsn F three', 'Bulk listed a new part: Fsn F four')) <> 2 then
    raise exception 'FAIL F2: the second bounded run read % and left the marker at %', v_out, v_marker;
  end if;
  v_out := public.deliver_followed_seller_notices(2);
  if (v_out->>'more')::boolean
     or (select count(*) from public.notifications n where n.user_id = fan and n.title = 'Bulk listed a new part: Fsn F five') <> 1 then
    raise exception 'FAIL F3: the last bounded run read % and did not finish', v_out;
  end if;
  -- Each of the five announced once to fan across the three runs.
  select count(*) into v_count from public.notifications n, jsonb_array_elements(n.listing_refs) r
   where n.user_id = fan and r->>'title' like 'Fsn F %';
  if v_count <> 5 then
    raise exception 'FAIL F4: five parts over three bounded runs were named % times', v_count;
  end if;

  -- One transaction with more parts than the bound, some way above the marker:
  -- the first run stops in front of it, the second reads it whole.
  insert into public.listings(seller_id, title, category, price_cents, currency, status)
  select kaito, 'Fsn G ' || i, 'engine', 1000, 'USD', 'draft' from generate_series(1, 3) as i;
  update public.listings set status = 'active' where seller_id = kaito and title like 'Fsn G %';
  perform set_config('session_replication_role', 'replica', true);
  update public.listings set published_at = v_then + right(title, 1)::int * interval '1 minute', published_xact = v_base + 405
   where seller_id = kaito and title like 'Fsn G %';
  perform set_config('session_replication_role', 'origin', true);
  update private.followed_seller_notice_cursor set checked_xact = v_base + 400 where one_row;
  v_out := public.deliver_followed_seller_notices(2);
  select c.checked_xact into v_marker from private.followed_seller_notice_cursor c;
  if v_marker <> v_base + 405 or (v_out->>'notified')::int <> 0 or not (v_out->>'more')::boolean then
    raise exception 'FAIL F5: in front of a transaction larger than the bound the run read % and left the marker at %', v_out, v_marker;
  end if;
  v_out := public.deliver_followed_seller_notices(2);
  select c.checked_xact into v_marker from private.followed_seller_notice_cursor c;
  if v_marker <> v_base + 406
     or (select count(*) from public.notifications n where n.user_id = fan and n.title = 'Kaito listed 3 new parts' and n.body like 'Fsn G 3 · %') <> 1 then
    raise exception 'FAIL F6: a transaction larger than the bound was not read whole (job said %, marker %)', v_out, v_marker;
  end if;

  -- G. The seller leaves. First one more notice of theirs, for a single part:
  --    it links to the part, not to their store.
  insert into public.listings(seller_id, title, category, price_cents, currency, status)
  values (kaito, 'Fsn H last', 'engine', 1000, 'USD', 'draft') returning id into v_id;
  update public.listings set status = 'active' where id = v_id;
  perform set_config('session_replication_role', 'replica', true);
  update public.listings set published_at = v_then, published_xact = v_base + 500 where id = v_id;
  perform set_config('session_replication_role', 'origin', true);
  update private.followed_seller_notice_cursor set checked_xact = v_base + 500 where one_row;
  v_out := public.deliver_followed_seller_notices();
  if (select count(*) from public.notifications n
       where n.user_id in (fan, fan2) and n.title = 'Kaito listed a new part: Fsn H last' and n.href = '/listings/' || v_id) <> 2 then
    raise exception 'FAIL G0: a single new part was not announced with a link to it (job said %)', v_out;
  end if;

  perform private.scrub_member_notices(kaito, 'fsn_kaito');
  if exists (
    select 1 from public.notifications n
     where n.user_id = any(cast_ids) and n.kind = 'followed_seller_listing'
       and (n.title like '%Kaito%' or n.body like '%Fsn%' and n.title like left_drvn || '%'
            or n.listing_refs @> jsonb_build_array(jsonb_build_object('seller_id', kaito::text)))
  ) then
    raise exception 'FAIL G1: a notice still names a seller who left, their titles or their id';
  end if;
  select count(*) into v_count from public.notifications n
   where n.user_id in (fan, fan2) and n.kind = 'followed_seller_listing'
     and n.title = left_drvn || ' listed new parts' and n.href is null and n.actor_id is null
     and (n.body is null or n.body = '(removed)');
  -- fan: round 1, F one and two, G, H; fan2: the same four.
  if v_count <> 8 then
    raise exception 'FAIL G2: expected eight reworded notices with no link after the seller left, found %', v_count;
  end if;
  if not exists (select 1 from public.notifications n where n.user_id = fan and n.actor_id = mari and n.title = '@fsn_mari listed a new part: Fsn intake' and n.href = '/listings/' || m1) then
    raise exception 'FAIL G3: another seller''s notice was changed when Kaito left';
  end if;

  raise notice 'all followed-seller notice checks passed';
end $$;

rollback;
