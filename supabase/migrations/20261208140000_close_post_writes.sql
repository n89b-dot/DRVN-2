-- Posting is off: nobody can write a post, a comment or a reaction, save a
-- post or report one (PRD 2026-12 N-3, W-6, W-7; build plan step 2, findings
-- B1, B5, B6 and G1). Neil's ruling, 7 December 2026: the database is closed
-- to these writes, not only the pages.
--
-- Closes writes and nothing else. No table, column, row or read is touched:
-- Home, the feed and the post pages still read posts until steps 3 and 4, the
-- posts themselves are deleted in step 5 and the tables are dropped in step 6.
--
--   1. Members and visitors lose insert, update and delete on the five post
--      tables. Select stays: the feed view runs with the caller's rights.
--   2. The row policies that allowed those writes are dropped.
--   3. write_activity_post and sync_activity_post_listings, the two functions
--      that wrote a post, are dropped.
--   4. The triggers that sent "replied to your update" and "reacted to your
--      update", and the two write quotas, are dropped with their functions.
--   5. Saving a post is refused: by set_social_relationship, and by the check
--      on the saves table itself, for a new save and a changed one. That
--      check let through any kind it did not recognise, and a member can
--      write to saves directly, so the post branch is replaced by a refusal,
--      not removed. notify_on_save no longer words a saved post. Posts
--      already saved go when the posts are deleted (step 5).
--   6. A report can be filed on a listing, a member or a car only. Reports
--      already filed on posts and replies are deleted in step 5.
--   7. The agent's "draft a car update" job leaves the audit vocabulary.
--
-- Safe against the app before this file: it can no longer post, comment,
-- react, save a post or report one (each is refused with an error it already
-- shows), and everything it reads is unchanged. The app from the same pull
-- request offers none of those.

-- 1. Table writes ------------------------------------------------------------
revoke insert, update, delete on table
  public.activity_posts,
  public.activity_comments,
  public.activity_reactions,
  public.activity_images,
  public.activity_post_listings
from anon, authenticated;

-- 2. Write policies ----------------------------------------------------------
drop policy "authors insert activity" on public.activity_posts;
drop policy "authors update activity" on public.activity_posts;
drop policy "authors delete activity" on public.activity_posts;
drop policy "suspended members don't post" on public.activity_posts;
drop policy "suspended members don't edit posts" on public.activity_posts;

drop policy "users create comments" on public.activity_comments;
drop policy "authors update comments" on public.activity_comments;
drop policy "authors delete comments" on public.activity_comments;
drop policy "post authors delete comments" on public.activity_comments;
drop policy "suspended members don't reply" on public.activity_comments;

-- Both were "for all". Reading is still allowed by "reactions follow post
-- visibility" and "activity images follow post".
drop policy "users manage own reactions" on public.activity_reactions;
drop policy "authors manage activity images" on public.activity_images;

-- 3. The writer functions ----------------------------------------------------
drop function public.write_activity_post(text, uuid, uuid, text, jsonb, text[], text, text, uuid[]);
drop function public.sync_activity_post_listings(uuid, uuid[]);

-- 4. Notifications and quotas for comments and reactions ---------------------
drop trigger activity_comments_notify on public.activity_comments;
drop trigger activity_reactions_notify on public.activity_reactions;
drop trigger activity_comments_write_quota on public.activity_comments;
drop trigger activity_reactions_write_quota on public.activity_reactions;
drop function public.notify_on_activity_comment();
drop function public.notify_on_activity_reaction();

-- 5. Saving a post -----------------------------------------------------------
create or replace function public.set_social_relationship(p_kind text, p_target_type text, p_target_id uuid, p_active boolean)
 returns boolean
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if p_target_id is null or p_active is null then
    raise exception 'Target and desired state are required' using errcode = '22023';
  end if;

  if p_kind = 'save' and p_target_type in ('listing', 'car', 'profile') then
    if p_active then
      insert into public.saves(user_id, target_type, target_id)
      values(uid, p_target_type, p_target_id)
      on conflict(user_id, target_type, target_id) do nothing;
    else
      delete from public.saves
      where user_id = uid and target_type = p_target_type and target_id = p_target_id;
    end if;
  elsif p_kind = 'like' and p_target_type in ('listing', 'car') then
    if p_active then
      insert into public.likes(user_id, target_type, target_id)
      values(uid, p_target_type, p_target_id)
      on conflict(user_id, target_type, target_id) do nothing;
    else
      delete from public.likes
      where user_id = uid and target_type = p_target_type and target_id = p_target_id;
    end if;
  elsif p_kind = 'follow' and p_target_type in ('car', 'profile') then
    if p_active then
      insert into public.follows(follower_id, target_type, target_id)
      values(uid, p_target_type, p_target_id)
      on conflict(follower_id, target_type, target_id) do nothing;
    else
      delete from public.follows
      where follower_id = uid and target_type = p_target_type and target_id = p_target_id;
    end if;
  else
    raise exception 'Unsupported social relationship' using errcode = '22023';
  end if;

  return p_active;
