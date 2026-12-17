-- 20261222010000: where a return was authorized to go, kept on the return,
-- and whether its parcel travels on DRVN's own label.
--
-- The tracking pass counted a carrier's "delivered" for a return when the
-- parcel's scans came after the return was opened. Timing alone is not
-- proof: a parcel is tied to a return only by the tracker's destination
-- matching where the return was authorized to go (src/features/commerce/
-- fulfillment.ts returnAddress: the seller's return address, else the
-- ship-from address), or by travelling on a label DRVN issued for that
-- return. The app compares the destination (postcode only, and nothing
-- reported may contradict it); this gives what it compares against.
--
--   * returns.destination_*: the address the return was authorized for,
--     stamped once, when it first leaves "requested" for a live state (or is
--     created in one), by private.stamp_return_destination. A later change to
--     the seller's address never moves it.
--   * public.return_delivery_destination reads it. A return never
--     authorized has none, so nothing ties a parcel to it.
-- Adds four columns, one trigger and one function. Changes no row.

alter table public.returns
  add column destination_postal_code text,
  add column destination_city text,
  add column destination_state text,
  add column destination_country text,
  add column destination_set_at timestamptz;
comment on column public.returns.destination_postal_code is
  'Where the return was authorized to go: the seller''s return address, else ship-from, kept from authorization (20261222010000).';

create or replace function private.stamp_return_destination()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
begin
  if new.destination_set_at is null
     and new.status in ('approved', 'awaiting_shipment', 'in_transit', 'delivered', 'received', 'escalated') then
    select case when f.return_street1 is not null then f.return_postal_code else f.postal_code end,
           case when f.return_street1 is not null then f.return_city else f.city end,
           case when f.return_street1 is not null then f.return_state else f.state end,
           case when f.return_street1 is not null then f.return_country else f.country end
      into new.destination_postal_code, new.destination_city, new.destination_state, new.destination_country
      from public.orders o
      join public.seller_fulfillment_profiles f on f.seller_id = o.seller_id
     where o.id = new.order_id;
    new.destination_set_at := now();
  end if;
  return new;
end $$;
revoke all on function private.stamp_return_destination() from public, anon, authenticated;

drop trigger if exists returns_stamp_destination on public.returns;
create trigger returns_stamp_destination
  before insert or update of status on public.returns
  for each row execute function private.stamp_return_destination();

create or replace function public.return_delivery_destination(p_return uuid, p_shipment uuid)
returns jsonb
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select jsonb_build_object(
    'postal_code', r.destination_postal_code,
    'city', r.destination_city,
    'state', r.destination_state,
    'country', r.destination_country,
    'drvn_label', exists (
      select 1
        from public.shipments s
        join public.return_label_requests l on l.shipment_id = s.id and l.return_id = r.id
       where s.id = p_shipment
         and s.return_id = r.id
         and s.label_reference is not null
         and l.completed_at is not null))
    from public.returns r
   where r.id = p_return;
$$;
revoke all on function public.return_delivery_destination(uuid, uuid) from public, anon, authenticated;
grant execute on function public.return_delivery_destination(uuid, uuid) to service_role;
comment on function public.return_delivery_destination(uuid, uuid) is
  'Where a return was authorized to go (kept on the return) and whether this parcel travels on a label DRVN issued for that return (20261222010000).';
