-- 20261221090000: the day-10 refund of an unanswered dispute is reserved in
-- one locked step that checks the same dispute is still open and unanswered.
--
-- The sweep (src/lib/payments/dispute-sla.ts) read the overdue disputes, made
-- its checks one by one, and then reserved the whole remaining balance through
-- begin_refund_operation, which locks the order and checks the balance but not
-- the dispute. A dispute closed or resolved in between was refunded all the
-- same. public.begin_dispute_sla_refund locks the order and, in the same step,
-- requires: the order is still disputed; it is the case the sweep read (its
-- disputed_at); it is at least p_after_days old; no refund offer stands or was
-- accepted; it is not a bank chargeback; no return is under way; no refund is
-- on its way; nothing is left unrefunded; and a not-received case has no valid
-- tracking. Only then does it reserve, keyed to the case, so a second pass
-- adopts the same refund. Two private helpers say what "a return under way"
-- and "a refund on its way" mean, for this function and the ones after it.
-- Adds two helpers and one function. Changes no row and drops nothing.

create or replace function private.order_has_active_return(p_order uuid)
returns boolean
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  select exists (
    select 1 from public.returns r
     where r.order_id = p_order
       and r.status in ('requested', 'approved', 'awaiting_shipment', 'in_transit', 'delivered', 'received', 'escalated')
  );
$$;

comment on function private.order_has_active_return(uuid) is
  'A return on this order is under way: the statuses ACTIVE_RETURN_STATUSES lists in src/features/commerce/returns.ts (20261221090000).';

revoke all on function private.order_has_active_return(uuid) from public;

create or replace function private.order_refund_in_flight(p_order uuid, p_except_key text default null)
returns boolean
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  select exists (
    select 1 from public.refund_operations op
     where op.order_id = p_order
       and op.status in ('requested', 'provider_pending', 'provider_succeeded',
                         'effects_pending', 'reversal_pending', 'recovery_required')
       and op.effects_completed_at is null
       and (p_except_key is null or op.request_key is distinct from p_except_key)
  );
$$;

comment on function private.order_refund_in_flight(uuid, text) is
  'A refund on this order is on its way and not yet in refunded_cents (the operations begin_refund_operation counts as in flight), other than the request p_except_key (20261221090000).';

revoke all on function private.order_refund_in_flight(uuid, text) from public;

create or replace function public.begin_dispute_sla_refund(
  p_order uuid,
  p_disputed_at timestamptz,
  p_after_days integer,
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
     or o.stripe_dispute_id is not null
     or o.refunded_cents >= o.total_cents
     or private.order_has_active_return(o.id)
     or private.order_refund_in_flight(o.id)
     or (o.dispute_category = 'item_not_received' and private.order_has_valid_tracking(o.id)) then
    return jsonb_build_object('ok', false, 'ineligible', true,
      'error', 'This dispute is no longer due an automatic refund.');
  end if;
  return public.begin_request_refund_operation(v_key, o.id, null, p_reason, p_requested_by, p_actor_role,
    true, 'auto_refunded', p_payment_reference);
end $$;

comment on function public.begin_dispute_sla_refund(uuid, timestamptz, integer, text, text, text, text) is
  'The day-10 refund of an unanswered dispute: reserved under the order''s lock only while the same case is still open, overdue and unanswered (20261221090000).';

revoke all on function public.begin_dispute_sla_refund(uuid, timestamptz, integer, text, text, text, text) from public, anon, authenticated;
grant execute on function public.begin_dispute_sla_refund(uuid, timestamptz, integer, text, text, text, text) to service_role;
