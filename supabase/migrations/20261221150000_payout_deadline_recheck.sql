-- 20261221150000: a seller Stripe says is payable keeps their sale.
--
-- The payout deadline pass cancelled a claimed sale from the stored
-- payouts_enabled flag, which an older Stripe account event could have set
-- false after a newer one set it true. The app now stores what Stripe says
-- now on every account.updated, and the pass reads the seller's account from
-- Stripe again before each deadline refund. When Stripe says payouts are on,
-- the pass stores that and calls public.release_payout_deadline_claim, which
-- lets the order go (it can be dispatched again) under the same locks the
-- claim took (profile, listings, order), but only while payouts are on as
-- stored, the claim is unsettled, the order is still paid, and no deadline
-- refund was ever reserved for it. Adds one function. Changes no row.

create or replace function public.release_payout_deadline_claim(p_order uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_seller uuid;
  v_payable boolean;
  v_listing_ids uuid[];
  v_status text;
begin
  select c.seller_id into v_seller
  from private.payout_deadline_cancellations c
  where c.order_id = p_order and c.settled_at is null;
  if not found then
    return jsonb_build_object('released', false, 'reason', 'no_open_claim');
  end if;

  -- Profile, then listings, then order: the claim's own lock order.
  select p.payouts_enabled into v_payable from public.profiles p where p.id = v_seller for share;
  select coalesce(array_agg(oi.listing_id order by oi.listing_id), array[]::uuid[])
    into v_listing_ids
  from public.order_items oi where oi.order_id = p_order and oi.listing_id is not null;
  perform 1 from public.listings where id = any(v_listing_ids) order by id for update;
  select o.status into v_status from public.orders o where o.id = p_order for update;

  if not coalesce(v_payable, false) then
    return jsonb_build_object('released', false, 'reason', 'not_payable');
  end if;
  if v_status is distinct from 'paid' then
    return jsonb_build_object('released', false, 'reason', 'not_paid');
  end if;
  if exists (
    select 1 from public.refund_operations r
    where r.order_id = p_order
      and (r.request_key = 'payout_deadline:' || p_order or r.request_key like 'payout_deadline:' || p_order || ':%')
  ) then
    return jsonb_build_object('released', false, 'reason', 'refund_reserved');
  end if;

  delete from private.payout_deadline_cancellations
  where order_id = p_order and settled_at is null;
  return jsonb_build_object('released', found);
end;
$$;

comment on function public.release_payout_deadline_claim(uuid) is
  'Lets a payout-deadline claim go when Stripe, read again, says the seller is payable: only while payouts are on as stored, the order is paid and no deadline refund was reserved (20261221150000).';

revoke all on function public.release_payout_deadline_claim(uuid) from public, anon, authenticated;
grant execute on function public.release_payout_deadline_claim(uuid) to service_role;
