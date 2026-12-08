-- Notices no longer know a post, a reply or a followed car (build plan
-- step 7). The posts and their notices were deleted by 20261208160000 and
-- the post tables dropped by 20261208180000; four functions that stay still
-- named the kinds those notices had. Each is re-created here as it stood,
-- with only those names cut out:
--
--   private.notification_member_text   the list of whose words a kind
--     carries loses car_follow, comment, reaction, post_removed and
--     comment_removed. A kind the list does not know is scrubbed as a
--     member's words when that member leaves, and refused outright where
--     drvn.strict_notification_kinds is on, so a notice of a retired kind
--     cannot be written by mistake.
--   private.scrub_member_notices       the three titles for those kinds.
--   private.dedupe_relationship_notification   car_follow and reaction.
--   public.notification_href_target    the two post addresses. A notice's
--     target is read from a part, a car or a member's address only.
--
-- Last, four column descriptions that still spoke of posts, updates or
-- Home's Local tab are rewritten (see the end of the file).
--
-- Drops nothing and changes no row. Same rights as before on each: owner's
-- rights where it had them, pinned search_path, execute revoked from
-- everyone and granted back by name to the roles that had it.
--
-- It belongs after 20261208160000 on any database, and says so itself:

do $$
begin
  if exists (select 1 from public.notifications
              where kind in ('comment', 'reaction', 'car_follow', 'post_removed', 'comment_removed')) then
    raise exception 'A notice about a post, a reply or a followed car is still here: 20261208160000_delete_posts.sql is applied first';
  end if;
end $$;

