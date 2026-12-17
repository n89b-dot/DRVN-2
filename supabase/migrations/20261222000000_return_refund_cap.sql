-- 20261222000000: a return and a staff refund never add up to more than
-- the order.
--
--   * begin_refund_operation: while a return is under way, staff can't make
--     a partial refund beside it (code 'return'); a full refund is made,
--     measured against what has settled: while any refund on the order is
--     still on its way, a staff refund waits (code 'refunding').
--     What a return asks for at the end (a request from 'return:<id>') is
--     cut to what is left to refund.
--   * settle_refund_operation: a full refund closes any other return under
--     way on the order (cancelled; guard_return_status lets it, under
--     drvn.return_close).
--   * create_protection_return, create_shop_policy_return: a new return's
--     amount is never more than what is left to refund
--     (private.order_refundable_cents); a shop-policy return isn't opened
--     while a refund is on its way, as a protection return already isn't.
-- Adds one function, restates five. Changes no row.

create or replace function private.order_refundable_cents(p_order uuid)
returns integer
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  select greatest(o.total_cents - o.refunded_cents - coalesce((
           select sum(ro.amount_cents) from public.refund_operations ro
            where ro.order_id = o.id
              and ro.status in ('requested', 'provider_pending', 'provider_succeeded',
                                'effects_pending', 'reversal_pending', 'recovery_required')
              and ro.effects_completed_at is null), 0), 0)::integer
    from public.orders o where o.id = p_order;
$$;
revoke all on function private.order_refundable_cents(uuid) from public, anon, authenticated;
comment on function private.order_refundable_cents(uuid) is
  'What is left to refund on the order: its total, less what is refunded and what is on its way (20261222000000).';

