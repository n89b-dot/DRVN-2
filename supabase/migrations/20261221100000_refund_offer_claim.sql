-- 20261221100000: accepting a refund offer claims it and reserves its refund
-- in one locked step; a claimed offer can't be replaced; a claim whose refund
-- never started is started again.
--
-- acceptRefund (src/features/commerce/dispute-actions.ts) claimed an offer by
-- clearing its time, then reserved the refund in a second request. Between
-- the two the seller could make a new offer and the buyer accept that too:
-- both refunds went ahead. And a request that stopped between the two left a
-- claim with no refund, which the day-10 sweep only reported.
--
-- public.claim_refund_offer locks the order and, in one transaction, checks
-- the offer the buyer saw (its time and amount) still stands for this buyer,
-- is not expired, and no other refund is on its way; reserves the refund
-- under the offer's request key; and only then claims it. Accepting again
-- adopts the same refund. public.resume_claimed_refund_offer starts a claim's
-- refund again when none is on its way and nothing has moved for a while,
-- under the same request key (the claim's last one, or one made for it).
-- public.guard_order_dispute now refuses to replace a claimed offer: a new
-- amount, or the offer standing again while its refund is on its way.
-- public.claimed_refund_offers_due lists the claims the worker should start.
-- Adds three functions and restates one trigger function. Changes no row and
-- drops nothing.

create or replace function public.claim_refund_offer(
  p_order uuid,
  p_buyer uuid,
  p_offered_at timestamptz,
  p_cents integer,
  p_request_key text,
  p_reason text,
  p_requested_by text,
  p_actor_role text,
  p_payment_reference text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  o public.orders;
  v_result jsonb;
begin
  if p_order is null or p_buyer is null or p_offered_at is null or p_cents is null
     or p_request_key is null or p_request_key not like 'offer:' || p_order || ':%' then
    raise exception 'Order, buyer, offer and request are required' using errcode = '22023';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found or o.buyer_id is distinct from p_buyer then
    return jsonb_build_object('ok', false, 'ineligible', true, 'code', 'not_yours', 'error', 'That isn''t your order.');
  end if;
  -- Accepting again after an answer that never came adopts the same refund.
  if exists (select 1 from public.refund_operations where request_key = p_request_key and status <> 'failed') then
    return public.begin_request_refund_operation(p_request_key, o.id, p_cents, p_reason, p_requested_by, p_actor_role,
      true, 'refund_accepted', p_payment_reference);
  end if;
  if o.status <> 'disputed' then
    return jsonb_build_object('ok', false, 'ineligible', true, 'code', 'settled', 'error', 'This dispute has already been settled.');
  end if;
  if o.refund_offered_at is null and o.refund_offer_cents is not null then
    return jsonb_build_object('ok', false, 'ineligible', true, 'code', 'claimed', 'error', 'This refund is already being processed.');
  end if;
  if o.refund_offered_at is distinct from p_offered_at or o.refund_offer_cents is distinct from p_cents then
    return jsonb_build_object('ok', false, 'ineligible', true, 'code', 'changed', 'error', 'The seller changed this offer.');
  end if;
  if o.refund_offer_expires_at is null or o.refund_offer_expires_at <= now() then
    return jsonb_build_object('ok', false, 'ineligible', true, 'code', 'expired', 'error', 'This refund offer has expired.');
  end if;
  if private.order_refund_in_flight(o.id) then
    return jsonb_build_object('ok', false, 'waiting', true, 'code', 'waiting',
      'error', 'An earlier refund on this order is still being confirmed with the card provider.');
  end if;
  v_result := public.begin_request_refund_operation(p_request_key, o.id, p_cents, p_reason, p_requested_by, p_actor_role,
    true, 'refund_accepted', p_payment_reference);
  if coalesce((v_result->>'ok')::boolean, false) then
    update public.orders set refund_offered_at = null where id = o.id;
  end if;
  return v_result;
end $$;

comment on function public.claim_refund_offer(uuid, uuid, timestamptz, integer, text, text, text, text, text) is
  'The buyer accepts the refund offer they saw: checked, reserved under its request key and claimed under the order''s lock, in one step (20261221100000).';

revoke all on function public.claim_refund_offer(uuid, uuid, timestamptz, integer, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.claim_refund_offer(uuid, uuid, timestamptz, integer, text, text, text, text, text) to service_role;

create or replace function public.resume_claimed_refund_offer(
  p_order uuid,
  p_reason text,
  p_requested_by text,
  p_actor_role text,
  p_payment_reference text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  o public.orders;
  v_key text;
begin
  if p_order is null then raise exception 'An order is required' using errcode = '22023'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found or o.status <> 'disputed' or o.refund_offered_at is not null or o.refund_offer_cents is null then
    return jsonb_build_object('ok', false, 'ineligible', true, 'error', 'No accepted refund is waiting to start.');
  end if;
  -- Something is on its way, or moved a moment ago (an acceptance finishing,
  -- or a failed refund the buyer's own request is about to offer again).
  if private.order_refund_in_flight(o.id)
     or o.updated_at > now() - interval '2 minutes'
     or exists (select 1 from public.refund_operations op
                 where op.order_id = o.id
                   and greatest(op.created_at, op.updated_at) > now() - interval '10 minutes') then
    return jsonb_build_object('ok', false, 'waiting', true, 'error', 'The accepted refund may still be starting.');
  end if;
  select op.request_key into v_key
    from public.refund_operations op
   where op.order_id = o.id and op.request_key like 'offer:' || o.id || ':%'
   order by op.created_at desc
   limit 1;
  v_key := coalesce(v_key, 'offer:' || o.id || ':claimed');
  return public.begin_request_refund_operation(v_key, o.id, o.refund_offer_cents, p_reason, p_requested_by, p_actor_role,
    true, 'refund_accepted', p_payment_reference);
end $$;

comment on function public.resume_claimed_refund_offer(uuid, text, text, text, text) is
  'Starts again the refund of an accepted (claimed) offer that has none on its way, under the claim''s own request key (20261221100000).';

revoke all on function public.resume_claimed_refund_offer(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.resume_claimed_refund_offer(uuid, text, text, text, text) to service_role;

create or replace function public.claimed_refund_offers_due(p_limit integer default 10)
returns table (order_id uuid)
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select o.id
    from public.orders o
   where o.status = 'disputed'
     and o.refund_offered_at is null
     and o.refund_offer_cents is not null
     and o.updated_at <= now() - interval '2 minutes'
     and not private.order_refund_in_flight(o.id)
     and not exists (select 1 from public.refund_operations op
                      where op.order_id = o.id
                        and greatest(op.created_at, op.updated_at) > now() - interval '10 minutes')
   order by o.updated_at, o.id
   limit least(greatest(coalesce(p_limit, 10), 1), 50);
$$;

comment on function public.claimed_refund_offers_due(integer) is
  'Accepted (claimed) refund offers with no refund on its way and nothing moved for a while: the worker starts each again (resume_claimed_refund_offer) (20261221100000).';

revoke all on function public.claimed_refund_offers_due(integer) from public, anon, authenticated;
grant execute on function public.claimed_refund_offers_due(integer) to service_role;

-- Restated from 20261111130000 with the claimed-offer rule added.
CREATE OR REPLACE FUNCTION public.guard_order_dispute()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  -- Entering a case.
  if new.status = 'disputed' and old.status is distinct from 'disputed' then
    if not (new.stripe_dispute_id is not null and new.stripe_dispute_id is distinct from old.stripe_dispute_id)
       and coalesce(current_setting('drvn.dispute_reopen', true), '') <> 'admin'
       and exists (
         select 1 from public.order_dispute_history h
          where h.order_id = new.id and h.event = 'resolved' and h.kind = 'in_app'
       ) then
      raise exception 'This order''s dispute was resolved and is final; only DRVN support can reopen it'
        using errcode = '42501';
    end if;
  end if;

  if old.status = 'disputed' and new.status = 'disputed' then
    -- The case's reason, opener and clocks are fixed while it is open.
    if new.disputed_at is distinct from old.disputed_at
       -- (a deleted account's ON DELETE SET NULL may clear the opener)
       or (new.disputed_by is distinct from old.disputed_by and new.disputed_by is not null)
       or new.dispute_category is distinct from old.dispute_category
       or new.dispute_reason is distinct from old.dispute_reason
       or new.dispute_respond_by is distinct from old.dispute_respond_by
       or new.dispute_escalate_until is distinct from old.dispute_escalate_until then
      raise exception 'An open dispute''s reason and clocks cannot change' using errcode = '42501';
    end if;
    -- Accepting an offer claims it (refund_offered_at -> null, amount kept).
    -- An expired offer cannot be claimed, whether or not cleanup has run.
    if old.refund_offered_at is not null and new.refund_offered_at is null
       and new.refund_offer_cents is not null
       and old.refund_offer_expires_at <= now() then
      raise exception 'This refund offer has expired' using errcode = '42501';
    end if;
    -- An accepted (claimed) offer is never replaced: not by a new amount,
    -- and not offered again while its refund is on its way. Settling it
    -- clears both columns; a refund the card provider refused (no longer on
    -- its way) lets the same offer stand again.
    if old.refund_offered_at is null and old.refund_offer_cents is not null
       and new.refund_offer_cents is not null
       and (new.refund_offer_cents is distinct from old.refund_offer_cents
            or (new.refund_offered_at is not null and private.order_refund_in_flight(new.id))) then
      raise exception 'The buyer accepted this refund offer; it can''t be replaced' using errcode = '42501';
    end if;
  end if;
  return new;
end $function$;

