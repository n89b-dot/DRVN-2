-- 20261220140000: changing how a listing ships ends its live offers.
--
-- An offer is made against the way the part ships. Opening one is refused on
-- a DRVN Shipping listing, but a seller could switch an existing offer's
-- listing to DRVN Shipping and then accept it, and checkout went ahead with
-- no carrier charge. Now:
--
-- * private.end_offers_on_shipping_change, after an update that changes
--   listings.shipping_mode, ends every open or countered offer on it the way
--   withdraw_listing does (a system round, status withdrawn), with its own
--   reason, shipping_changed, and tells the buyer with the notice an offer
--   DRVN ended carries (offer_listing_withdrawn). It runs under the listing
--   row lock the update holds, and takes the offers after it, the lock order
--   every offer path uses.
-- * public.offer_accept_begin refuses a DRVN Shipping listing itself, under
--   the listing lock offer_move_core takes first.
-- * public.notify_on_offer_response no longer tells the seller "an offer was
--   withdrawn" (the buyer walking away) for an offer DRVN ended because of
--   the seller's own change; withdraw_listing's endings are covered too.
--
-- Changes no row. Widens one check constraint, adds one trigger and its
-- function, restates two functions.

alter table public.offers drop constraint offers_ended_reason_check;
alter table public.offers add constraint offers_ended_reason_check check (
  ended_reason is null
  or (ended_reason in ('listing_withdrawn', 'shipping_changed') and status = 'withdrawn')
);

comment on column public.offers.ended_reason is
  'Why DRVN ended the offer rather than one of its parties. listing_withdrawn: the seller withdrew the listing (N77). shipping_changed: the seller changed how the part ships (20261220140000).';

create or replace function private.end_offers_on_shipping_change()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_offer record;
  v_round uuid;
  v_prior text := coalesce(current_setting('drvn.offer_move', true), '');
begin
  -- The rounds below are this function's; the round trigger stays out.
  perform set_config('drvn.offer_move', 'on', true);
  for v_offer in
    select o.id, o.buyer_id, o.round_count from public.offers o
     where o.listing_id = new.id and o.status in ('open', 'countered')
     order by o.id
     for update
  loop
    insert into public.offer_rounds (offer_id, round_no, listing_id, buyer_id, actor_role, kind, actor_member_id)
    values (v_offer.id, v_offer.round_count + 1, new.id, v_offer.buyer_id, 'system', 'withdraw', null)
    returning id into v_round;
    update public.offers
       set status = 'withdrawn', ended_reason = 'shipping_changed', responded_at = now(),
           round_count = v_offer.round_count + 1, last_round_id = v_round
     where id = v_offer.id;
    perform public.notify(
      v_offer.buyer_id, 'offer_listing_withdrawn', 'marketplace',
      'The seller changed how this part ships',
      'Your offer on "' || new.title || '" has ended. Nothing was charged.',
      '/offers/' || v_offer.id, null
    );
  end loop;
  perform set_config('drvn.offer_move', v_prior, true);
  return null;
end;
$$;

comment on function private.end_offers_on_shipping_change() is
  'After listings.shipping_mode changes, ends the listing''s live offers (withdrawn, shipping_changed) and tells each buyer (20261220140000).';

revoke all on function private.end_offers_on_shipping_change() from public;

create trigger listings_shipping_change_ends_offers
  after update of shipping_mode on public.listings
  for each row
  when (old.shipping_mode is distinct from new.shipping_mode)
  execute function private.end_offers_on_shipping_change();

-- Restated from 20261111130000 with the DRVN Shipping re-check.
CREATE OR REPLACE FUNCTION public.offer_accept_begin(p_offer_id uuid, p_seller_id uuid, p_reservation_window interval DEFAULT '24:00:00'::interval)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_offer record;
  v_listing record;
  v_price int;
  v_fee int;
  v_order_id uuid;
  v_shipping int;
