-- 20261221250000: where a return was to go, and whether its parcel travels
-- on DRVN's own label.
--
-- The tracking pass counted a carrier's "delivered" for a return when the
-- parcel's scans came after the return was opened. Timing alone is not
-- proof: a parcel is tied to a return only by the tracker's destination
-- matching the seller's return address (src/features/commerce/fulfillment.ts
-- returnAddress: the return address, else the ship-from address), or by
-- travelling on a label DRVN issued for that return. The app compares the
-- destination; this function gives what it compares against.
-- Adds one function. Changes no row.

create or replace function public.return_delivery_destination(p_return uuid, p_shipment uuid)
returns jsonb
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select jsonb_build_object(
    'postal_code', case when f.return_street1 is not null then f.return_postal_code else f.postal_code end,
    'city', case when f.return_street1 is not null then f.return_city else f.city end,
    'country', case when f.return_street1 is not null then f.return_country else f.country end,
    'drvn_label', exists (
      select 1
        from public.shipments s
        join public.return_label_requests l on l.shipment_id = s.id and l.return_id = r.id
       where s.id = p_shipment
         and s.return_id = r.id
         and s.label_reference is not null
         and l.completed_at is not null))
    from public.returns r
    join public.orders o on o.id = r.order_id
    left join public.seller_fulfillment_profiles f on f.seller_id = o.seller_id
   where r.id = p_return;
$$;
revoke all on function public.return_delivery_destination(uuid, uuid) from public, anon, authenticated;
grant execute on function public.return_delivery_destination(uuid, uuid) to service_role;
comment on function public.return_delivery_destination(uuid, uuid) is
  'Where a return was to go (the seller''s return address, else ship-from) and whether this parcel travels on a label DRVN issued for that return (20261221250000).';