create or replace function private.notification_member_text(p_kind text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  select case
    when p_kind in ('follow', 'save', 'listing_save', 'review', 'question', 'message',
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
                    'payout_setup_reminder', 'order_partially_refunded', 'dispatch_reminder') then 'none'
  end;
$function$;
revoke all on function private.notification_member_text(p_kind text) from public, anon, authenticated;

create or replace function private.scrub_member_notices(p_user uuid, p_username text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  left_drvn constant text := 'A member who has since left DRVN';
  a_listing constant text := 'A listing by a member who has since left DRVN';
  a_matches constant text := 'Listings matched your saved search, including one by a member who has since left DRVN.';
  v_actor integer;
  v_offer integer;
  v_order integer;
  v_matched integer;
  -- 20261124210000
  v_by_ref integer;
begin
  update public.notifications nt
     set title = case
           -- Not the actor's words: DRVN's title stays. An unclassified kind is treated as theirs.
           when coalesce(private.notification_member_text(nt.kind), 'actor') <> 'actor' then nt.title
           when nt.kind = 'follow' then left_drvn || ' followed you'
           when nt.kind in ('save', 'listing_save') then left_drvn || ' saved this'
           when nt.kind = 'review' then left_drvn || ' left you a review'
           when nt.kind = 'question' then left_drvn || ' wrote about your part'
           when nt.kind = 'message' then 'Message from a member who has since left DRVN'
           when nt.kind = 'followed_seller_listing' then left_drvn || ' listed new parts'
           else left_drvn
         end,
         body = case
           -- Offer, order and saved-search bodies are decided by linkage below.
           when coalesce(private.notification_member_text(nt.kind), 'actor') <> 'actor' then nt.body
           when nt.body is null then null
           else '(removed)'
         end,
         href = case
           when nt.target_id = p_user or (p_username is not null and nt.href = '/u/' || p_username) then null
           -- Their store or their part: neither is there any more (20261208150000).
           when nt.kind = 'followed_seller_listing' then null
           else nt.href
         end,
         actor_id = null
   where nt.actor_id = p_user;
  get diagnostics v_actor = row_count;

  -- 2. Offers on the member's listings, as their buyers were told.
  with linked as (
    select o.buyer_id, '/offers/' || o.id as href from public.offers o
      join public.listings l on l.id = o.listing_id
     where l.seller_id = p_user and o.buyer_id <> p_user
    union all
    select x.buyer_id, '/orders/' || x.id || suffix from public.orders x
      join public.offers o on o.id = x.origin_offer_id
      join public.listings l on l.id = o.listing_id
      cross join (values (''), ('/checkout')) as v(suffix)
     where l.seller_id = p_user and x.buyer_id <> p_user
  )
  update public.notifications nt
     set body = case nt.kind
           when 'offer_listing_withdrawn' then 'Your offer on a listing by a member who has since left DRVN has ended. Nothing was charged.'
           when 'offer_agent_out_of_rounds' then a_listing || coalesce(substring(nt.body from ' · \$[0-9,.]+ over your max$'), '')
           else a_listing
         end
    from linked
   where nt.user_id = linked.buyer_id and nt.href = linked.href
     and coalesce(private.notification_member_text(nt.kind), 'listing_title') = 'listing_title' and nt.body is not null
     and nt.body not like a_listing || '%' and nt.body not like 'Your offer on a listing by a member who has since left DRVN%';
  get diagnostics v_offer = row_count;

  -- 3. Order notices quoting what the member wrote, as the other party got them.
  update public.notifications nt
     set body = case nt.kind
           when 'order_disputed' then 'The description of the problem was removed because the member who wrote it left DRVN. See the order for details.'
           else 'The reason was removed because a member on this order left DRVN. See the order for details.'
         end
    from public.orders x
   where p_user in (x.buyer_id, x.seller_id)
     and nt.user_id in (x.buyer_id, x.seller_id) and nt.user_id <> p_user
     and nt.href = '/orders/' || x.id
     and nt.body is not null
     and (
       (nt.kind = 'order_disputed' and coalesce(x.disputed_by, x.buyer_id) = p_user)
       or (nt.kind in ('order_cancelled', 'order_refunded')
           and nt.body not in ('checkout not completed in time', 'checkout abandoned')
           and nt.body !~* 'payouts weren''t set up within 14 days')
     )
     and nt.body not like 'The % was removed because %';
  get diagnostics v_order = row_count;

  -- 4. Saved-search notices that named the member's listings to other members
  --    (src/app/api/jobs/saved-searches/route.ts: the title ends ": <listing
  --    title>" for one match, the body is up to three titles joined by " · ").
  --    Nothing links such a notice to the listing, so it is found by the
  --    exact title, whole, in its place.
  --
  --    20261124210000: a notice written since then records which listings it
  --    names (listing_refs: id, seller, title, in the order of its body).
  --    Those are found by the seller's id, through an index, and cut exactly:
  --    no reading of every notice, no guessing from a title, and it works
  --    whether or not the listing still exists. The body is rebuilt from the
  --    record, and the record itself is cleared of the member.
  with hit as (
    select nt.id,
           (select string_agg(case when e.r->>'seller_id' = p_user::text then a_listing else e.r->>'title' end, ' · ' order by e.ord)
              from jsonb_array_elements(nt.listing_refs) with ordinality as e(r, ord)) as body,
           (select jsonb_agg(case when e.r->>'seller_id' = p_user::text then jsonb_build_object('title', a_listing) else e.r end order by e.ord)
              from jsonb_array_elements(nt.listing_refs) with ordinality as e(r, ord)) as refs,
           -- "New match for <search>: <title>": the title a single match ends with.
           (select e.r->>'title' from jsonb_array_elements(nt.listing_refs) as e(r)
             where e.r->>'seller_id' = p_user::text and nt.title like 'New match for %'
               and right(nt.title, length(e.r->>'title') + 2) = ': ' || (e.r->>'title')
             order by length(e.r->>'title') desc limit 1) as title_tail
      from public.notifications nt
     where nt.listing_refs @> jsonb_build_array(jsonb_build_object('seller_id', p_user::text))
       and nt.user_id <> p_user
  )
  update public.notifications nt
     set title = case when hit.title_tail is not null
                      then left(nt.title, length(nt.title) - length(hit.title_tail)) || a_listing else nt.title end,
         body = case when private.notification_member_text(nt.kind) = 'matched_titles' then hit.body else nt.body end,
         listing_refs = hit.refs
    from hit
   where nt.id = hit.id;
  get diagnostics v_by_ref = row_count;

  --    Notices from before the record (listing_refs is null) keep the match
  --    by title below, unchanged.
  with mine as (
    select distinct l.title from public.listings l
     where l.seller_id = p_user and l.title is not null and btrim(l.title) <> ''
  )
  update public.notifications nt
     set title = coalesce((
           select left(nt.title, length(nt.title) - length(m.title)) || a_listing from mine m
            where nt.title like 'New match for %' and right(nt.title, length(m.title) + 2) = ': ' || m.title
            order by length(m.title) desc limit 1), nt.title),
         -- A title is cut out whole, in its place. One that cannot be (it
         -- contains the separator, so no piece equals it, or any of their
         -- titles is still in what is left) takes the whole body with it
         -- (20261111140000, Codex's final review).
         body = (
           select case when exists (select 1 from mine m where strpos(c.cut, m.title) > 0) then a_matches else c.cut end
             from (select string_agg(case when exists (select 1 from mine m where m.title = e.t) then a_listing else e.t end, ' · ' order by e.ord) as cut
                     from unnest(string_to_array(nt.body, ' · ')) with ordinality as e(t, ord)) c)
   where private.notification_member_text(nt.kind) = 'matched_titles'
     and nt.user_id <> p_user
     and nt.listing_refs is null
     and exists (
       select 1 from mine m
        where (nt.body is not null and strpos(' · ' || nt.body || ' · ', ' · ' || m.title || ' · ') > 0)
           or (nt.title like 'New match for %' and right(nt.title, length(m.title) + 2) = ': ' || m.title));
  get diagnostics v_matched = row_count;

  return jsonb_build_object('notifications_sent', v_actor, 'offer_notice_bodies', v_offer, 'order_notice_bodies', v_order, 'saved_search_notices', v_matched + v_by_ref);
end $function$;
revoke all on function private.scrub_member_notices(p_user uuid, p_username text) from public, anon, authenticated;

create or replace function private.dedupe_relationship_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  -- 'listing_save' is what notify_on_save sends for a saved part.
  if new.actor_id is null
     or new.kind not in ('follow', 'save', 'listing_save', 'like') then
    return new;
  end if;
  -- Serialise the same (recipient, actor, kind, target) so two racing
  -- inserts can't both pass the check.
  perform pg_advisory_xact_lock(
    hashtextextended(new.user_id::text || ':' || new.actor_id::text || ':' || new.kind || ':' ||
                     coalesce(new.target_id::text, new.href, ''), 0)
  );
  if exists (
    select 1 from public.notifications n
     where n.user_id = new.user_id
       and n.actor_id = new.actor_id
       and n.kind = new.kind
       and n.target_id is not distinct from new.target_id
       and n.href is not distinct from new.href
       and n.created_at > now() - interval '1 day'
  ) then
    return null; -- already told today: skip the duplicate quietly
  end if;
  return new;
end;
$function$;
revoke all on function private.dedupe_relationship_notification() from public, anon, authenticated;

create or replace function public.notification_href_target(p_href text)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  uuid_re constant text := '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
  v_found text;
  v_id uuid;
begin
  if p_href is null then
    return null;
  end if;
  v_found := substring(p_href from '^/listings/(' || uuid_re || ')(?:[/?#]|$)');
  if v_found is not null then
    return v_found::uuid;
  end if;
  v_found := substring(p_href from '^/cars/([^/?#]+)/?(?:[?#]|$)');
  if v_found is not null then
    select c.id into v_id from public.cars c where c.slug = v_found;
    return v_id;
  end if;
  v_found := substring(p_href from '^/u/([^/?#]+)/?(?:[?#]|$)');
  if v_found is not null then
    select p.id into v_id from public.profiles p where p.username = v_found;
    return v_id;
  end if;
  return null;
end;
$function$;
revoke all on function public.notification_href_target(p_href text) from public, anon, authenticated;
grant execute on function public.notification_href_target(p_href text) to service_role;

-- Four descriptions the database keeps of its own columns still named a
-- post, an update or Home's Local tab. Words only: no column changes.
comment on column public.profiles.country is 'ISO-3166-1 alpha-2, set in Settings. Coarse on purpose: a country, never a town. Postage and deadlines read the seller''s ship-from address, not this.';
comment on column public.mod_items.status is 'installed | removed. Removal is a state, not a delete: the row keeps its id so listings and the public build sheet can still name the part.';
comment on column public.agent_messages.cards is 'Result cards on an agent reply, up to five (20261025100000–20261025130000): a listing, a drafted build change, a parsed build list, a part to list, or a listing drafted from photos. Never a price or a limit.';
comment on column public.notifications.target_id is 'What the notification is about (a part, a car or a member), read from href on insert. Not a foreign key; cleared with its subject (20261107180100).';
