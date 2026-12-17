-- 20261221210000: a case can't close or reopen while its refund is on its
-- way, and a refund settles only the case it was reserved for.
--
-- A refund for a case could be reserved (the day-10 clock, an accepted offer,
-- staff) and, before the card provider answered, the buyer could close the
-- case or staff resolve it for the seller; the refund then still went out
-- against a decision for the seller. A reopened case could also be closed by
-- an earlier case's refund, since settlement looked only at whether the order
-- was in dispute now.
--
--   * refund_operations.dispute_opened_at: the case (orders.disputed_at) a
--     refund was reserved under, stamped on insert by
--     private.stamp_refund_case. A replacement (begin_refund_replacement,
--     restated) carries its original's case, none included, and is never
--     stamped.
--   * settle_refund_operation closes the case only when it is still that
--     case. Restated from 20261007100400's lineage with that one condition.
--   * private.guard_case_refund_close, on orders: under the order's row lock,
--     a close without a refund (closed_by_buyer, admin_resolved) and an admin
--     reopening are refused while a refund on the order is on its way
--     (private.order_refund_in_flight). It holds for every path: the buyer's
--     close, staff resolving for the seller (both functions), and reopening.
-- Changes no row.

alter table public.refund_operations add column if not exists dispute_opened_at timestamptz;
comment on column public.refund_operations.dispute_opened_at is
  'The case (orders.disputed_at) this refund was reserved under; settlement closes only that case (20261221210000).';

create or replace function private.stamp_refund_case()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  -- A replacement carries its original's case, none included
  -- (begin_refund_replacement): never the case open when it is replaced.
  if new.dispute_opened_at is null and new.replaces_adjustment_id is null then
    select o.disputed_at into new.dispute_opened_at
      from public.orders o where o.id = new.order_id and o.status = 'disputed';
  end if;
  return new;
end $$;
revoke all on function private.stamp_refund_case() from public, anon, authenticated;

drop trigger if exists refund_operations_stamp_case on public.refund_operations;
create trigger refund_operations_stamp_case
  before insert on public.refund_operations
  for each row execute function private.stamp_refund_case();

create or replace function private.guard_case_refund_close()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  if old.status = 'disputed' and new.status <> 'disputed'
     and new.dispute_outcome in ('closed_by_buyer', 'admin_resolved')
     and private.order_refund_in_flight(old.id) then
    raise exception 'A refund for this case is on its way. The case can be closed once it has gone through.'
      using errcode = '55000';
  end if;
  if old.status <> 'disputed' and new.status = 'disputed'
     and coalesce(current_setting('drvn.dispute_reopen', true), '') = 'admin'
     and private.order_refund_in_flight(old.id) then
    raise exception 'A refund on this order is on its way. The case can be reopened once it has gone through.'
      using errcode = '55000';
  end if;
  return new;
end $$;
revoke all on function private.guard_case_refund_close() from public, anon, authenticated;

drop trigger if exists orders_case_refund_close_guard on public.orders;
create trigger orders_case_refund_close_guard
  before update of status on public.orders
  for each row execute function private.guard_case_refund_close();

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

