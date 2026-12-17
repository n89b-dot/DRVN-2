-- 20261221280000: the order page and create_protection_return share one
-- rule for whether a seller can ask for the part back.
--
-- The page hid the return form only for a case opened before dispatch, so
-- it offered the form on a not-received case, or with an accepted offer
-- waiting, which the action then refused.
--
--   * private.protection_return_refusal: why a return can't be opened on the
--     order now, or null when it can: not in a case ('not_disputed'), no part
--     the buyer received ('not_sent'), money already going back
--     ('refunding'), nothing left to refund ('nothing_left').
--   * create_protection_return answers with it (restated; the checks are
--     the ones it made, in one place).
--   * protection_return_state: what the page shows, 'form' or the refusal.
--     Only the server calls it.
-- Adds two functions, restates one. Changes no row.

create or replace function private.protection_return_refusal(p_order uuid)
returns text
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  select case
    when o.status is distinct from 'disputed' then 'not_disputed'
    when o.pre_dispute_status is null or o.pre_dispute_status not in ('shipped', 'delivered', 'completed')
      or o.dispute_category = 'item_not_received' then 'not_sent'
    when private.order_refund_in_flight(o.id)
      or (o.refund_offered_at is null and o.refund_offer_cents is not null) then 'refunding'
    when private.order_refundable_cents(o.id) <= 0 then 'nothing_left'
  end
  from (select p_order as id) x
  left join public.orders o on o.id = x.id;
$$;
revoke all on function private.protection_return_refusal(uuid) from public, anon, authenticated;
comment on function private.protection_return_refusal(uuid) is
  'Why a seller can''t ask for the part back on this order now, or null when they can: the one rule create_protection_return and the order page share (20261221280000).';

create or replace function public.protection_return_state(p_order uuid)
returns text
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select coalesce(private.protection_return_refusal(p_order), 'form');
$$;
revoke all on function public.protection_return_state(uuid) from public, anon, authenticated;
grant execute on function public.protection_return_state(uuid) to service_role;
comment on function public.protection_return_state(uuid) is
  'What the order page shows the seller: ''form'' when a return can be opened, else the refusal create_protection_return would give (20261221280000).';

CREATE OR REPLACE FUNCTION public.create_protection_return(p_order uuid, p_seller uuid, p_item_ids uuid[] DEFAULT NULL::uuid[], p_ship_days integer DEFAULT 7)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  o public.orders;
  selected_ids uuid[];
  selected_count integer;
  entitlement integer;
  existing_return uuid;
  new_return uuid;
  stamped_at timestamptz:=now();
  refusal text;
begin
  if p_order is null or p_seller is null or p_ship_days is null or p_ship_days<1 or p_ship_days>30 then
    raise exception 'Invalid protection return request';
  end if;
  select * into strict o from public.orders where id=p_order for update;
  if o.seller_id is distinct from p_seller then raise exception 'Seller authorization required' using errcode='42501'; end if;
  if o.buyer_id is null then raise exception 'Protection return requires a buyer'; end if;

  perform 1 from public.order_items where order_id=o.id order by id for update;
  if coalesce(cardinality(p_item_ids),0)=0 then
    select array_agg(id order by id) into selected_ids from public.order_items where order_id=o.id;
  else
    select array_agg(distinct id order by id) into selected_ids from unnest(p_item_ids) id;
  end if;
  select count(*),coalesce(sum(price_cents+coalesce(shipping_cents,0)),0)
  into selected_count,entitlement from public.order_items
  where order_id=o.id and id=any(selected_ids);
  if coalesce(cardinality(selected_ids),0)=0 or selected_count<>cardinality(selected_ids) then
    raise exception 'Return items do not belong to this order';
  end if;

  select r.id into existing_return
  from public.returns r
  join public.return_items ri on ri.return_id=r.id
  where r.order_id=o.id and r.return_type='protection'
    and r.status in ('requested','approved','awaiting_shipment','in_transit','delivered','received','escalated')
  group by r.id
  having array_agg(ri.order_item_id order by ri.order_item_id)=selected_ids
  order by r.id limit 1;
  if found then
    return jsonb_build_object('ok',true,'return_id',existing_return,'order_id',o.id,'replayed',true);
  end if;
  -- 20261221280000: the one rule the order page shows too
  -- (private.protection_return_refusal, public.protection_return_state).
  refusal:=private.protection_return_refusal(o.id);
  if refusal='not_disputed' then raise exception 'Protection return requires an open dispute'; end if;
  if refusal is not null then
    return jsonb_build_object('ok',false,'code',refusal,'order_id',o.id,'error',case refusal
      when 'not_sent' then 'A return needs a part the buyer received.'
      when 'refunding' then 'A refund on this order is already on its way.'
      when 'nothing_left' then 'Nothing is left to refund on this order.'
      else 'A return can''t be opened on this order.' end);
  end if;
  -- Never more than is left to refund (20261221240000).
  entitlement:=least(entitlement,private.order_refundable_cents(o.id));

  delete from public.returns r where r.order_id=o.id and r.return_type='protection'
    and r.status in ('requested','approved','awaiting_shipment')
    and not exists(select 1 from public.return_items ri where ri.return_id=r.id)
    and not exists(select 1 from public.shipments s where s.return_id=r.id)
    and r.refund_operation_id is null;

  insert into public.returns(
    order_id,requested_by,return_type,reason,responsibility,status,
    approved_at,ship_by,refund_amount_cents
  ) values(
    o.id,o.buyer_id,'protection',o.dispute_reason,'seller','awaiting_shipment',
    stamped_at,stamped_at+make_interval(days=>p_ship_days),entitlement
  ) returning id into new_return;
  insert into public.return_items(return_id,order_item_id,reason)
  select new_return,id,o.dispute_reason from public.order_items
  where order_id=o.id and id=any(selected_ids);
  return jsonb_build_object('ok',true,'return_id',new_return,'order_id',o.id,'replayed',false);
end $function$;
