-- A listing save's agent change belongs to that save's request (review
-- finding 5). Before this, the listing form saved the listing, then set the
-- seller's agent in a separate call that remembered nothing: a resent publish
-- (a lost answer, a double press, a retry) set the agent again from the old
-- form, so an agent the seller had turned off since came back on and made
-- binding counters again.
--
-- Now:
--   * the agent's result is recorded on the save's own request row, so the
--     same request answers again from the record and never writes twice;
--   * the form carries a stamp of the listing's seller-agent rows as they
--     were when it opened (every mandate, ended ones too), and the agent is
--     changed only if that stamp and the listing's version still hold — so a
--     delayed first attempt can't undo a change made since;
--   * the same request with a different agent choice is refused.
-- The listing save and the agent change stay two transactions: a refused
-- agent change never undoes a saved listing.
--
-- Lock order is the request's own lock (as the save takes it), then the
-- listing, the member, the mandates: the agent's order
-- (docs/decisions/agent-foundations.md, section 4). Floor, mode, binding
-- acknowledgement and task opening stay in agent_mandate_set and
-- agent_mandate_set_status, called as they are.

alter table private.listing_creation_requests add column if not exists agent_result jsonb;
alter table private.listing_edit_requests add column if not exists agent_result jsonb;

comment on column private.listing_creation_requests.agent_result is
  'What this creation request did to the listing''s seller agent, with the choice it was made for (apply_listing_agent_request). Null until the agent step ran.';
comment on column private.listing_edit_requests.agent_result is
  'What this edit request did to the listing''s seller agent, with the choice it was made for (apply_listing_agent_request). Null until the agent step ran.';

-- A comparison stamp, not a credential: who may act is still auth.uid(),
-- ownership and the mandate functions.
create or replace function private.listing_agent_stamp(p_owner uuid, p_listing uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce(
    md5(string_agg(
      m.id::text || ':' || m.version::text || ':' || m.status || ':' || extract(epoch from m.updated_at)::text,
      ',' order by m.id)),
    'none')
  from public.agent_mandates m
  where m.owner_id = p_owner and m.listing_id = p_listing and m.scope = 'seller';
$function$;

revoke all on function private.listing_agent_stamp(uuid, uuid) from public, anon, authenticated, service_role;

-- The listing form's read: the live seller agent on one of the member's own
-- listings, and the stamp to send back with the save.
create or replace function public.listing_agent_snapshot(p_listing uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  a uuid := auth.uid();
  m public.agent_mandates%rowtype;
begin
  if a is null or public.is_suspended(a) then
    raise exception 'Account unavailable' using errcode = '42501';
  end if;
  if not exists (select 1 from public.listings l where l.id = p_listing and l.seller_id = a) then
    raise exception 'Listing not found' using errcode = 'P0002';
  end if;
  select * into m from public.agent_mandates
  where owner_id = a and listing_id = p_listing and scope = 'seller' and status in ('active', 'paused');
  return jsonb_build_object(
    'stamp', private.listing_agent_stamp(a, p_listing),
    'mandate', case when m.id is null then null else jsonb_build_object(
      'id', m.id,
      'status', m.status,
      'version', m.version,
      'target_cents', m.target_cents,
      'style', m.style,
      'binding_acknowledged_at', m.binding_acknowledged_at) end);
end;
$function$;

revoke all on function public.listing_agent_snapshot(uuid) from public, anon, authenticated, service_role;
grant execute on function public.listing_agent_snapshot(uuid) to authenticated;

create or replace function public.apply_listing_agent_request(
  p_request uuid,
  p_listing uuid,
  p_payload_hash text,
  p_creation boolean,
  p_listing_version timestamptz,
  p_expected_stamp text,
  p_on boolean,
  p_minimum_cents integer,
  p_target_cents integer,
  p_style text,
  p_acknowledge_binding boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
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
    select r.agent_result, r.payload_hash, r.listing_id, r.completed_at
      into prior, saved_hash, saved_listing, finished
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

  if l.updated_at is distinct from p_listing_version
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

revoke all on function public.apply_listing_agent_request(uuid, uuid, text, boolean, timestamptz, text, boolean, integer, integer, text, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.apply_listing_agent_request(uuid, uuid, text, boolean, timestamptz, text, boolean, integer, integer, text, boolean)
  to authenticated;

-- The agent audit records a tool only under a name on this list (anything
-- else becomes unknown_tool), and the app's capability list must match it
-- (src/lib/ai/tool-provenance.test.ts, N1075). apply_listing_agent_request is
-- a member capability, never offered to the model; it is named here so an
-- audit row for it is recorded truthfully. Restated as 20261208140000 left it,
-- with that one name added; its grants are unchanged (no role may execute it).
create or replace function public.agent_audit_vocabulary(p_list text)
 returns text[]
 language sql
 immutable
 set search_path to 'public', 'pg_temp'
as $function$
  select case p_list
    when 'tool' then array['search_parts', 'browse_marketplace', 'read_listing_messages', 'read_listing', 'read_my_car', 'read_product',
                           'fitment_evidence', 'price_comparables', 'list_my_cars', 'read_part_link', 'propose_build_change', 'draft_build_list',
                           'find_parts_to_list', 'draft_listing_from_photos', 'move_offer', 'set_agent_limits', 'apply_listing_agent_request',
                           'unknown_tool']
    when 'id_key' then array['listingId', 'carId', 'replacesModId', 'modId', 'modIds', 'offerId', 'proposalId']
    when 'code' then array['not_allowed', 'invalid_input', 'invalid_output', 'failed', 'stopped']
    when 'turn' then array['ok', 'ai_disabled', 'model_error', 'refused', 'incomplete', 'not_allowed', 'spend_cap', 'paused', 'suspended', 'timeout']
  end;
$function$;
