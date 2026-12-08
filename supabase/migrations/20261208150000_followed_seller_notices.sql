-- A member is told, in the app, when a seller they follow lists a part (PRD
-- 2026-12 B-2; build plan step 4, finding D10). One notice per seller per run
-- of the job, saying how many parts and linking them; never one per part. No
-- email and no push.
--
--   1. private.followed_seller_notice_cursor: one row, how far the job has
--      read. The job's first run writes it, at "now", and announces nothing,
--      so no part listed before the job first ran is ever announced.
--   2. listings_active_published_xact_idx: the job reads the parts first put
--      on sale inside a range of transaction ids, and nothing indexed that.
--   3. public.deliver_followed_seller_notices(p_max_parts): writes the
--      notices for one range and moves the marker, in one transaction.
--      Server only.
--   4. The kind followed_seller_listing is classified as carrying the
--      seller's words, and the account-deletion scrub words it: when the
--      seller leaves, the notice loses their name, their titles and its link.
--
-- How far the job has read is a transaction id, not a time. A part is stamped
-- with the id of the transaction that first put it on sale
-- (listings.published_xact, set once by stamp_listing_published_at; an edit,
-- a pause or a relist never changes it). A run takes the parts stamped from
-- the marker up to the oldest transaction still open when it starts
-- (private.snapshot_xmin()), and leaves the marker there. Every transaction
-- below that point has finished, so the run sees all of their parts; a part
-- whose transaction is still open is at or above it and belongs to the next
-- run. Nothing is skipped and nothing is read twice. The saved-search email
-- windows are cut the same way (20261111130000_baseline.sql,
-- saved_search_digests_due).
--
-- The notices and the marker cannot disagree: they are written by one
-- function call, which is one transaction. If anything fails, neither is
-- kept and the next run reads the same range again.
--
-- Who is told: a member who followed the seller (follows.target_type =
-- 'profile'; a car follow never counts) at or before the moment the part went
-- on sale, has the "New parts from sellers you follow" switch on
-- (notification_prefs.followed_sellers is not false), is not suspended and is
-- on neither side of a block with the seller. About what: parts that are for
-- sale when the job runs (status 'active'), from a seller who is not
-- suspended. Never a member's own parts.
--
-- Safe in either order with the app: the app before this file never calls the
-- function; the app after it, on a database without this file, gets an error
-- from the call, reports the job unhealthy and sends nothing.

-- 1. The marker ---------------------------------------------------------------
create table private.followed_seller_notice_cursor (
  one_row boolean not null default true,
  checked_xact bigint not null,
  updated_at timestamp with time zone not null default now(),
  constraint followed_seller_notice_cursor_pkey primary key (one_row),
  constraint followed_seller_notice_cursor_one_row check (one_row)
);

revoke all on table private.followed_seller_notice_cursor from public, anon, authenticated, service_role;

comment on table private.followed_seller_notice_cursor is
  'One row at most: how far public.deliver_followed_seller_notices has read. checked_xact is a transaction id; parts first put on sale in a transaction below it have been announced to the seller''s followers or passed over. Written by that function only: its first run puts the row at "now", every later run moves it in the transaction that writes the notices (20261208150000).';

-- 2. The read ------------------------------------------------------------------
create index listings_active_published_xact_idx on public.listings using btree (published_xact) where (status = 'active'::text);

-- 3. The job's one call ---------------------------------------------------------
create function public.deliver_followed_seller_notices(p_max_parts integer default 2000)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_max constant integer := greatest(1, least(coalesce(p_max_parts, 2000), 10000));
  v_from bigint;
  v_to bigint;
  v_cut bigint;
  v_more boolean := false;
  v_parts integer := 0;
  v_notified integer := 0;
