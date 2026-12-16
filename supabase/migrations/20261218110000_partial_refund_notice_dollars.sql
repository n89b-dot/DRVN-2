-- A partial refund's notices wrote the amount as "15.50 USD". They now write
-- it as "$15.50", the way a new offer's notice does since 20261217100000 and
-- the agent's notices always have. Orders are in dollars only
-- (orders_currency_usd), so the currency code said nothing. Everything else
-- is as it was: who is told, the kinds, titles, sentences after the amount,
-- the link, and every case that returns early (no new refund, a full
-- refund, a refunded or cancelled order, a card dispute the bank decided).
-- Notices already written are left as they are.
--
-- Restated from its newest definition (20261111130000_baseline). The
-- trigger that calls it is not touched, and create or replace keeps its
-- grants (none).

create or replace function private.notify_on_partial_refund()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_amount text;
begin
  if new.refunded_cents <= old.refunded_cents or new.refunded_cents >= new.total_cents
     or new.status in ('refunded', 'cancelled')
     or coalesce(new.cancel_reason, '') like 'Card dispute lost (%' then
    return new;
  end if;
  v_amount := '$' || to_char((new.refunded_cents - old.refunded_cents) / 100.0, 'FM999,999,990.00');
  perform public.notify(new.buyer_id, 'order_partially_refunded', 'marketplace',
    'Part of your order was refunded', v_amount || ' was refunded to the card you paid with.', '/orders/' || new.id, null);
  perform public.notify(new.seller_id, 'order_partially_refunded', 'marketplace',
    'A partial refund was issued on a sale', v_amount || ' was refunded to the buyer.', '/orders/' || new.id, null);
  return new;
end;
$function$;
