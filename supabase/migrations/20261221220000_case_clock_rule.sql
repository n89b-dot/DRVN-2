-- 20261221220000: one rule decides whether a clock may refund a case.
--
-- The day-10 clock (begin_dispute_sla_refund) and the shorter not-received
-- clock (not_received_refund_due, its list and begin_not_received_refund's
-- locked reservation) each had their own conditions. The not-received clock
-- did not look at a claimed refund offer or a refund already in flight, and
-- the day-10 clock knew a bank dispute only by the order's stripe_dispute_id,
-- which the hold and the event paths can leave empty.
--
--   * private.order_under_bank_dispute: an unresolved entry in the dispute
--     journal, or a Stripe dispute id on the order that the journal has no
--     entry for yet. One won or closed blocks nothing, though the order
--     keeps its id.
--   * public.dispute_sla_due: the day-10 clock's list, by the same rule.
--   * private.case_clock_may_refund: no claimed offer, no refund in flight,
--     no active return, no bank dispute. Both clocks use it, in their lists
--     and under the order's lock.
--   * Accepting a refund offer (claim_refund_offer) and restarting a claimed
--     one (resume_claimed_refund_offer, and its list claimed_refund_offers_due)
--     wait while a bank dispute is open.
-- Adds three functions, restates five; changes no row.

create or replace function private.order_under_bank_dispute(p_order uuid)
returns boolean
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  select private.order_has_unresolved_chargeback(p_order)
      or exists (select 1 from public.orders o
                  where o.id = p_order and o.stripe_dispute_id is not null
                    and not exists (select 1 from public.stripe_dispute_journal j where j.dispute_id = o.stripe_dispute_id));
$$;
revoke all on function private.order_under_bank_dispute(uuid) from public, anon, authenticated;
comment on function private.order_under_bank_dispute(uuid) is
  'A bank dispute is open on this order: the journal has an unresolved entry for it, or the order carries a Stripe dispute id the journal has no entry for yet. A won or closed one blocks nothing (20261221220000).';

-- The day-10 clock's list: disputed cases opened before the cutoff, with no
-- live offer and no open bank dispute (the same rule). The locked
-- reservation, begin_dispute_sla_refund, checks everything again.
create or replace function public.dispute_sla_due(p_cutoff timestamptz, p_limit integer default 5)
returns table(id uuid, dispute_category text, disputed_at timestamptz, refund_offer_cents integer)
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select o.id, o.dispute_category, o.disputed_at, o.refund_offer_cents
    from public.orders o
   where o.status = 'disputed'
     and o.disputed_at < p_cutoff
     and o.refund_offered_at is null
     and not private.order_under_bank_dispute(o.id)
   order by o.updated_at, o.id
   limit least(greatest(coalesce(p_limit, 5), 1), 50);
