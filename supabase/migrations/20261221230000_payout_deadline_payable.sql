-- 20261221230000: when Stripe says the seller can be paid, the payout
-- deadline cancels nothing.
--
--   * profiles.stripe_account_read_at: when the answer stored for the
--     seller's Stripe account was asked for.
--   * store_connect_account_read: the one write of that answer (the
--     account.updated webhook, the deadline pass's fresh read, the return
--     from onboarding). Only an answer to a strictly newer read replaces the
--     stored one (one asked for at the same moment does not); it returns
--     what is stored.
--   * release_payout_deadline_claim: a deadline refund the card provider
--     refused no longer keeps the claim. It says whether a deadline refund is
--     on its way (refund_in_flight) or made (refund_made).
--   * begin_payout_deadline_refund: under the order's lock, after adopting a
--     deadline refund already in flight, it reserves nothing while the
--     stored flag says the seller can be paid.
-- Adds one column and one function, restates two. Changes no row.

alter table public.profiles add column if not exists stripe_account_read_at timestamptz;
comment on column public.profiles.stripe_account_read_at is
  'When the stored answer about the seller''s Stripe account was asked for; an older answer never overwrites it (20261221230000).';

create or replace function public.store_connect_account_read(
  p_account text,
  p_read_at timestamptz,
  p_payouts_enabled boolean,
  p_details_submitted boolean,
  p_requirements_due boolean
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_applied int;
  v_ours boolean;
  v_payable boolean;
  v_restricted boolean;
  v_sellers uuid[];
begin
  if p_account is null or p_read_at is null then
    raise exception 'An account and the time it was read are required' using errcode = '22023';
  end if;
  update public.profiles
     set payouts_enabled = coalesce(p_payouts_enabled, false),
         payout_details_submitted = coalesce(p_details_submitted, false),
         payout_requirements_due = p_requirements_due,
         stripe_account_read_at = p_read_at
   where stripe_account_id = p_account
     and (stripe_account_read_at is null or stripe_account_read_at < p_read_at);
  get diagnostics v_applied = row_count;
  select count(*) > 0, coalesce(bool_or(payouts_enabled), false), coalesce(bool_or(payout_restricted_at is not null), false),
         coalesce(array_agg(id order by id), array[]::uuid[])
    into v_ours, v_payable, v_restricted, v_sellers
    from public.profiles where stripe_account_id = p_account;
  return jsonb_build_object('ours', v_ours, 'applied', v_applied > 0, 'payouts_enabled', v_payable,
    'restricted', v_restricted, 'seller_ids', to_jsonb(v_sellers));
end $$;
revoke all on function public.store_connect_account_read(text, timestamptz, boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.store_connect_account_read(text, timestamptz, boolean, boolean, boolean) to service_role;
comment on function public.store_connect_account_read(text, timestamptz, boolean, boolean, boolean) is
  'Stores an answer read from Stripe about a connected account unless a newer read is already stored, and returns what is stored (20261221230000).';

CREATE OR REPLACE FUNCTION public.release_payout_deadline_claim(p_order uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
  -- A deadline refund on its way, or made: the cancellation is under way and
  -- goes on. One the card provider refused reserved nothing that stands.
  if exists (
    select 1 from public.refund_operations r
    where r.order_id = p_order
      and (r.request_key = 'payout_deadline:' || p_order or r.request_key like 'payout_deadline:' || p_order || ':%')
      and r.status in ('requested', 'provider_pending', 'provider_succeeded',
                       'effects_pending', 'reversal_pending', 'recovery_required')
      and r.effects_completed_at is null
  ) then
    return jsonb_build_object('released', false, 'reason', 'refund_in_flight');
  end if;
  if exists (
    select 1 from public.refund_operations r
    where r.order_id = p_order
      and (r.request_key = 'payout_deadline:' || p_order or r.request_key like 'payout_deadline:' || p_order || ':%')
      and r.status <> 'failed'
  ) then
    return jsonb_build_object('released', false, 'reason', 'refund_made');
  end if;

  delete from private.payout_deadline_cancellations
  where order_id = p_order and settled_at is null;
  return jsonb_build_object('released', found);
end;
$function$;

CREATE OR REPLACE FUNCTION public.begin_payout_deadline_refund(p_order uuid, p_reason text, p_requested_by text, p_actor_role text, p_dispute_outcome text, p_payment_reference text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  o public.orders;
  v_base text;
  v_key text;
  v_n integer := 0;
  v_remaining integer;
begin
  if p_order is null then raise exception 'Order is required' using errcode = '22023'; end if;
  v_base := 'payout_deadline:' || p_order;

  select * into o from public.orders where id = p_order for update;
  if not found then
    return jsonb_build_object('ok', false, 'ineligible', true, 'error', 'Order not found.');
  end if;
  if not private.payout_deadline_open_claim(p_order) then
    return jsonb_build_object('ok', false, 'ineligible', true,
      'error', 'This order is not being cancelled by the payout deadline.');
  end if;

  -- The deadline's own refund, still in flight: adopt it.
  select ro.request_key into v_key
  from public.refund_operations ro
  where ro.order_id = p_order
    and (ro.request_key = v_base or starts_with(ro.request_key, v_base || ':'))
    and ro.status in ('requested', 'provider_pending', 'provider_succeeded',
                      'effects_pending', 'reversal_pending', 'recovery_required')
    and ro.effects_completed_at is null
  order by ro.created_at desc
  limit 1;
  if found then
    return public.begin_request_refund_operation(v_key, p_order, null, p_reason, p_requested_by,
      p_actor_role, false, p_dispute_outcome, p_payment_reference);
  end if;

  -- Stripe's newest answer, as stored, says the seller can be paid: the sale
  -- is not cancelled. The next pass reads Stripe again and lets the claim go.
  if exists (select 1 from public.profiles p where p.id = o.seller_id and p.payouts_enabled) then
    return jsonb_build_object('ok', false, 'waiting', true, 'code', 'payable',
      'error', 'The seller can be paid now; this sale is not cancelled.');
  end if;

  -- Any other refund still in flight: wait for it.
  if exists (select 1 from public.refund_operations ro
             where ro.order_id = p_order
               and ro.status in ('requested', 'provider_pending', 'provider_succeeded',
                                 'effects_pending', 'reversal_pending', 'recovery_required')
               and ro.effects_completed_at is null) then
    return jsonb_build_object('ok', false, 'waiting', true,
      'error', 'Another refund on this order is still being made; the full refund waits for it.');
  end if;

  v_remaining := o.total_cents - o.refunded_cents;
  if v_remaining <= 0 then
    return jsonb_build_object('ok', false, 'error', 'Nothing left to refund on this order.');
  end if;
  if o.status is distinct from 'paid' then
    -- Moved since the claim was handed out (a buyer's case): the claim waits
    -- until the order is back.
    return jsonb_build_object('ok', false, 'waiting', true, 'status', o.status,
      'error', 'The order is not waiting for its refund right now.');
  end if;

  loop
    v_key := v_base || case when v_n = 0 then '' else ':' || v_n end;
    exit when not exists (select 1 from public.refund_operations
                          where request_key = v_key and status <> 'failed');
    v_n := v_n + 1;
  end loop;

  return public.begin_request_refund_operation(v_key, p_order, v_remaining, p_reason, p_requested_by,
    p_actor_role, false, p_dispute_outcome, p_payment_reference);
end;
$function$;
