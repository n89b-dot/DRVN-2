-- 20261221120000: no protection return on a part that was never sent.
--
-- public.create_protection_return checked the seller, the items and that a
-- dispute is open, not that the part ever reached the buyer: called directly
-- on an item-not-received case for an order never dispatched, it asked the
-- buyer to return something they never had, and the return held back the
-- dispute's automatic refunds. It now answers {ok: false, code: 'not_sent'}
-- unless the order had been shipped, delivered or completed when the case
-- opened (pre_dispute_status), and never for an item-not-received case. A
-- return already under way is still answered as before. Restates one
-- function. Changes no row and drops nothing.

-- Restated from 20261111130000 with the sent-part check added.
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