begin
  -- One run at a time. A second caller waits here, then reads the marker the
  -- first one left.
  select c.checked_xact into v_from
    from private.followed_seller_notice_cursor c
   where c.one_row
     for update;

  -- The first run ever: the marker starts here and nothing is announced, so
  -- no part listed before the job existed reaches anyone. Two first runs at
  -- once: the second waits on the first's row and adds nothing.
  if not found then
    insert into private.followed_seller_notice_cursor (checked_xact)
    values (private.snapshot_xmin())
    on conflict (one_row) do nothing;
    return jsonb_build_object('parts', 0, 'notified', 0, 'more', false);
  end if;

  -- Every transaction below this has finished; one still open is at or above it.
  v_to := private.snapshot_xmin();
  if v_to <= v_from then
    return jsonb_build_object('parts', 0, 'notified', 0, 'more', false);
  end if;

  -- A run reads at most v_max parts, so a backlog cannot outgrow the time a
  -- call is allowed: the range ends before the transaction holding part
  -- v_max + 1. One transaction's parts are never split, so one that listed
  -- more than v_max is read whole.
  select s.x into v_cut
    from (
      select l.published_xact as x
        from public.listings l
       where l.status = 'active'
         and l.published_xact >= v_from and l.published_xact < v_to
       order by l.published_xact
      offset v_max limit 1
    ) s;
  if v_cut is not null then
    v_to := case when v_cut > v_from then v_cut else v_cut + 1 end;
    v_more := true;
  end if;

  select count(*) into v_parts
    from public.listings l
   where l.status = 'active'
     and l.published_xact >= v_from and l.published_xact < v_to;

  with fresh as (
    -- For sale now, first put on sale inside the range, seller in good standing.
    select l.id, l.seller_id, l.title, l.published_at, s.username,
           -- public.actor_name's wording.
           coalesce(s.display_name, '@' || s.username, 'Someone') as seller_name
      from public.listings l
      join public.profiles s on s.id = l.seller_id
     where l.status = 'active'
       and l.published_xact >= v_from and l.published_xact < v_to
       and s.suspended_at is null
  ),
  told as (
    select f.follower_id, n.id, n.seller_id, n.title, n.username, n.seller_name,
           count(*) over (partition by f.follower_id, n.seller_id) as parts,
           row_number() over (partition by f.follower_id, n.seller_id order by n.published_at desc, n.id desc) as rn
      from fresh n
      join public.follows f on f.target_type = 'profile' and f.target_id = n.seller_id
      join public.profiles m on m.id = f.follower_id
     where f.follower_id <> n.seller_id
       -- Following when the part went on sale: a member who follows afterwards
       -- has just seen the store.
       and f.created_at <= n.published_at
       and m.suspended_at is null
       -- On unless exactly false, as prefEnabled() reads it.
       and (m.notification_prefs -> 'followed_sellers') is distinct from 'false'::jsonb
       and not exists (
         select 1 from public.member_blocks b
          where (b.blocker_id = f.follower_id and b.blocked_id = n.seller_id)
             or (b.blocker_id = n.seller_id and b.blocked_id = f.follower_id)
       )
  ),
  notice as (
    -- One per follower and seller: the count is all of the seller's new parts,
    -- the body names the newest three, the record keeps the newest ten
    -- (notifications.listing_refs holds at most ten).
    select t.follower_id, t.seller_id,
           max(t.parts) as parts,
           max(t.seller_name) as seller_name,
           max(t.username) as username,
           (array_agg(t.id order by t.rn))[1] as newest_id,
           (array_agg(t.title order by t.rn))[1] as newest_title,
           string_agg(t.title, ' · ' order by t.rn) filter (where t.rn <= 3) as newest_titles,
           jsonb_agg(jsonb_build_object('id', t.id, 'seller_id', t.seller_id, 'title', t.title) order by t.rn)
             filter (where t.rn <= 10) as refs
      from told t
     group by t.follower_id, t.seller_id
  ),
  written as (
    insert into public.notifications (user_id, kind, section, title, body, href, actor_id, target_id, listing_refs)
    select n.follower_id, 'followed_seller_listing', 'marketplace',
           case when n.parts = 1 then n.seller_name || ' listed a new part: ' || n.newest_title
                else n.seller_name || ' listed ' || n.parts || ' new parts' end,
           -- One part is named by the title; several are named here.
           case when n.parts = 1 then null else n.newest_titles end,
           -- One part: the part. Several: the seller's store, newest first.
           case when n.parts = 1 or n.username is null then '/listings/' || n.newest_id
                else '/u/' || n.username || '?view=parts' end,
           n.seller_id,
           case when n.parts = 1 or n.username is null then n.newest_id else n.seller_id end,
           n.refs
      from notice n
    returning 1
  )
  select count(*) into v_notified from written;

  update private.followed_seller_notice_cursor
     set checked_xact = v_to, updated_at = now()
   where one_row;

  return jsonb_build_object('parts', v_parts, 'notified', v_notified, 'more', v_more);
end;
$function$;

revoke all on function public.deliver_followed_seller_notices(integer) from public, anon, authenticated;
grant execute on function public.deliver_followed_seller_notices(integer) to service_role;

comment on function public.deliver_followed_seller_notices(integer) is
  'The followed-seller notice job''s one call (PRD 2026-12 B-2): for parts first put on sale since the marker and for sale now, writes one notice per follower and seller with the count and the newest ten parts, and moves the marker, in one transaction. Its first run only places the marker. Never a member''s own parts, a suspended member on either side, either side of a block, a member with the switch off, or a car follow. Returns parts read, notices written and whether more are waiting. Server only.';

-- 4. Whose words the notice carries ---------------------------------------------
-- The seller's name is in the title and their listing titles are in the body
-- and the record: the seller's words, so the kind is 'actor' and the notice's
-- actor is the seller. When the seller leaves, scrub_member_notices rewrites
-- the title, blanks the body, drops the link (their store or their part, both
-- gone) and clears the record of them.
create or replace function private.notification_member_text(p_kind text)
 returns text
 language sql
 immutable
 set search_path to 'pg_catalog', 'pg_temp'
as $function$
  select case
    when p_kind in ('follow', 'car_follow', 'save', 'listing_save', 'comment', 'reaction', 'review', 'question', 'message',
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
                    'report_reviewed', 'post_removed', 'comment_removed', 'listing_removed', 'car_hidden', 'car_restored',
                    'account_suspended', 'account_restored', 'password_changed', 'copyright_takedown', 'policy_updated',
                    'admin_action',
                    'payout_setup_reminder', 'order_partially_refunded', 'dispatch_reminder') then 'none'
  end;
$function$;

create or replace function private.scrub_member_notices(p_user uuid, p_username text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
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
           when nt.kind = 'car_follow' then left_drvn || ' is following your build'
           when nt.kind in ('save', 'listing_save') then left_drvn || ' saved this'
           when nt.kind = 'comment' then left_drvn || ' commented on your update'
           when nt.kind = 'reaction' then left_drvn || ' reacted to your update'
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
