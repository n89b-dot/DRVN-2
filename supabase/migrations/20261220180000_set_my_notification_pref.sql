-- 20261220180000: a notification switch sets its own preference, on its own.
--
-- Settings saved a member's notification preferences by writing the whole
-- set each time a switch moved, so with Settings open in two tabs, a change
-- in one could be put back by a save from the other. public.
-- set_my_notification_pref(key, on) sets one key inside the caller's own
-- notification_prefs, merged under the row's lock, and leaves every other
-- key as it stands. Security definer because members can write the column
-- but not read it (my_notification_prefs, N62); it only ever touches the
-- caller's own row. Changes no row.

create or replace function public.set_my_notification_pref(p_key text, p_on boolean)
returns boolean
language sql
security definer
set search_path to 'public', 'pg_temp'
as $$
  update public.profiles p
     set notification_prefs = coalesce(p.notification_prefs, '{}'::jsonb) || jsonb_build_object(p_key, p_on)
   where p.id = (select auth.uid())
     and p_key ~ '^[a-z][a-z_]{0,39}$'
     and p_on is not null
  returning true;
$$;

comment on function public.set_my_notification_pref(text, boolean) is
  'Sets one of the caller''s own notification preferences and leaves the rest as they stand; true when it was set (20261220180000).';

revoke all on function public.set_my_notification_pref(text, boolean) from public, anon;
grant execute on function public.set_my_notification_pref(text, boolean) to authenticated, service_role;
