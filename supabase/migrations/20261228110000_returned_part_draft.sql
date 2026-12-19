-- A returned part comes back to its seller as a draft.
--
-- A completed, refunded return left the part Sold for good: guard_listing_status
-- lets nobody relist a sold part, so the seller had to list it again from
-- nothing. Now the step that completes a return also puts the part back with
-- its seller, as a draft: never straight back on sale.
--
-- complete_return replaces the app's own write of 'completed'. It takes its
-- locks in the one order (listing, order, then the return), and changes a
-- listing only when
--   * the return is complete and its refund has settled (or nothing is owed),
--   * everything in the order has come back, in this return or an earlier one,
--   * the listing is still Sold, and no other order has bought it.
-- It is the same listing: its photos, fitment, price, saves and questions stay,
-- and orders keep their frozen purchase record. A cancelled sale already works
-- this way (settle_seller_cancellation).

CREATE OR REPLACE FUNCTION private.notification_member_text(p_kind text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  select case
    when p_kind in ('follow', 'save', 'listing_save', 'like', 'listing_like', 'review', 'question', 'message',
                    'followed_seller_listing') then 'actor'
    when p_kind in ('offer_new', 'offer_countered', 'offer_declined', 'offer_accepted', 'offer_counter_accepted', 'offer_withdrawn',
                    'offer_countered_back', 'offer_expired', 'offer_agent_recommends_accept', 'offer_agent_deal_reached',
                    'offer_agent_out_of_rounds', 'offer_listing_withdrawn') then 'listing_title'
    when p_kind in ('order_disputed', 'order_cancelled', 'order_refunded') then 'order_reason'
    when p_kind = 'saved_search' then 'matched_titles'
    when p_kind in ('order_sold', 'order_paid', 'order_shipped', 'order_delivered', 'order_completed', 'order_pending',
                    'order_requires_action', 'order_payment_failed',
                    'receipt_due', 'receipt_auto_confirmed', 'dispute_resolved', 'dispute_escalated',
                    'refund_offered', 'refund_offer_expired', 'payout_sent', 'payout_blocked',
                    'report_reviewed', 'listing_removed', 'car_hidden', 'car_restored',
                    'account_suspended', 'account_restored', 'password_changed', 'copyright_takedown', 'policy_updated',
                    'admin_action',
                    'payout_setup_reminder', 'order_partially_refunded', 'dispatch_reminder', 'returned_part_draft') then 'none'
  end;
$function$;

create or replace function public.complete_return(p_return uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_order_id uuid;
  v_order public.orders;
  v_return public.returns;
  v_operation uuid;
  v_back uuid[] := '{}';
begin
  select order_id into v_order_id from public.returns where id = p_return;
  if v_order_id is null then return jsonb_build_object('ok', false, 'reason', 'missing'); end if;
  perform 1 from public.listings where id in (
    select oi.listing_id from public.order_items oi where oi.order_id = v_order_id and oi.listing_id is not null
  ) order by id for update;
  select * into strict v_order from public.orders where id = v_order_id for update;
  select * into strict v_return from public.returns where id = p_return for update;

  if v_return.status = 'completed' then
    return jsonb_build_object('ok', true, 'replayed', true, 'listing_ids', '[]'::jsonb);
  end if;
  if v_return.status <> 'received' then
    return jsonb_build_object('ok', false, 'reason', v_return.status);
  end if;

  -- The refund this return made: its operation is stamped 'return:<id>'.
  select op.id into v_operation from public.refund_operations op
   where op.order_id = v_order_id and op.requested_by = 'return:' || p_return and op.effects_completed_at is not null
   order by op.created_at desc, op.id limit 1;

  update public.returns
     set status = 'completed', completed_at = now(),
         refund_operation_id = coalesce(v_operation, refund_operation_id)
   where id = p_return;

  if (v_operation is not null or v_order.status = 'refunded'
      or greatest(coalesce(v_return.refund_amount_cents, 0) - v_return.label_deduction_cents, 0) = 0)
     and not exists (
       select 1 from public.order_items oi
       where oi.order_id = v_order_id
         and oi.quantity > (
           select coalesce(sum(ri.quantity), 0) from public.return_items ri
           join public.returns r on r.id = ri.return_id
           where ri.order_item_id = oi.id and r.status = 'completed')
     ) then
    with back as (
      update public.listings l
         set status = 'draft', sold_at = null, reserved_until = null
       where l.id in (select oi.listing_id from public.order_items oi where oi.order_id = v_order_id)
         and l.status = 'sold'
         and not exists (
           select 1 from public.order_items other join public.orders o on o.id = other.order_id
           where other.listing_id = l.id and o.id <> v_order_id
             and o.status in ('paid', 'shipped', 'delivered', 'completed', 'disputed'))
      returning l.id
    )
    select coalesce(array_agg(id order by id), '{}') into v_back from back;

    if cardinality(v_back) > 0 and v_order.seller_id is not null then
      insert into public.notifications(user_id, kind, section, title, body, href)
      values (v_order.seller_id, 'returned_part_draft', 'marketplace',
        case when cardinality(v_back) = 1 then 'Your returned part is a draft again' else 'Your returned parts are drafts again' end,
        case when cardinality(v_back) = 1
          then 'The return is finished. Check the part, its photos and its price, then publish it to put it back on sale.'
          else 'The return is finished. Check each part, its photos and its price, then publish it to put it back on sale.' end,
        case when cardinality(v_back) = 1 then '/listings/' || v_back[1] || '/edit' else '/listings?register=draft' end);
    end if;
  end if;

  return jsonb_build_object('ok', true, 'replayed', false, 'listing_ids', to_jsonb(v_back));
end;
$function$;

comment on function public.complete_return(p_return uuid) is 'Completes a received return whose refund is done and, when everything in the order has come back, puts its sold listings back with the seller as drafts and tells them once (20261228110000).';

revoke all on function public.complete_return(p_return uuid) from public, anon, authenticated;
grant execute on function public.complete_return(p_return uuid) to service_role;