CREATE OR REPLACE FUNCTION public.begin_refund_operation(p_order_id uuid, p_amount_cents integer, p_reason text, p_requested_by text, p_actor_role text, p_resolve_dispute boolean, p_dispute_outcome text, p_payment_reference text, p_refund_reference text DEFAULT NULL::text, p_external boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_order     record;
  v_inflight  int;
  v_remaining int;
  v_amount    int;
  v_existing  record;
  v_op        public.refund_operations;
  v_key       text;
  v_failed    int;
begin
  -- Adopt an operation we already hold for this Stripe refund object.
  if p_refund_reference is not null then
    select id, status into v_existing
    from public.refund_operations
    where refund_reference = p_refund_reference;
    if found then
      return jsonb_build_object('ok', true, 'adopted', true,
        'operation_id', v_existing.id, 'status', v_existing.status);
    end if;
  end if;

  select id, total_cents, refunded_cents, currency
    into v_order
    from public.orders where id = p_order_id
    for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Order not found.');
  end if;

  select coalesce(sum(amount_cents), 0) into v_inflight
  from public.refund_operations
  where order_id = p_order_id
    and status in ('requested', 'provider_pending', 'provider_succeeded',
                   'effects_pending', 'reversal_pending', 'recovery_required')
    -- 20261007100200: only what is not yet in refunded_cents.
    and effects_completed_at is null;

  v_remaining := v_order.total_cents - v_order.refunded_cents - v_inflight;
  v_amount := coalesce(p_amount_cents, v_remaining);

  -- External refunds already happened at Stripe: book what's still bookable
  -- rather than refusing (stale webhook views can over-ask harmlessly).
  if p_external then
    v_amount := least(v_amount, v_remaining);
  end if;

  -- 20261222000000: what a return asks for at the end is cut to what is
  -- left to refund.
  if p_requested_by like 'return:%' then
    v_amount := least(v_amount, v_remaining);
  end if;
  -- Staff make no partial refund beside a return under way: its refund
  -- comes through the return. A full refund is made, and closes the return
  -- when it settles (settle_refund_operation).
  -- While a return is active, a staff refund waits for any refund on its
  -- way: what is left is only known once that settles, and a refund still
  -- in flight may yet fail (review five).
  if p_actor_role = 'admin' and v_inflight > 0 and private.order_has_active_return(p_order_id) then
    return jsonb_build_object('ok', false, 'code', 'refunding',
      'error', 'A return is under way on this order and a refund is still being confirmed with the card provider. Wait until it settles, then refund the order in full if needed.');
  end if;
  if p_actor_role = 'admin' and v_amount < v_remaining and private.order_has_active_return(p_order_id) then
    return jsonb_build_object('ok', false, 'code', 'return',
      'error', 'A return is under way on this order, and its refund comes through the return. Staff can refund the order in full instead, which closes the return.');
  end if;

  if v_amount <= 0 or v_remaining <= 0 then
    return jsonb_build_object('ok', false,
      'error', 'Nothing left to refund on this order (settled or in flight).');
  end if;
  if v_amount > v_remaining then
    return jsonb_build_object('ok', false,
      'error', 'Refund exceeds what''s left to refund on this order.');
  end if;

  -- Cumulative-deterministic (settled + reserved + this), so a crash-retry of
  -- the same in-flight operation reuses the key. A NEW operation after a
  -- terminally FAILED one at the same amount would collide (failed ops release
  -- their reservation but keep their key row) — those get a deterministic
  -- retry suffix: Stripe refused the previous request, so the retry is a new
  -- logical attempt and must not replay the refused call's key.
  v_key := 'refund:order:' || p_order_id || ':' || (v_order.refunded_cents + v_inflight + v_amount);
  select count(*) into v_failed
  from public.refund_operations
  where order_id = p_order_id and status = 'failed';
  if v_failed > 0 then
    v_key := v_key || ':r' || v_failed;
  end if;

  insert into public.refund_operations (
    order_id, payment_reference, amount_cents, currency, remaining_before_cents,
    reason, requested_by, actor_role, idempotency_key, refund_reference,
    status, external, resolve_dispute, dispute_outcome, provider_completed_at
  ) values (
    p_order_id, p_payment_reference, v_amount, v_order.currency, v_remaining,
    left(coalesce(p_reason, ''), 500), p_requested_by, p_actor_role,
    v_key,
    p_refund_reference,
    -- External refunds already exist at the provider — they enter the machine
    -- at effects_pending; app-initiated ones start at requested.
    case when p_external then 'effects_pending' else 'requested' end,
    p_external,
    coalesce(p_resolve_dispute, false),
    p_dispute_outcome,
    case when p_external then now() end
  ) returning * into v_op;

  return jsonb_build_object('ok', true, 'adopted', false,
    'operation_id', v_op.id, 'idempotency_key', v_op.idempotency_key,
    'amount_cents', v_op.amount_cents, 'status', v_op.status);
end;
$function$;

CREATE OR REPLACE FUNCTION public.settle_refund_operation(p_operation_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_op        public.refund_operations;
  v_order     record;
  v_payment   record;
  v_before    int;
  v_after     int;
  v_fully     boolean;
  v_transfer  int;   -- seller share of the order (total − fee)
  v_rev_due   int;
  v_fee_after int;
  v_next      text;
  -- 20261005110100
  v_sent      int;
  v_seller    uuid;
  v_cap       int;
  v_shortfall int := 0;
  -- 20261007100000
  v_share_delta int;
  v_reversed  int;
  -- 20261007100400
  v_closed      record;
  -- 20261107130000
  v_exhausted   int;
  v_adjustments int;
  v_net_before  int;
  v_net_after   int;
  -- 20261124180000
  v_lock_order  uuid;
begin
  -- 20261124180000: the order's lock is taken before the operation's, the
  -- order begin_refund_replacement and claim_refund_replacement_provider
  -- already use. This function took the operation first, so a settlement and
  -- a replacement of the same refund each held the lock the other needed.
  -- The operation is read unlocked only to learn its order (which never
  -- changes), and read again under its own lock below.
  select order_id into v_lock_order from public.refund_operations where id = p_operation_id;
  if v_lock_order is not null then
    perform 1 from public.orders where id = v_lock_order for update;
  end if;
  select * into v_op from public.refund_operations
    where id = p_operation_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Operation not found.');
  end if;
  if v_op.status not in ('provider_succeeded', 'effects_pending') then
    return jsonb_build_object('ok', true, 'already', true, 'status', v_op.status,
      'reversal_due_cents', coalesce(v_op.reversal_due_cents, 0),
      'fee_refunded_delta', 0);
  end if;

  select id, status, total_cents, platform_fee_cents, refunded_cents,
         platform_fee_refunded_cents, transfer_reference, pre_dispute_status,
         currency
    into v_order
    from public.orders where id = v_op.order_id
    for update;

  v_before := v_order.refunded_cents;
  v_after  := least(v_before + v_op.amount_cents, v_order.total_cents);
  v_fully  := v_after >= v_order.total_cents;

  -- Seller reversal owed, cumulative-deterministic (matches
  -- reversalShareCents in lib/payments/refunds.ts).
  v_transfer := v_order.total_cents - v_order.platform_fee_cents;
  -- 20261005110100: a transfer can't be reversed by more than was sent. Label
  -- costs and carried-forward charges came off the transfer, so the share can
  -- exceed it; Stripe refused that reversal and it sat in recovery. The
  -- reversal is now capped at the amount sent, and what the cap leaves
  -- unreversed is exactly the charges that transfer had collected — they go
  -- back on the seller's carry-forward balance (seller_carry_entries).
  -- Transfers sent before dispatch amounts were recorded keep the old rule.
  --
  -- 20261007100000: the cap is on what is still reversible — the amount sent
  -- less what earlier refunds of this order already took back — not on the
  -- cumulative refund share. A refund made before the transfer was never
  -- reversed (the transfer was simply sent smaller), so counting its share
  -- against the cap cancelled the reversal of every later refund by that
  -- much: $50 of a $100 order refunded before payout, $50 after, reversed
  -- nothing and left the seller holding $45 of a fully refunded order.
  select ti.dispatch_amount_cents, ti.seller_id into v_sent, v_seller
    from public.transfer_intents ti
   where ti.order_id = v_op.order_id
     and ti.status = 'transferred'
     and ti.transfer_reference is not distinct from v_order.transfer_reference;
  v_cap := least(v_transfer, coalesce(v_sent, v_transfer));
  if v_order.transfer_reference is not null and v_transfer > 0 and v_order.total_cents > 0 then
    v_share_delta := least(v_transfer, round((v_after::numeric * v_transfer) / v_order.total_cents))
                   - least(v_transfer, round((v_before::numeric * v_transfer) / v_order.total_cents));
    if v_sent is null then
      v_rev_due := v_share_delta;
    else
      select coalesce(sum(ro.reversal_due_cents), 0) into v_reversed
        from public.refund_operations ro
       where ro.order_id = v_op.order_id and ro.id <> p_operation_id;
      v_rev_due := least(v_share_delta, greatest(v_cap - v_reversed, 0));
    end if;
    v_shortfall := v_share_delta - v_rev_due;
  else
    v_rev_due := 0;
  end if;

  v_fee_after := least(v_order.platform_fee_cents,
    round((v_after::numeric * v_order.platform_fee_cents) / greatest(v_order.total_cents, 1)));

  update public.orders o
  set refunded_cents = v_after,
      platform_fee_refunded_cents = v_fee_after,
      refunded_at = now(),
      status = case when v_op.purpose = 'late_capture' then o.status when v_fully then 'refunded'
                    when v_op.resolve_dispute and o.status = 'disputed'
                         and o.disputed_at is not distinct from v_op.dispute_opened_at
                      then coalesce(v_order.pre_dispute_status, 'delivered')
                    else o.status end,
      cancelled_at = case when v_fully then now() else o.cancelled_at end,
      cancel_reason = case when v_fully then left(v_op.reason, 500) else o.cancel_reason end,
      dispute_resolved_at = case when v_op.resolve_dispute and o.status = 'disputed'
                         and o.disputed_at is not distinct from v_op.dispute_opened_at
                                 then now() else o.dispute_resolved_at end,
      refund_offer_cents = case when v_op.resolve_dispute and o.status = 'disputed'
                         and o.disputed_at is not distinct from v_op.dispute_opened_at
                                then null else o.refund_offer_cents end,
      refund_offered_at = case when v_op.resolve_dispute and o.status = 'disputed'
                         and o.disputed_at is not distinct from v_op.dispute_opened_at
                               then null else o.refund_offered_at end,
      dispute_outcome = case when v_op.resolve_dispute and o.status = 'disputed'
                         and o.disputed_at is not distinct from v_op.dispute_opened_at
                             then v_op.dispute_outcome else o.dispute_outcome end
  where o.id = v_op.order_id;

  select id, amount_cents, refunded_cents into v_payment
    from public.payments where order_id = v_op.order_id
    limit 1;
  if found then
    update public.payments
    set refunded_cents = coalesce(v_payment.refunded_cents, 0) + v_op.amount_cents,
        status = case when coalesce(v_payment.refunded_cents, 0) + v_op.amount_cents
                           >= v_payment.amount_cents
                      then 'refunded' else 'partially_refunded' end
    where id = v_payment.id;
  end if;

  -- 20261007100400: a payout that was ALREADY cancelled — its label costs had
  -- used up what the earlier refunds left of the seller's share — recorded
  -- what the seller owed at that moment (carry_on_transfer_intent_status,
  -- 'uncollected'). A later refund takes away more of that share, so more of
  -- the same label costs is uncovered; nothing recorded it, because the
  -- intent's status no longer changes and there is no transfer to reverse.
  -- Record the difference, with the same arithmetic as that trigger: the
  -- seller's position on the order (share left after refunds, plus live
  -- adjustments), counted only where it is below zero. Read before the
  -- cancellation below, so a payout this very refund cancels is left to the
  -- trigger, which already sees the new refunded amount.
  select ti.amount_cents, ti.seller_id into v_closed
    from public.transfer_intents ti
   where ti.order_id = v_op.order_id
     and ti.status = 'cancelled'
     and ti.transfer_reference is null;
  if found and v_order.transfer_reference is null
     and v_order.total_cents > 0 and v_closed.amount_cents > 0 then
    perform pg_advisory_xact_lock(hashtextextended('seller-carry-order:' || v_op.order_id::text, 0));
    select coalesce(sum(amount_cents), 0)::int into v_adjustments
      from public.seller_adjustments
     where order_id = v_op.order_id and voided_at is null;
    v_net_before := v_closed.amount_cents
      - least(v_closed.amount_cents, round((v_before::numeric * v_closed.amount_cents) / v_order.total_cents)::int)
      + v_adjustments;
    v_net_after := v_closed.amount_cents
      - least(v_closed.amount_cents, round((v_after::numeric * v_closed.amount_cents) / v_order.total_cents)::int)
      + v_adjustments;
    if least(v_net_after, 0) < least(v_net_before, 0) then
      perform public.record_seller_carry(
        coalesce(v_closed.seller_id, (select o.seller_id from public.orders o where o.id = v_op.order_id)),
        'uncollected', least(v_net_after, 0) - least(v_net_before, 0), v_op.order_id, null,
        'uncollected:' || v_op.order_id::text || ':refund:' || p_operation_id::text);
    end if;
  end if;

  -- 20261222000000: a full refund made beside a return under way closes the
  -- return (not the one this refund is for, which its own completion closes).
  if v_fully and v_op.purpose is distinct from 'late_capture' then
    perform set_config('drvn.return_close', 'order_refunded', true);
    update public.returns r
       set status = 'cancelled'
     where r.order_id = v_op.order_id
       and r.status in ('requested','approved','awaiting_shipment','in_transit','delivered','received','escalated')
       and v_op.requested_by is distinct from 'return:' || r.id;
    perform set_config('drvn.return_close', '', true);
  end if;

  if v_fully then
    -- 20261107130000: only a payout Stripe was never called for is cancelled
    -- outright. One whose call may have happened (a crashed or in-flight
    -- request) could still produce a transfer, and a cancelled row is never
    -- claimed again, so it goes to the worker's reconciliation shelf instead,
    -- due now, with any lease ended (an in-flight owner can then neither
    -- prepare nor overwrite it). The worker records a transfer it finds,
    -- with a 'transfer_after_refund' case for an operator to decide on a
    -- reversal, and cancels the payout itself once its attempt budget has
    -- found none. One whose attempt budget is already spent (the worker's
    -- 8; claim_transfer_intents would never admit it again) stays with the
    -- operator instead: 'failed', its case open, with a note of the refund.
    update public.transfer_intents
    set status = 'cancelled', last_error = 'order fully refunded', updated_at = now()
    where order_id = v_op.order_id
      and status in ('holding', 'ready', 'blocked_unpayable', 'failed', 'processing')
      and not provider_call_may_have_occurred;
    update public.transfer_intents
    set status = 'holding',
        next_attempt_at = now(),
        last_error = 'order fully refunded; reconciling a possible Stripe transfer',
        locked_at = null,
        locked_by = null,
        lease_expires_at = null,
        updated_at = now()
    where order_id = v_op.order_id
      and status in ('holding', 'ready', 'blocked_unpayable', 'failed', 'processing')
      and provider_call_may_have_occurred
      and attempts < 8;
    update public.transfer_intents
    set status = 'failed',
        next_attempt_at = null,
        last_error = left('order fully refunded; ' || coalesce(last_error, ''), 500),
        locked_at = null,
        locked_by = null,
        lease_expires_at = null,
        updated_at = now()
    where order_id = v_op.order_id
      and status in ('holding', 'ready', 'blocked_unpayable', 'failed', 'processing')
      and provider_call_may_have_occurred
      and attempts >= 8
    returning coalesce(dispatch_amount_cents, amount_cents) into v_exhausted;
    if found then
      insert into public.payment_recoveries (order_id, kind, recovery_key, amount_cents, detail)
      values (
        v_op.order_id, 'transfer_unresolved', 'transfer-unresolved:' || v_op.order_id::text, v_exhausted,
        'The order was fully refunded while this seller transfer was unresolved (Stripe may have been called); check Stripe before closing.'
      )
      on conflict (recovery_key) do update
      set detail = left('The order was fully refunded while this seller transfer was unresolved; check Stripe before closing. '
                        || coalesce(public.payment_recoveries.detail, ''), 1000),
          last_seen_at = now(), status = 'open',
          resolved_by = null, resolved_at = null, resolution_note = null;
    end if;
  end if;

  -- 20261005110100
  if v_shortfall > 0 then
    perform public.record_seller_carry(
      v_seller, 'reversal_shortfall', -v_shortfall, v_op.order_id, null,
      'reversal-shortfall:' || p_operation_id::text);
  end if;

  v_next := case when v_rev_due > 0 then 'reversal_pending' else 'completed' end;

  update public.refund_operations
  set status = v_next,
      reversal_due_cents = v_rev_due,
      effects_completed_at = now(),
      reversal_completed_at = case when v_rev_due > 0 then null else now() end,
      updated_at = now()
  where id = p_operation_id;

  return jsonb_build_object('ok', true, 'already', false, 'status', v_next,
    'reversal_due_cents', v_rev_due,
    'transfer_reference', v_order.transfer_reference,
    'fully_refunded', v_fully,
    'refunded_after_cents', v_after,
    'fee_refunded_delta', v_fee_after - v_order.platform_fee_refunded_cents);
end;
$function$;

CREATE OR REPLACE FUNCTION public.guard_return_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
begin
  -- 20261222000000: a full refund of the order closes a return under way.
  if new.status = 'cancelled' and old.status in ('requested','approved','awaiting_shipment','in_transit','delivered','received','escalated')
     and coalesce(current_setting('drvn.return_close', true), '') = 'order_refunded' then
    return new;
  end if;
  if new.status is distinct from old.status then
    if not (
      (old.status = 'requested' and new.status in ('approved', 'rejected', 'cancelled', 'escalated'))
      or (old.status = 'approved' and new.status in ('awaiting_shipment', 'expired', 'cancelled', 'escalated'))
      or (old.status = 'awaiting_shipment' and new.status in ('in_transit', 'expired', 'cancelled', 'escalated'))
      or (old.status = 'in_transit' and new.status in ('delivered', 'escalated'))
      or (old.status = 'delivered' and new.status in ('received', 'escalated'))
      or (old.status = 'received' and new.status in ('completed', 'escalated'))
      or (old.status = 'escalated' and new.status in ('received', 'completed', 'rejected', 'cancelled'))
    ) then
      raise exception 'illegal return transition: % -> %', old.status, new.status
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_protection_return(p_order uuid, p_seller uuid, p_item_ids uuid[] DEFAULT NULL::uuid[], p_ship_days integer DEFAULT 7)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  o public.orders;
  selected_ids uuid[];
  selected_count integer;
  entitlement integer;
  existing_return uuid;
  new_return uuid;
  stamped_at timestamptz:=now();
begin
  if p_order is null or p_seller is null or p_ship_days is null or p_ship_days<1 or p_ship_days>30 then
    raise exception 'Invalid protection return request';
  end if;
  select * into strict o from public.orders where id=p_order for update;
  if o.seller_id is distinct from p_seller then raise exception 'Seller authorization required' using errcode='42501'; end if;
  if o.buyer_id is null then raise exception 'Protection return requires a buyer'; end if;

  perform 1 from public.order_items where order_id=o.id order by id for update;
  if coalesce(cardinality(p_item_ids),0)=0 then
    select array_agg(id order by id) into selected_ids from public.order_items where order_id=o.id;
  else
    select array_agg(distinct id order by id) into selected_ids from unnest(p_item_ids) id;
  end if;
  select count(*),coalesce(sum(price_cents+coalesce(shipping_cents,0)),0)
  into selected_count,entitlement from public.order_items
  where order_id=o.id and id=any(selected_ids);
  if coalesce(cardinality(selected_ids),0)=0 or selected_count<>cardinality(selected_ids) then
    raise exception 'Return items do not belong to this order';
  end if;

  select r.id into existing_return
  from public.returns r
  join public.return_items ri on ri.return_id=r.id
  where r.order_id=o.id and r.return_type='protection'
    and r.status in ('requested','approved','awaiting_shipment','in_transit','delivered','received','escalated')
  group by r.id
  having array_agg(ri.order_item_id order by ri.order_item_id)=selected_ids
  order by r.id limit 1;
  if found then
    return jsonb_build_object('ok',true,'return_id',existing_return,'order_id',o.id,'replayed',true);
  end if;
  if o.status<>'disputed' then raise exception 'Protection return requires an open dispute'; end if;
  -- Only a part the buyer received can be sent back: never one that wasn't
  -- dispatched (the order was paid, not shipped, when the case opened), and
  -- never in a case that says it never arrived (20261221120000).
  if o.pre_dispute_status is null or o.pre_dispute_status not in ('shipped','delivered','completed')
     or o.dispute_category='item_not_received' then
    return jsonb_build_object('ok',false,'code','not_sent','order_id',o.id,
      'error','A return needs a part the buyer received.');
  end if;
  -- A refund already on its way (or an accepted offer claimed and not yet
  -- started) is the case's money going back: a return now would be a
  -- second refund (20261221170000).
  if private.order_refund_in_flight(o.id)
     or (o.refund_offered_at is null and o.refund_offer_cents is not null) then
    return jsonb_build_object('ok',false,'code','refunding','order_id',o.id,
      'error','A refund on this order is already on its way.');
  end if;
  -- 20261222000000: never more than is left to refund.
  entitlement:=least(entitlement,private.order_refundable_cents(o.id));
  if entitlement<=0 then
    return jsonb_build_object('ok',false,'code','nothing_left','order_id',o.id,
      'error','Nothing is left to refund on this order.');
  end if;

  delete from public.returns r where r.order_id=o.id and r.return_type='protection'
    and r.status in ('requested','approved','awaiting_shipment')
    and not exists(select 1 from public.return_items ri where ri.return_id=r.id)
    and not exists(select 1 from public.shipments s where s.return_id=r.id)
    and r.refund_operation_id is null;

  insert into public.returns(
    order_id,requested_by,return_type,reason,responsibility,status,
    approved_at,ship_by,refund_amount_cents
  ) values(
    o.id,o.buyer_id,'protection',o.dispute_reason,'seller','awaiting_shipment',
    stamped_at,stamped_at+make_interval(days=>p_ship_days),entitlement
  ) returning id into new_return;
  insert into public.return_items(return_id,order_item_id,reason)
  select new_return,id,o.dispute_reason from public.order_items
  where order_id=o.id and id=any(selected_ids);
  return jsonb_build_object('ok',true,'return_id',new_return,'order_id',o.id,'replayed',false);
end $function$;

CREATE OR REPLACE FUNCTION public.create_shop_policy_return(p_order uuid, p_buyer uuid, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  o public.orders;
  item_ids uuid[];
  item_count integer;
  entitlement integer;
  policy_ok boolean;
  window_min integer;
  window_max integer;
  existing_return uuid;
  new_return uuid;
  saved_reason text:=coalesce(nullif(left(trim(coalesce(p_reason,'')),1000),''),'Preference return within the shop''s window');
begin
  if p_order is null or p_buyer is null then raise exception 'Order and buyer are required'; end if;
  select * into strict o from public.orders where id=p_order for update;
  if o.buyer_id is distinct from p_buyer then raise exception 'Buyer authorization required' using errcode='42501'; end if;
  if o.status not in ('delivered','completed') or o.delivered_at is null then
    raise exception 'Preference returns require delivery';
  end if;
  perform 1 from public.order_items where order_id=o.id order by id for update;
  select array_agg(id order by id),count(*),coalesce(sum(price_cents),0),
    bool_and(coalesce((commercial_snapshot#>>'{commercial,return_policy,returns_accepted}')::boolean,false)),
    min((commercial_snapshot#>>'{commercial,return_policy,window_days}')::integer),
    max((commercial_snapshot#>>'{commercial,return_policy,window_days}')::integer)
  into item_ids,item_count,entitlement,policy_ok,window_min,window_max
  from public.order_items where order_id=o.id;
  if item_count=0 then raise exception 'Order has no returnable items'; end if;
  if not coalesce(policy_ok,false) or window_min is null or window_min<>window_max or window_min not in (14,30,60) then
    raise exception 'Order does not have a consistent shop return policy';
  end if;

  select r.id into existing_return
  from public.returns r join public.return_items ri on ri.return_id=r.id
  where r.order_id=o.id and r.return_type='shop_policy' and r.requested_by=p_buyer
    and r.status in ('requested','approved','awaiting_shipment','in_transit','delivered','received','escalated')
  group by r.id
  having array_agg(ri.order_item_id order by ri.order_item_id)=item_ids
  order by r.id limit 1;
  if found then
    return jsonb_build_object('ok',true,'return_id',existing_return,'order_id',o.id,'replayed',true);
  end if;
  if o.delivered_at+make_interval(days=>window_min)<now() then raise exception 'Shop return window has closed'; end if;
  -- 20261222000000: not while a refund is on its way, and never more than
  -- is left to refund.
  if private.order_refund_in_flight(o.id) then
    return jsonb_build_object('ok',false,'code','refunding','order_id',o.id,
      'error','A refund on this order is already on its way.');
  end if;
  entitlement:=least(entitlement,private.order_refundable_cents(o.id));
  if entitlement<=0 then
    return jsonb_build_object('ok',false,'code','nothing_left','order_id',o.id,
      'error','Nothing is left to refund on this order.');
  end if;

  delete from public.returns r where r.order_id=o.id and r.return_type='shop_policy'
    and r.status in ('requested','approved','awaiting_shipment')
    and not exists(select 1 from public.return_items ri where ri.return_id=r.id)
    and not exists(select 1 from public.shipments s where s.return_id=r.id)
    and r.refund_operation_id is null;

  insert into public.returns(
    order_id,requested_by,return_type,reason,responsibility,status,refund_amount_cents
  ) values(o.id,p_buyer,'shop_policy',saved_reason,'buyer','requested',entitlement)
  returning id into new_return;
  insert into public.return_items(return_id,order_item_id,reason)
  select new_return,id,saved_reason from public.order_items where order_id=o.id;
  return jsonb_build_object('ok',true,'return_id',new_return,'order_id',o.id,'replayed',false);
end $function$;
