-- 20261221170000: no protection return while a refund is on its way.
--
-- create_protection_return checked the dispute and the part, but not the
-- order's money: a refund already reserved or with the card provider, or an
-- accepted refund offer the buyer claimed, could be followed by a return on
-- the same order, whose own refund would be a second one. It now refuses,
-- under the order lock it already takes, with code 'refunding' while
-- private.order_refund_in_flight says a refund is on its way or a claimed
-- offer waits to start. A replay of a return already made still answers as
-- before. Restated from 20261221120000; changes no row.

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
  if o.status<>'disputed' then raise exception 'Protection return requires an open dispute'; end if;
  -- Only a part the buyer received can be sent back: never one that wasn't
  -- dispatched (the order was paid, not shipped, when the case opened), and
  -- never in a case that says it never arrived (20261221120000).
  if o.pre_dispute_status is null or o.pre_dispute_status not in ('shipped','delivered','completed')
     or o.dispute_category='item_not_received' then
    return jsonb_build_object('ok',false,'code','not_sent','order_id',o.id,
      'error','A return needs a part the buyer received.');
  end if;
  -- A refund already on its way (or an accepted offer claimed and not yet
  -- started) is the case's money going back: a return now would be a
  -- second refund (20261221170000).
  if private.order_refund_in_flight(o.id)
     or (o.refund_offered_at is null and o.refund_offer_cents is not null) then
    return jsonb_build_object('ok',false,'code','refunding','order_id',o.id,
      'error','A refund on this order is already on its way.');
  end if;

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
