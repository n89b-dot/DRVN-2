-- Walk-through issue 11: order notices in plain words.
--
-- A checkout that ended before anyone paid told both people "Order payment
-- failed" with the system's reason ("checkout expired after payment
-- cancellation or verified absence"), and told the seller of a sale that
-- never started. A refund's notice quoted the reason it was recorded with
-- ("Protection return received — agreed refund").
--
-- Now:
--   * payment_failed: the seller is told nothing. The buyer is told "Your
--     checkout ended" and that nothing was charged, unless they ended it
--     themselves by starting checkout again (release_cart_checkout).
--   * refunded: plain titles by case (a refund, a card dispute the bank
--     decided, the payout deadline), with no body. A payment taken after its
--     checkout ended is refunded to the buyer without a notice to the
--     seller, who never had that sale.
--   * cancelled: unchanged (the seller's own reason, said to both).
--
-- Restates public.notify_on_order_status (baseline) with only that branch
-- changed. Kinds are unchanged, so the order emails queued from
-- order_refunded and order_cancelled notices are unchanged. Changes no row.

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
    -- ended it themselves by starting their checkout again.
    if coalesce(new.cancel_reason, '') <> 'buyer restarted checkout before paying' then
      perform public.notify(
        new.buyer_id, 'order_payment_failed', 'marketplace',
        'Your checkout ended',
        case when new.cancel_reason = 'checkout expired after payment cancellation or verified absence'
          then 'You didn''t finish paying, so nothing was charged and the part is back on sale.'
          else 'Nothing was charged, and the part is back on sale.' end,
        '/orders/' || new.id, null
      );
    end if;
  elsif new.status = 'refunded' then
    -- The words are DRVN's, by case, never the system reason the refund
    -- was recorded with. No body: the order page and the email say the rest.
    perform public.notify(
      new.buyer_id, 'order_refunded', 'marketplace',
      case
        when coalesce(new.cancel_reason, '') ~ '^Card dispute lost \(' then 'Your bank returned your payment'
        when coalesce(new.cancel_reason, '') ~* 'payouts weren''t set up within' then 'Order cancelled: your refund is on its way'
        else 'Your refund is on its way' end,
      null, '/orders/' || new.id, null
    );
    -- A payment taken after its checkout had ended is returned to the buyer,
    -- but the seller never had that sale.
    if old.status not in ('payment_failed', 'cancelled') then
      perform public.notify(
        new.seller_id, 'order_refunded', 'marketplace',
        case
          when coalesce(new.cancel_reason, '') ~ '^Card dispute lost \(' then 'The buyer''s bank took the payment back'
          when coalesce(new.cancel_reason, '') ~* 'payouts weren''t set up within' then 'Order cancelled: your payouts weren''t set up in time'
          else 'The buyer was refunded' end,
        null, '/orders/' || new.id, null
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