begin
  select o.id, o.listing_id, o.buyer_id, o.amount_cents, o.counter_amount_cents,
         o.status, o.expires_at
  into v_offer
  from public.offers o
  where o.id = p_offer_id
  for update;

  if not found or v_offer.status not in ('open', 'countered') then
    return null;
  end if;

  if v_offer.expires_at is not null and v_offer.expires_at < now() then
    update public.offers
    set status = 'expired', responded_at = now()
    where id = p_offer_id;
    return null;
  end if;

  v_price := coalesce(v_offer.counter_amount_cents, v_offer.amount_cents);

  select l.shipping_cents into v_shipping
  from public.listings l
  where l.id = v_offer.listing_id and l.seller_id = p_seller_id and l.status = 'active';
  -- Re-checked under the listing lock the caller holds (20261220140000):
  -- an offer is never accepted on a part that ships with DRVN Shipping,
  -- whose carrier charge an offer can't carry.
  if found and exists (
    select 1 from public.listings l where l.id = v_offer.listing_id and l.shipping_mode = 'drvn'
  ) then
    raise exception 'Offers are unavailable with rated shipping' using errcode = 'OF007';
  end if;
  if found and not public.charge_cents_in_bounds(v_price::bigint + v_shipping::bigint) then
    raise exception 'An accepted offer must come to between $0.50 and $999,999.99 with shipping'
      using errcode = '22003';
  end if;

  update public.listings l
  set status = 'reserved', reserved_until = now() + p_reservation_window
  where l.id = v_offer.listing_id
    and l.seller_id = p_seller_id
    and l.status = 'active'
  returning l.id, l.title, l.shipping_cents, l.currency
  into v_listing;

  if not found then
    return null;
  end if;

  -- Fee basis is everything the buyer pays before tax: goods + shipping
  -- (0050). An accepted offer cannot dodge the fee through shipping either.
  v_fee := round((v_price + v_listing.shipping_cents) * 1000.0 / 10000.0);

  insert into public.orders (
    buyer_id, seller_id, status,
    subtotal_cents, shipping_cents, platform_fee_cents, total_cents, currency,
    origin_offer_id
  )
  values (
    v_offer.buyer_id, p_seller_id, 'pending',
    v_price, v_listing.shipping_cents, v_fee,
    v_price + v_listing.shipping_cents, v_listing.currency,
    p_offer_id
  )
  returning id into v_order_id;

  insert into public.order_items (order_id, listing_id, title, price_cents, shipping_cents)
  values (v_order_id, v_listing.id, v_listing.title, v_price, v_listing.shipping_cents);

  insert into public.payments (order_id, amount_cents, currency, status, idempotency_key)
  values (
    v_order_id,
    v_price + v_listing.shipping_cents,
    v_listing.currency,
    'pending',
    'offer:' || p_offer_id::text || ':' || v_order_id::text
  );

  update public.offers
  set status = 'accepted', responded_at = now()
  where id = p_offer_id;

  return v_order_id;
end;
$function$;

-- Restated from 20261111130000; the seller-facing withdrawal notice now
-- skips an offer DRVN ended.
CREATE OR REPLACE FUNCTION public.notify_on_offer_response()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_seller uuid;
  v_listing_title text;
  v_order uuid;
  v_agent_counter boolean;
begin
  if new.status = old.status then
    return new;
  end if;

  select l.seller_id, l.title into v_seller, v_listing_title
  from public.listings l where l.id = new.listing_id;

  -- Buyer-facing outcomes. A seller's acceptance is announced by the app,
  -- with the checkout link the buyer needs.
  if new.status in ('declined', 'countered') then
    perform public.notify(
      new.buyer_id, 'offer_' || new.status, 'marketplace',
      case new.status
        when 'declined' then 'Your offer was declined'
        else 'The seller countered your offer'
      end,
      v_listing_title, '/offers/' || new.id, v_seller
    );
  end if;

  -- Seller-facing: the buyer took the seller's counter. When the counter
  -- was the seller's agent's (A3a), it is a deal the agent reached: the
  -- notice opens the offer, where Cancel before checkout lives.
  if new.status = 'accepted' and new.counter_amount_cents is not null then
    select o.id into v_order from public.orders o where o.origin_offer_id = new.id;
    select r.actor_task_id is not null into v_agent_counter
    from public.offer_rounds r
    where r.offer_id = new.id and r.actor_role = 'seller' and r.kind = 'counter'
    order by r.round_no desc limit 1;
    if coalesce(v_agent_counter, false) then
      perform public.notify(
        v_seller, 'offer_agent_deal_reached', 'marketplace',
        'Deal reached: the buyer accepted your agent''s counter', v_listing_title,
        '/offers/' || new.id, new.buyer_id
      );
    else
      perform public.notify(
        v_seller, 'offer_counter_accepted', 'marketplace',
        'Your counter was accepted', v_listing_title,
        coalesce('/orders/' || v_order, '/offers/' || new.id), new.buyer_id
      );
    end if;
  end if;

  -- Seller-facing: the buyer countered back (negotiation v2).
  if new.status = 'open' and old.status = 'countered' then
    perform public.notify(
      v_seller, 'offer_countered_back', 'marketplace',
      'The buyer countered your offer', v_listing_title, '/offers/' || new.id, new.buyer_id
    );
  end if;

  -- Both sides: the turn ran out (20261017160000).
  if new.status = 'expired' then
    perform public.notify(
      new.buyer_id, 'offer_expired', 'marketplace',
      'Your offer expired', v_listing_title, '/offers/' || new.id, null
    );
    perform public.notify(
      v_seller, 'offer_expired', 'marketplace',
      'An offer expired', v_listing_title, '/offers/' || new.id, null
    );
  end if;

  -- Seller-facing: the buyer walked away. An offer DRVN ended for the
  -- seller's own change (ended_reason) is not the buyer walking away.
  if new.status = 'withdrawn' and new.ended_reason is null then
    perform public.notify(
      v_seller, 'offer_withdrawn', 'marketplace',
      'An offer was withdrawn', v_listing_title, '/offers/' || new.id, new.buyer_id
    );
  end if;

  return new;
end;
$function$;
