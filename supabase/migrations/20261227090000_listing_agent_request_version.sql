-- A new listing's agent step belongs to the version its creation wrote, and a
-- refused agent step stays refused (second review, findings 2 and 4).
--
-- 2. A listing was created, its answer was lost, and the seller edited it.
--    The resent form then read the listing's version as it stood, so the
--    agent choice on the old form matched and was applied over the newer
--    edit. The version the creation wrote is now recorded on its request,
--    once, in the same transaction; save_listing_creation returns it, on a
--    replay too, and the agent step requires it.
-- 4. A step the app refused before calling the database (the agent set to
--    Suggest, the agent closed where the app runs) left no record, so the
--    same request sent again later was applied. The app now always calls,
--    and says with p_refuse_only when the agent is closed where it runs. It
--    can only refuse: the database's own step is checked as before.
--
-- Adds one column. Restates complete_listing_creation, claim_listing_creation
-- and save_listing_creation (same signatures, grants kept) and replaces
-- apply_listing_agent_request with one more argument, off by default, so the
-- app as it stands calls it unchanged and there is never a second overload.
-- Changes no row: requests finished before this have no recorded version and
-- none is guessed for them. Migration first, then the app.
-- Guards: supabase/tests/listing_agent_request_guard.sql and
-- supabase/tests/listing_agent_creation_version_guard.sql.

alter table private.listing_creation_requests add column if not exists listing_version timestamptz;
comment on column private.listing_creation_requests.listing_version is
  'The listing''s updated_at as this request''s creation wrote it, recorded once with completed_at. Null on a request finished before 20261227090000: its agent step is refused as stale.';

