-- Refund notices from the refund itself, worded by a cause DRVN recorded
-- (review findings 3, 4 and 14).
--
-- 3. A payment taken after its checkout had ended is returned to the buyer,
--    but the order keeps its ended status (settle_refund_operation keeps it
--    on purpose), so the status trigger never fired and the buyer was told
--    nothing. The order now records the cause, `late_capture`, when that
--    refund is reserved; the buyer is told at once that the payment is being
--    returned, and again when it has been. The seller, who never had the
--    sale, is told nothing.
-- 4. A refund's words were picked by matching the order's cancel reason,
--    which is a seller's own text when they cancel. "Card dispute lost (…)"
--    typed by a seller announced a bank dispute that never happened. The
--    words now come from who asked for the refund (refund_operations.
--    requested_by and actor_role, written by DRVN), never from free text.
-- 14. A checkout that ended unpaid promised that everything in it was back
--    on sale, which a suspended seller's part is not. It now says only that
--    the hold was released.
--
-- orders.refund_cause holds the trusted cause, for the order page, the
-- Orders list and the order emails. Money and status are unchanged:
-- settle_refund_operation, purchase_finalize and the provider ledger are
-- not touched. Existing rows are test data: no backfill.

alter table public.orders add column if not exists refund_cause text;

alter table public.orders drop constraint if exists orders_refund_cause_check;
alter table public.orders add constraint orders_refund_cause_check check (
  refund_cause is null or refund_cause in (
    'late_capture', 'card_dispute_lost', 'payout_deadline', 'seller_cancel', 'return', 'other'
  )
);

comment on column public.orders.refund_cause is
  'Why the order was refunded in full, from the refund operation DRVN recorded (never from free text). late_capture is set when that refund is reserved; the others when a full refund settles. Money is read from the amounts, never from this (20261226090000).';

grant select (refund_cause) on public.orders to anon, authenticated;

-- The status trigger, as 20261223150000 left it, with two changes: a checkout
-- that ended unpaid says the hold was released and nothing more, and a
-- refund is no longer announced here (private.record_refund_notice does it,
-- from the refund operation).
create or replace function public.notify_on_order_status() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if new.status = old.status then
    return new;
  end if;

  if new.status = 'disputed' then
    perform public.notify(
      new.seller_id, 'order_disputed', 'marketplace',
      'A buyer opened a dispute',
      coalesce(new.dispute_reason, 'See the order for details'),
      '/orders/' || new.id, new.disputed_by
    );
  elsif old.status = 'disputed' and new.status <> 'refunded' then
    -- Resolved without a full refund: buyer closed it, or a partial refund
    -- was accepted and the order settled back to pre_dispute_status. The
    -- order/payment rows themselves carry whether money moved, so the
    -- notification just points both parties back at the order.
    perform public.notify(
      new.buyer_id, 'dispute_resolved', 'marketplace',
      'Dispute resolved', 'The order is settled', '/orders/' || new.id, null
    );
    perform public.notify(
      new.seller_id, 'dispute_resolved', 'marketplace',
      'Dispute resolved', 'The order is settled', '/orders/' || new.id, null
    );
  elsif new.status = 'paid' then
    perform public.notify(
      new.seller_id, 'order_sold', 'marketplace',
      'You made a sale',
      'Order ' || left(new.id::text, 8) || ' — dispatch when ready',
      '/orders/' || new.id, new.buyer_id
    );
    perform public.notify(
      new.buyer_id, 'order_paid', 'marketplace',
      'Payment confirmed', 'Your order is with the seller',
      '/orders/' || new.id, new.seller_id
    );
  elsif new.status = 'shipped' then
    perform public.notify(
      new.buyer_id, 'order_shipped', 'marketplace',
      'Your part is on its way',
      coalesce(new.carrier || ' · ' || new.tracking_number, 'Dispatched'),
      '/orders/' || new.id, new.seller_id
    );
  elsif new.status = 'delivered' then
    perform public.notify(
      new.seller_id, 'order_delivered', 'marketplace',
      'Delivery confirmed',
      case when current_setting('drvn.delivery_source', true) = 'auto_confirm'
        then 'No problem was reported in time, so the order was marked delivered'
        else 'The buyer marked the order received' end,
      '/orders/' || new.id, new.buyer_id
    );
  elsif new.status = 'payment_failed' then
    -- A checkout that ended before anyone paid. The seller never had a sale,
    -- so is told nothing. The buyer is told in plain words, unless they
    -- ended it themselves by starting their checkout again. Only what the
    -- checkout itself did: it released its hold. Whether a part is on sale
    -- again is not the checkout's to say (a suspended seller's is not), and
    -- a payment can still arrive late (finding 3).
    if coalesce(new.cancel_reason, '') <> 'buyer restarted checkout before paying' then
      perform public.notify(
        new.buyer_id, 'order_payment_failed', 'marketplace',
        'Your checkout ended',
        'The hold was released.',
        '/orders/' || new.id, null
      );
    end if;
  elsif new.status = 'cancelled' then
    perform public.notify(
      new.buyer_id, 'order_cancelled', 'marketplace',
      'Order cancelled',
      new.cancel_reason, '/orders/' || new.id, null
    );
    perform public.notify(
      new.seller_id, 'order_cancelled', 'marketplace',
      'Order cancelled',
      new.cancel_reason, '/orders/' || new.id, null
    );
  end if;

  return new;