$$;
revoke all on function public.dispute_sla_due(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.dispute_sla_due(timestamptz, integer) to service_role;
comment on function public.dispute_sla_due(timestamptz, integer) is
  'The day-10 clock''s candidates: overdue disputed cases with no live offer and no open bank dispute (20261221220000).';

create or replace function private.case_clock_may_refund(p_order uuid)
returns boolean
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  select exists (
    select 1 from public.orders o
     where o.id = p_order
       and not (o.refund_offered_at is null and o.refund_offer_cents is not null)
       and not private.order_refund_in_flight(o.id)
       and not private.order_has_active_return(o.id)
       and not private.order_under_bank_dispute(o.id)
  );
$$;
revoke all on function private.case_clock_may_refund(uuid) from public, anon, authenticated;
comment on function private.case_clock_may_refund(uuid) is
  'The one rule both dispute clocks use: no claimed offer, no refund in flight, no active return, no bank dispute (20261221220000).';

CREATE OR REPLACE FUNCTION private.not_received_refund_due(p_order uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select exists (
    select 1
      from public.orders o
     where o.id = p_order
       and o.status = 'disputed'
       and o.dispute_category = 'item_not_received'
       and o.dispute_escalated_at is not null
       and now() >= coalesce(o.dispute_respond_by, private.add_business_days(o.disputed_at, 3))
       and o.refunded_cents < o.total_cents
       and private.case_clock_may_refund(o.id)
       and not private.order_has_valid_tracking(o.id)
  );
$function$;

CREATE OR REPLACE FUNCTION public.begin_dispute_sla_refund(p_order uuid, p_disputed_at timestamp with time zone, p_after_days integer, p_reason text, p_requested_by text, p_actor_role text, p_payment_reference text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  o public.orders;
  v_key text;
begin
  if p_order is null or p_disputed_at is null or p_after_days is null or p_after_days < 1 then
    raise exception 'Order, case and age are required' using errcode = '22023';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then
    return jsonb_build_object('ok', false, 'ineligible', true, 'error', 'Order not found.');
  end if;
  v_key := 'dispute_sla:' || o.id || ':' || extract(epoch from p_disputed_at)::text;
  -- A pass that already reserved this case's refund adopts it.
  if exists (select 1 from public.refund_operations where request_key = v_key and status <> 'failed') then
    return public.begin_request_refund_operation(v_key, o.id, null, p_reason, p_requested_by, p_actor_role,
      true, 'auto_refunded', p_payment_reference);
  end if;
  if o.status <> 'disputed'
     or o.disputed_at is distinct from p_disputed_at
     or o.disputed_at > now() - make_interval(days => p_after_days)
     or o.refund_offered_at is not null
     or o.refund_offer_cents is not null
     or o.refunded_cents >= o.total_cents
     or not private.case_clock_may_refund(o.id)
     or (o.dispute_category = 'item_not_received' and private.order_has_valid_tracking(o.id)) then
    return jsonb_build_object('ok', false, 'ineligible', true,
      'error', 'This dispute is no longer due an automatic refund.');
  end if;
  return public.begin_request_refund_operation(v_key, o.id, null, p_reason, p_requested_by, p_actor_role,
    true, 'auto_refunded', p_payment_reference);
end $function$;

CREATE OR REPLACE FUNCTION public.claim_refund_offer(p_order uuid, p_buyer uuid, p_offered_at timestamp with time zone, p_cents integer, p_request_key text, p_reason text, p_requested_by text, p_actor_role text, p_payment_reference text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
  -- The bank decides a payment under a bank dispute.
  if private.order_under_bank_dispute(o.id) then
    return jsonb_build_object('ok', false, 'ineligible', true, 'code', 'bank_dispute',
      'error', 'The bank is reviewing a dispute about this payment, so this offer can''t be accepted now.');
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
end $function$;

CREATE OR REPLACE FUNCTION public.resume_claimed_refund_offer(p_order uuid, p_reason text, p_requested_by text, p_actor_role text, p_payment_reference text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  o public.orders;
  v_key text;
begin
  if p_order is null then raise exception 'An order is required' using errcode = '22023'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found or o.status <> 'disputed' or o.refund_offered_at is not null or o.refund_offer_cents is null then
    return jsonb_build_object('ok', false, 'ineligible', true, 'error', 'No accepted refund is waiting to start.');
  end if;
  -- The bank decides a payment under a bank dispute: the claim waits.
  if private.order_under_bank_dispute(o.id) then
    return jsonb_build_object('ok', false, 'ineligible', true,
      'error', 'The bank is reviewing a dispute about this payment.');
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
end $function$;

CREATE OR REPLACE FUNCTION public.claimed_refund_offers_due(p_limit integer DEFAULT 10)
 RETURNS TABLE(order_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select o.id
    from public.orders o
   where o.status = 'disputed'
     and o.refund_offered_at is null
     and o.refund_offer_cents is not null
     and o.updated_at <= now() - interval '2 minutes'
     and not private.order_refund_in_flight(o.id)
     and not private.order_under_bank_dispute(o.id)
     and not exists (select 1 from public.refund_operations op
                      where op.order_id = o.id
                        and greatest(op.created_at, op.updated_at) > now() - interval '10 minutes')
   order by o.updated_at, o.id
   limit least(greatest(coalesce(p_limit, 10), 1), 50);
$function$;