CREATE OR REPLACE FUNCTION public.complete_listing_creation(p_request uuid, p_payload_hash text, p_listing uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if not exists (
       select 1 from public.profiles p
       where p.id = v_actor and p.suspended_at is null
     ) then
    raise exception 'Account unavailable' using errcode = '42501';
  end if;

  update private.listing_creation_requests r
  set completed_at = coalesce(r.completed_at, now()),
      -- Once, with the completion: never today's version for an old request.
      listing_version = case when r.completed_at is null
                             then (select l.updated_at from public.listings l where l.id = p_listing)
                             else r.listing_version end
  where r.seller_id = v_actor
    and r.request_id = p_request
    and r.payload_hash = p_payload_hash
    and r.listing_id = p_listing
    and exists (
      select 1 from public.listings l
      where l.id = p_listing and l.seller_id = v_actor
    );

  if not found then
    raise exception 'Listing creation request does not match the listing'
      using errcode = '22023';
  end if;
  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION public.claim_listing_creation(p_request uuid, p_payload_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid := auth.uid();
  v_request private.listing_creation_requests%rowtype;
  v_inserted integer;
begin
  if v_actor is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if not exists (
       select 1 from public.profiles p
       where p.id = v_actor and p.suspended_at is null
     )
     or not private.beta_member_eligible(v_actor, 'seller') then
    raise exception 'Selling is unavailable for this account' using errcode = '42501';
  end if;
  if p_request is null or coalesce(p_payload_hash, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid listing creation request' using errcode = '22023';
  end if;

  insert into private.listing_creation_requests(seller_id, request_id, payload_hash)
  values(v_actor, p_request, p_payload_hash)
  on conflict(seller_id, request_id) do nothing;
  get diagnostics v_inserted = row_count;

  select * into strict v_request
  from private.listing_creation_requests
  where seller_id = v_actor and request_id = p_request
  for update;

  -- A claim that never produced a listing was refused or abandoned before
  -- anything committed (the listing and its completion commit together), so
  -- a changed request may take it over: same listing id, new details. Once
  -- the listing exists the request is spent on those details, and a
  -- different payload is still refused, so a completed request replays and
  -- never re-edits. The row lock above waits for any save of this request in
  -- flight, and re-reads it after.
  if v_request.payload_hash <> p_payload_hash then
    if v_request.completed_at is not null
       or exists (select 1 from public.listings l where l.id = v_request.listing_id) then
      raise exception 'Listing request was already used with different details'
        using errcode = '22023';
    end if;
    update private.listing_creation_requests r
    set payload_hash = p_payload_hash
    where r.seller_id = v_actor and r.request_id = p_request;
    v_request.payload_hash := p_payload_hash;
  end if;

  return jsonb_build_object(
    'listing_id', v_request.listing_id,
    'completed', v_request.completed_at is not null,
    'fresh', v_inserted = 1,
    'listing_version', v_request.listing_version
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.save_listing_creation(p_request uuid, p_payload_hash text, p_listing jsonb, p_images jsonb, p_fitments jsonb, p_alt_numbers jsonb, p_mod_item uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_claim jsonb;
  v_id uuid;
  v_existing public.listings%rowtype;
  v_status text;
  v_inserted integer;
begin
  if v_actor is null then raise exception 'Sign in first' using errcode='42501'; end if;
  if jsonb_typeof(p_listing) is distinct from 'object'
     or jsonb_typeof(p_images) is distinct from 'array'
     or jsonb_typeof(p_fitments) is distinct from 'array'
     or jsonb_typeof(p_alt_numbers) is distinct from 'array'
     or jsonb_array_length(p_images) > 12
     or jsonb_array_length(p_fitments) > 10
     or jsonb_array_length(p_alt_numbers) > 5 then
    raise exception 'Invalid listing projection' using errcode='22023';
  end if;
  v_status := p_listing->>'status';
  if v_status not in ('draft','active') then
    raise exception 'Invalid initial listing status' using errcode='22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_actor::text || ':' || p_request::text, 0));
  v_claim := public.claim_listing_creation(p_request,p_payload_hash);
  v_id := (v_claim->>'listing_id')::uuid;
  if (v_claim->>'completed')::boolean then
    return jsonb_build_object('listing_id',v_id,'completed',true,'replayed',true,'listing_version',v_claim->'listing_version');
  end if;

  insert into public.listings(
    id,seller_id,source_car_id,title,description,category,subcategory,condition,
    grade,condition_checklist,price_cents,shipping_cents,shipping_mode,
    weight_oz,length_in,width_in,height_in,show_offer_floor,allows_collection,
    location,compatibility_notes,part_number,status,
    brand,part_miles,part_miles_unit
  ) values (
    v_id,v_actor,nullif(p_listing->>'source_car_id','')::uuid,
    p_listing->>'title',nullif(p_listing->>'description',''),p_listing->>'category',
    nullif(p_listing->>'subcategory',''),nullif(p_listing->>'condition',''),
    nullif(p_listing->>'grade',''),nullif(p_listing->'condition_checklist','null'::jsonb),
    (p_listing->>'price_cents')::integer,(p_listing->>'shipping_cents')::integer,
    p_listing->>'shipping_mode',nullif(p_listing->>'weight_oz','')::numeric,
    nullif(p_listing->>'length_in','')::numeric,nullif(p_listing->>'width_in','')::numeric,
    nullif(p_listing->>'height_in','')::numeric,
    coalesce((p_listing->>'show_offer_floor')::boolean,false),
    (p_listing->>'allows_collection')::boolean,nullif(p_listing->>'location',''),
    nullif(p_listing->>'compatibility_notes',''),nullif(p_listing->>'part_number',''),v_status,
    nullif(btrim(p_listing->>'brand'),''),
    nullif(p_listing->>'part_miles','')::integer,
    nullif(p_listing->>'part_miles_unit','')
  ) on conflict(id) do nothing;
  -- The minimum goes to listing_private_terms through its setter, and only when
  -- this call created the listing; a retry is compared by the check below.
  get diagnostics v_inserted = row_count;
  if v_inserted = 1 then
    perform public.set_listing_offer_floor(v_id, nullif(p_listing->>'offer_floor_cents','')::integer);
  end if;

  select * into strict v_existing from public.listings where id=v_id for update;
  if v_existing.seller_id is distinct from v_actor
     or v_existing.source_car_id is distinct from nullif(p_listing->>'source_car_id','')::uuid
     or v_existing.title is distinct from p_listing->>'title'
     or v_existing.description is distinct from nullif(p_listing->>'description','')
     or v_existing.category is distinct from p_listing->>'category'
     or v_existing.subcategory is distinct from nullif(p_listing->>'subcategory','')
     or v_existing.condition is distinct from nullif(p_listing->>'condition','')
     or v_existing.grade is distinct from nullif(p_listing->>'grade','')
     or v_existing.condition_checklist is distinct from nullif(p_listing->'condition_checklist','null'::jsonb)
     or v_existing.price_cents is distinct from (p_listing->>'price_cents')::integer
     or v_existing.shipping_cents is distinct from (p_listing->>'shipping_cents')::integer
     or v_existing.shipping_mode is distinct from p_listing->>'shipping_mode'
     or v_existing.weight_oz is distinct from nullif(p_listing->>'weight_oz','')::numeric
     or v_existing.length_in is distinct from nullif(p_listing->>'length_in','')::numeric
     or v_existing.width_in is distinct from nullif(p_listing->>'width_in','')::numeric
     or v_existing.height_in is distinct from nullif(p_listing->>'height_in','')::numeric
     or public.my_listing_offer_floor(v_id) is distinct from nullif(p_listing->>'offer_floor_cents','')::integer
     or v_existing.show_offer_floor is distinct from coalesce((p_listing->>'show_offer_floor')::boolean,false)
     or v_existing.allows_collection is distinct from (p_listing->>'allows_collection')::boolean
     or v_existing.location is distinct from nullif(p_listing->>'location','')
     or v_existing.compatibility_notes is distinct from nullif(p_listing->>'compatibility_notes','')
     or v_existing.part_number is distinct from nullif(p_listing->>'part_number','')
     or v_existing.brand is distinct from nullif(btrim(p_listing->>'brand'),'')
     or v_existing.part_miles is distinct from nullif(p_listing->>'part_miles','')::integer
     or v_existing.part_miles_unit is distinct from nullif(p_listing->>'part_miles_unit','')
     or v_existing.status is distinct from v_status then
    raise exception 'Listing changed after this request began; refresh before continuing'
      using errcode='40001';
  end if;

  delete from public.listing_images where listing_id=v_id;
  insert into public.listing_images(listing_id,url,alt,position,width,height)
  select v_id,item->>'url',nullif(item->>'alt',''),ordinality-1,sent.width,sent.height
  from jsonb_array_elements(p_images) with ordinality as image(item,ordinality)
  cross join lateral public.listing_photo_size(item) as sent;

  delete from public.listing_fitments where listing_id=v_id;
  insert into public.listing_fitments(listing_id,make,model,year_start,year_end)
  select v_id,item->>'make',item->>'model',nullif(item->>'year_start','')::integer,
         nullif(item->>'year_end','')::integer
  from jsonb_array_elements(p_fitments) as fitment(item);

  delete from public.listing_part_numbers where listing_id=v_id;
  insert into public.listing_part_numbers(listing_id,number)
  select v_id,value from jsonb_array_elements_text(p_alt_numbers) as number(value);

  if p_mod_item is not null and v_existing.source_car_id is not null then
    update public.mod_items m set linked_listing_id=v_id
    where m.id=p_mod_item and m.car_id=v_existing.source_car_id
      and exists(select 1 from public.cars c where c.id=m.car_id and c.owner_id=v_actor);
    if not found then
      raise exception 'Build line does not belong to this listing source car' using errcode='42501';
    end if;
  end if;

  perform public.complete_listing_creation(p_request,p_payload_hash,v_id);
  -- The version just recorded, read back from the request itself.
  v_claim := public.claim_listing_creation(p_request,p_payload_hash);
  return jsonb_build_object('listing_id',v_id,'completed',true,'replayed',false,'listing_version',v_claim->'listing_version');
end;
$function$;

drop function public.apply_listing_agent_request(uuid, uuid, text, boolean, timestamptz, text, boolean, integer, integer, text, boolean);

CREATE OR REPLACE FUNCTION public.apply_listing_agent_request(p_request uuid, p_listing uuid, p_payload_hash text, p_creation boolean, p_listing_version timestamp with time zone, p_expected_stamp text, p_on boolean, p_minimum_cents integer, p_target_cents integer, p_style text, p_acknowledge_binding boolean, p_refuse_only boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a uuid := auth.uid();
  l public.listings%rowtype;
  m public.agent_mandates%rowtype;
  prior jsonb;
  answer jsonb;
  intent jsonb;
  saved_hash text;
  saved_listing uuid;
  finished timestamptz;
  created_version timestamptz;
  mandate_id uuid;
  mandate_status text;
  failure_code text;
  resume_code text;
begin
  if a is null or public.is_suspended(a) then
    raise exception 'Account unavailable' using errcode = '42501';
  end if;
  if p_request is null or p_listing is null or p_creation is null or p_on is null
     or p_listing_version is null or p_expected_stamp is null or p_acknowledge_binding is null
     or p_refuse_only is null
     or coalesce(p_payload_hash, '') !~ '^[0-9a-f]{64}$'
     or p_style is null or p_style not in ('firm', 'balanced', 'flexible') then
    raise exception 'Invalid request' using errcode = '22023';
  end if;

  intent := jsonb_build_object(
    'on', p_on, 'minimum', p_minimum_cents, 'target', p_target_cents,
    'style', p_style, 'ack', p_acknowledge_binding, 'stamp', p_expected_stamp);

  -- The same request locks the save functions take.
  if p_creation then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(a::text || ':' || p_request::text, 0));
    select r.agent_result, r.payload_hash, r.listing_id, r.completed_at, r.listing_version
      into prior, saved_hash, saved_listing, finished, created_version
      from private.listing_creation_requests r
     where r.seller_id = a and r.request_id = p_request
     for update;
    if not found or finished is null then
      raise exception 'Creation not committed' using errcode = 'P0002';
    end if;
  else
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('listing-edit:' || a::text || ':' || p_request::text, 0));
    select r.agent_result, r.payload_hash, r.listing_id
      into prior, saved_hash, saved_listing
      from private.listing_edit_requests r
     where r.seller_id = a and r.request_id = p_request
     for update;
    if not found then
      raise exception 'Edit not committed' using errcode = 'P0002';
    end if;
  end if;

  if saved_hash is distinct from p_payload_hash or saved_listing is distinct from p_listing then
    raise exception 'Request does not match' using errcode = '22023';
  end if;

  select * into l from public.listings where id = p_listing and seller_id = a for update;
  if not found then
    raise exception 'Listing not found' using errcode = 'P0002';
  end if;

  -- The same request again: what it did, never a second write.
  if prior is not null then
    if prior->'intent' is distinct from intent then
      raise exception 'Agent request does not match' using errcode = '22023';
    end if;
    return (prior - 'intent') || jsonb_build_object('replayed', true);
  end if;

  -- Listing, member, mandates: the agent's lock order.
  perform pg_catalog.pg_advisory_xact_lock_shared(public.agent_member_lock_key(a));
  perform 1 from public.agent_mandates
   where owner_id = a and scope = 'seller' and listing_id = p_listing
   order by id for update;

  if p_refuse_only then
    -- The app says the agent is closed where it runs, which the database
    -- can't see. This only ever refuses: it opens nothing the step below
    -- keeps closed, and the refusal is this request's answer from now on.
    answer := jsonb_build_object('ok', false, 'code', 'closed');
  elsif l.updated_at is distinct from p_listing_version
     -- A new listing's step belongs to the version its creation wrote, not
     -- to whichever one the caller read later. Unrecorded is not a match.
     or (p_creation and l.updated_at is distinct from created_version)
     or private.listing_agent_stamp(a, p_listing) is distinct from p_expected_stamp then
    answer := jsonb_build_object('ok', false, 'code', 'stale');
  elsif not exists (select 1 from public.agent_beta_steps s where s.step = 'seller' and s.open) then
    answer := jsonb_build_object('ok', false, 'code', 'closed');
  else
    select * into m from public.agent_mandates
     where owner_id = a and scope = 'seller' and listing_id = p_listing and status in ('active', 'paused');
    begin
      if not p_on then
        if m.id is not null then
          perform public.agent_mandate_set_status(m.id, 'revoked');
        end if;
        answer := jsonb_build_object('ok', true, 'status', 'off', 'changed', m.id is not null);
      else
        if l.status <> 'active' then
          raise exception 'Listing unavailable' using errcode = 'OF007';
        end if;
        if not p_acknowledge_binding then
          raise exception 'Binding acknowledgement required' using errcode = '22023';
        end if;
        mandate_id := public.agent_mandate_set('seller', p_listing, p_minimum_cents, p_target_cents,
                                               null, null, p_style, null, true);
        mandate_status := 'active';
        if m.status = 'paused' then
          begin
            mandate_status := public.agent_mandate_set_status(mandate_id, 'active');
          exception
            when sqlstate '42501' or sqlstate 'AG009' or sqlstate '22023' or sqlstate 'P0002' then
              get stacked diagnostics resume_code = returned_sqlstate;
              mandate_status := 'paused';
          end;
        end if;
        answer := jsonb_build_object(
          'ok', mandate_status = 'active',
          'status', mandate_status,
          'mandate_id', mandate_id,
          'still_paused', mandate_status = 'paused',
          'resume_code', resume_code,
          'changed', true);
      end if;
    exception
      when sqlstate '42501' or sqlstate 'AG009' or sqlstate 'OF004' or sqlstate 'OF007'
        or sqlstate '22023' or sqlstate 'P0002' then
        get stacked diagnostics failure_code = returned_sqlstate;
        answer := jsonb_build_object('ok', false, 'code', failure_code);
    end;
  end if;

  answer := answer || jsonb_build_object('stamp', private.listing_agent_stamp(a, p_listing));

  if p_creation then
    update private.listing_creation_requests set agent_result = answer || jsonb_build_object('intent', intent)
     where seller_id = a and request_id = p_request;
  else
    update private.listing_edit_requests set agent_result = answer || jsonb_build_object('intent', intent)
     where seller_id = a and request_id = p_request;
  end if;

  return answer || jsonb_build_object('replayed', false);
end;
$function$;

revoke all on function public.apply_listing_agent_request(uuid, uuid, text, boolean, timestamptz, text, boolean, integer, integer, text, boolean, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.apply_listing_agent_request(uuid, uuid, text, boolean, timestamptz, text, boolean, integer, integer, text, boolean, boolean)
  to authenticated;