end;
$$;

-- A part refund was announced from the order's refunded amount, and skipped
-- a lost card dispute by matching the cancel reason. It is announced from
-- the refund operation now, below.
drop trigger if exists orders_notify_partial_refund on public.orders;
drop function if exists private.notify_on_partial_refund();

create or replace function private.record_refund_notice()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  o public.orders;
  v_cause text;
  v_amount text;
  v_buyer_only boolean;
begin
  -- settle_payment_capture names a late capture's refund right after
  -- reserving it: record the cause, and tell the buyer now that the payment
  -- is being returned (they are told again when it has been). The seller
  -- never had the sale.
  if new.purpose = 'late_capture' and old.purpose is distinct from new.purpose then
    select * into strict o from public.orders where id = new.order_id;
    if o.refund_cause is distinct from 'late_capture' then
      update public.orders set refund_cause = 'late_capture' where id = o.id;
      perform public.notify(
        o.buyer_id, 'order_payment_failed', 'marketplace',
        'Your payment arrived after checkout ended',
        'We''re returning it. You don''t need to pay again.',
        '/orders/' || o.id, null
      );
    end if;
  end if;

  -- The refund event is the operation finishing its effects, once. A
  -- settlement retry finds effects_completed_at already set.
  if old.effects_completed_at is not null or new.effects_completed_at is null then
    return new;
  end if;

  select * into strict o from public.orders where id = new.order_id;

  -- A replacement for a refund the provider failed after it had settled:
  -- the order was already announced as refunded, with its cause. It keeps
  -- both, and nobody is told a second time.
  if new.replaces_adjustment_id is not null then
    return new;
  end if;

  v_buyer_only := new.purpose = 'late_capture' or o.refund_cause is not distinct from 'late_capture';

  -- From who asked for it, as DRVN wrote it (src/lib/payments/refunds.ts,
  -- initiatorLabel), never from the reason text.
  v_cause := case
    when v_buyer_only then 'late_capture'
    when new.actor_role = 'system' and new.requested_by = 'stripe:dispute_lost' and new.external
      then 'card_dispute_lost'
    when new.actor_role = 'system' and new.requested_by = 'scheduler:payout_deadline'
      then 'payout_deadline'
    when new.actor_role = 'seller' and new.requested_by = 'seller:' || o.seller_id::text
      then 'seller_cancel'
    when new.actor_role = 'system' and starts_with(new.requested_by, 'return:')
      then 'return'
    else 'other'
  end;

  -- Part of the order. A bank's decision is not a refund from DRVN, and a
  -- late capture is always returned whole; an order already cancelled was
  -- announced as such.
  if o.refunded_cents < o.total_cents then
    if v_cause = 'card_dispute_lost' or v_buyer_only or o.status = 'cancelled' then
      return new;
    end if;
    v_amount := '$' || to_char(new.amount_cents / 100.0, 'FM999,999,990.00');
    perform public.notify(o.buyer_id, 'order_partially_refunded', 'marketplace',
      'Part of your order was refunded', v_amount || ' was refunded to the card you paid with.', '/orders/' || o.id, null);
    perform public.notify(o.seller_id, 'order_partially_refunded', 'marketplace',
      'A partial refund was issued on a sale', v_amount || ' was refunded to the buyer.', '/orders/' || o.id, null);
    return new;
  end if;

  -- The whole order. No body: the order page and the email say the rest.
  if o.refund_cause is distinct from v_cause then
    update public.orders set refund_cause = v_cause where id = o.id;
  end if;
  perform public.notify(
    o.buyer_id, 'order_refunded', 'marketplace',
    case v_cause
      when 'late_capture' then 'Your payment was refunded'
      when 'card_dispute_lost' then 'Your bank returned your payment'
      when 'payout_deadline' then 'Order cancelled: your refund is on its way'
      else 'Your refund is on its way'
    end,
    null, '/orders/' || o.id, null
  );
  if not v_buyer_only then
    perform public.notify(
      o.seller_id, 'order_refunded', 'marketplace',
      case v_cause
        when 'card_dispute_lost' then 'The buyer''s bank took the payment back'
        when 'payout_deadline' then 'Order cancelled: your payouts weren''t set up in time'
        else 'The buyer was refunded'
      end,
      null, '/orders/' || o.id, null
    );
  end if;
  return new;
end;
$function$;

revoke all on function private.record_refund_notice() from public, anon, authenticated, service_role;

drop trigger if exists refund_operations_record_notice on public.refund_operations;
create trigger refund_operations_record_notice
  after update of purpose, effects_completed_at on public.refund_operations
  for each row execute function private.record_refund_notice();
