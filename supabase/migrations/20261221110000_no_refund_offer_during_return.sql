-- 20261221110000: no refund offer is made or accepted while a return is
-- under way.
--
-- A seller could offer a partial refund while the buyer was sending the part
-- back; the buyer accepted it, and the return then asked for its full amount
-- against what was left, so the buyer who returned the part got only the
-- partial refund. While a return is under way (private.order_has_active_return)
-- its own refund settles the case: public.guard_order_dispute refuses a new
-- offer and the claim of a standing one, and public.claim_refund_offer says
-- so (code 'return') before reserving anything. Restates one function and one
-- trigger function. Changes no row and drops nothing.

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
  -- A return under way settles the case with its own refund.
  if private.order_has_active_return(o.id) then
    return jsonb_build_object('ok', false, 'ineligible', true, 'code', 'return',
      'error', 'A return is under way on this order.');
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
  'The buyer accepts the refund offer they saw: checked, reserved under its request key and claimed under the order''s lock, in one step; never while a return is under way (20261221100000, 20261221110000).';

revoke all on function public.claim_refund_offer(uuid, uuid, timestamptz, integer, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.claim_refund_offer(uuid, uuid, timestamptz, integer, text, text, text, text, text) to service_role;

-- Restated from 20261221100000 with the return rule added.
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
    -- While a return is under way its own refund settles the case: no new
    -- refund offer stands, and none is accepted (claimed).
    if new.refund_offer_cents is not null
       and ((new.refund_offered_at is not null and new.refund_offered_at is distinct from old.refund_offered_at)
            or (old.refund_offered_at is not null and new.refund_offered_at is null))
       and private.order_has_active_return(new.id) then
      raise exception 'A return is under way on this order; refund offers wait until it ends' using errcode = '42501';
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

