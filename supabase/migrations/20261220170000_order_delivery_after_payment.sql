-- 20261220170000: a seller reads the buyer's delivery details only once the
-- order is paid.
--
-- Checkout writes the buyer's name, address and phone onto the order (and,
-- for an accepted offer, a copy in accepted_checkout_shipping) before the
-- payment is taken, and "participants read orders" lets both parties read
-- the whole row. So a checkout the buyer left, or whose payment failed,
-- showed the seller who the buyer was and where they live.
--
-- Now:
-- - Members read every orders column except those nine, through column
--   rights (as public.cars keeps its VIN). Row rules are unchanged.
-- - public.order_delivery_details(order) returns them: to the buyer and to
--   staff always; to the seller only once a payment for the order has gone
--   through (succeeded, or since refunded in whole or part). Nothing else
--   that a member can call returns them.
-- - The service role (checkout, labels, emails, staff pages) is unchanged.
-- A column added to orders later is not readable by members until a
-- migration grants it. Changes no row.

revoke select on table public.orders from anon, authenticated;
grant select (id, buyer_id, seller_id, status, subtotal_cents, platform_fee_cents, total_cents, currency, created_at, updated_at, shipping_cents, is_collection, carrier, tracking_number, shipped_at, delivered_at, completed_at, cancelled_at, cancel_reason, buyer_label, seller_label, dispute_category, dispute_reason, disputed_at, disputed_by, dispute_resolved_at, pre_dispute_status, refund_offer_cents, refund_offered_at, transfer_reference, transferred_at, refunded_cents, platform_fee_refunded_cents, refunded_at, dispute_escalated_at, dispute_sla_alerted_at, dispute_escalated_by, dispute_outcome, origin_offer_id, correlation_id, shipping_quote, pickup_ready_at, analytics_consent_version, stripe_dispute_id, seller_cancellation_relisted_at, dispatch_by, deliver_by, available_by, delivery_estimate_source, dispute_respond_by, dispute_escalate_until, refund_offer_expires_at) on table public.orders to anon, authenticated;

create or replace function public.order_delivery_details(p_order uuid)
returns table (
  name text,
  line1 text,
  line2 text,
  city text,
  state text,
  postcode text,
  country text,
  phone text
)
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select o.ship_name, o.ship_line1, o.ship_line2, o.ship_city, o.ship_state,
         o.ship_postcode, o.ship_country, o.ship_phone
  from public.orders o
  where o.id = p_order
    and (
      o.buyer_id = (select auth.uid())
      or public.is_admin()
      or (
        o.seller_id = (select auth.uid())
        and exists (
          select 1 from public.payments p
          where p.order_id = o.id
            and p.status in ('succeeded', 'refunded', 'partially_refunded')
        )
      )
    );
$$;

comment on function public.order_delivery_details(uuid) is
  'An order''s delivery name, address and phone: for its buyer and staff always, for its seller once a payment for it has gone through; no row otherwise (20261220170000).';

revoke all on function public.order_delivery_details(uuid) from public, anon;
grant execute on function public.order_delivery_details(uuid) to authenticated, service_role;