end;
$function$;

create or replace function public.social_target_must_exist()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
begin
  if new.target_type = 'listing' then
    perform 1 from public.listings l where l.id = new.target_id for key share;
  elsif new.target_type = 'car' then
    perform 1 from public.cars c where c.id = new.target_id for key share;
  elsif new.target_type = 'post' then
    -- Posting is off (December 2026). Refused here and not left to the branch
    -- below, which lets through what it does not recognise: the saves table
    -- still lists 'post' until the post tables are dropped.
    raise exception 'Posts can no longer be saved' using errcode = '22023';
  elsif new.target_type = 'profile' then
    perform 1 from public.profiles pr where pr.id = new.target_id for key share;
  else
    -- Each table's own check says which kinds it takes.
    return new;
  end if;
  if not found then
    raise exception 'That is no longer there' using errcode = '23503';
  end if;
  return new;
end;
$function$;

create or replace function public.notify_on_save()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_owner uuid;
  v_href text;
  v_title text;
  v_kind text := 'save';
  -- A saved *part* is market interest, not someone admiring your build. The PRD
  -- keeps the two columns separate, and the two have different preferences.
  v_section text := 'engagement';
begin
  if new.target_type = 'car' then
    select c.owner_id, '/cars/' || c.slug into v_owner, v_href
    from public.cars c where c.id = new.target_id;
    v_title := public.actor_name(new.user_id) || ' saved your build';
  elsif new.target_type = 'listing' then
    select l.seller_id, '/listings/' || l.id into v_owner, v_href
    from public.listings l where l.id = new.target_id;
    v_title := public.actor_name(new.user_id) || ' saved your part';
    v_kind := 'listing_save';
    v_section := 'marketplace';
  elsif new.target_type = 'profile' then
    v_owner := new.target_id;
    v_title := public.actor_name(new.user_id) || ' saved your profile';
    select '/u/' || username into v_href from public.profiles where id = new.user_id;
  end if;

  -- Unknown target or vanished owner: the save still stands, silently.
  if v_owner is not null then
    perform public.notify(v_owner, v_kind, v_section, v_title, null, v_href, new.user_id);
  end if;
  return new;
end;
$function$;

-- 6. Reports -----------------------------------------------------------------
drop policy "users file reports" on public.reports;
create policy "users file reports" on public.reports
  as permissive
  for insert
  to public
  with check (
    (select auth.uid()) = reporter_id
    and subject_type in ('listing', 'user', 'car')
  );

-- 7. The agent's job names ---------------------------------------------------
create or replace function public.agent_audit_vocabulary(p_list text)
 returns text[]
 language sql
 immutable
 set search_path to 'public', 'pg_temp'
as $function$
  select case p_list
    when 'tool' then array['search_parts', 'browse_marketplace', 'read_listing_messages', 'read_listing', 'read_my_car', 'read_product',
                           'fitment_evidence', 'price_comparables', 'list_my_cars', 'read_part_link', 'propose_build_change', 'draft_build_list',
                           'find_parts_to_list', 'draft_listing_from_photos', 'move_offer', 'set_agent_limits', 'unknown_tool']
    when 'id_key' then array['listingId', 'carId', 'replacesModId', 'modId', 'modIds', 'offerId', 'proposalId']
    when 'code' then array['not_allowed', 'invalid_input', 'invalid_output', 'failed', 'stopped']
    when 'turn' then array['ok', 'ai_disabled', 'model_error', 'refused', 'incomplete', 'not_allowed', 'spend_cap', 'paused', 'suspended', 'timeout']
  end;
$function$;