-- Restated from 20261124180000 with one change: the replacement carries the
-- original refund's case (dispute_opened_at), none included.
CREATE OR REPLACE FUNCTION public.begin_refund_replacement(p_recovery uuid, p_actor uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r public.payment_recoveries; a public.refund_lifecycle_adjustments;
 f public.refund_operations; proof public.refund_recredit_proofs;
 o public.orders; previous public.refund_operations; result_id uuid:=gen_random_uuid(); due integer; source text;
begin
 if not exists(select 1 from public.admin_users where user_id=p_actor and role='admin') then raise exception 'Administrator required'; end if;
 select * into strict r from public.payment_recoveries where id=p_recovery;
 -- Serialize all new reservations on this order, including ordinary refunds.
 select * into strict o from public.orders where id=r.order_id for update;
 select * into strict r from public.payment_recoveries where id=p_recovery for update;
 if r.kind<>'refund_late_failure' or r.status<>'open' then raise exception 'Open late-refund case required'; end if;
 select * into strict a from public.refund_lifecycle_adjustments where refund_reference=substring(r.recovery_key from length('refund-late-failure:')+1);
 select * into strict f from public.refund_operations where id=a.refund_operation_id for update;
 select * into strict proof from public.refund_recredit_proofs where adjustment_id=a.id and recovery_id=r.id;
 if f.order_id<>o.id or f.provider_status not in ('failed','canceled') then raise exception 'Failed refund identity required'; end if;
 select * into previous from public.refund_operations where replaces_adjustment_id=a.id order by created_at desc,id desc limit 1;
 if found then
  -- Never issue another refund for an uncertain, settled or late-failed attempt.
  if previous.status<>'failed' or previous.effects_completed_at is not null then return previous.id; end if;
  if previous.provider_status is null or previous.provider_status not in ('failed','canceled') then raise exception 'Reconcile the previous replacement before retrying'; end if;
 end if;
 if exists(select 1 from public.refund_operations where order_id=o.id and id<>f.id and status in
 ('requested','provider_pending','provider_succeeded','effects_pending','reversal_pending','recovery_required')) then
  raise exception 'Finish other refund operations before replacing this refund';
 end if;
 if exists(select 1 from public.payment_recoveries where order_id=o.id and kind='refund_lifecycle_unresolved' and status='open') then raise exception 'Reconcile other provider refund evidence before replacement'; end if;
 if o.refunded_cents+a.refund_amount_cents>o.total_cents then raise exception 'Replacement exceeds the remaining buyer obligation'; end if;
 if proof.amount_cents=0 and (o.transfer_reference is not null or exists(
  select 1 from public.transfer_intents where order_id=o.id and (status<>'cancelled' or provider_call_may_have_occurred or transfer_reference is not null)
 )) then raise exception 'A later or uncertain seller payout requires reconciliation before zero-obligation replacement'; end if;
 source:=case when proof.amount_cents>0 then proof.recredit_transfer_reference else null end;
 due:=case when source is null then 0 else
 least(o.total_cents-o.platform_fee_cents,round((o.refunded_cents+a.refund_amount_cents)::numeric*(o.total_cents-o.platform_fee_cents)/greatest(o.total_cents,1)))
 -least(o.total_cents-o.platform_fee_cents,round(o.refunded_cents::numeric*(o.total_cents-o.platform_fee_cents)/greatest(o.total_cents,1))) end;
 if proof.amount_cents>0 and due<>proof.amount_cents then
  raise exception 'Seller allocation changed; reconcile the partial-refund rounding before replacement';
 end if;
 -- Release only this definitively failed reservation, in the same transaction
 -- that creates its replacement. Keep all original provider evidence intact.
 update public.refund_operations set status='failed',updated_at=now() where id=f.id;
 insert into public.refund_operations(id,order_id,payment_reference,amount_cents,currency,remaining_before_cents,
 reason,requested_by,actor_role,idempotency_key,status,resolve_dispute,dispute_outcome,dispute_opened_at,replaces_adjustment_id,replacement_transfer_reference,created_at)
 values(result_id,o.id,f.payment_reference,a.refund_amount_cents,f.currency,o.total_cents-o.refunded_cents,
 'Admin refund: Replacement for failed refund '||a.refund_reference,'admin:'||p_actor,'admin',
 'refund:replacement:'||result_id,'requested',f.resolve_dispute,f.dispute_outcome,f.dispute_opened_at,a.id,source,clock_timestamp());
 return result_id;
end $function$;

comment on function public.begin_refund_replacement(uuid, uuid) is
  'Replaces a refund that failed late at the provider; the replacement carries the original''s case, none included (20261221210000).';
