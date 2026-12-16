-- Whether Stripe still needs something from a seller (Tuner build 7.2b,
-- the Payouts page). Approved 16 December 2026.
--
-- The Payouts page has one button for a seller's payout setup, and which
-- one it is depends on whether Stripe is waiting on the seller. Until now
-- that was known only on return from Stripe's onboarding, and never stored.
-- This file stores it:
--
--   profiles.payout_requirements_due boolean, nullable, no default.
--     null   nothing has been read from Stripe yet (every row today);
--            the page offers "Check payout setup".
--     true   Stripe's account lists something currently due or past due;
--            the page offers "Finish payout setup", also while payouts
--            are on (Stripe can pause them later).
--     false  nothing is due: Stripe is checking, or the setup is done.
--
-- Written only by the server: on return from Stripe (syncConnectAccount)
-- and on every account.updated webhook (applyAccountUpdate), from the one
-- shared test in src/lib/payments/connect-requirements.ts. Nothing is
-- backfilled; each seller's value fills in on their next sync.
--
-- No client grant: a visitor or a signed-in member can neither read nor
-- update the column (profiles' grants are per column, so a new column has
-- none; the revoke below states it). public.guard_profile_columns() is
-- restated from its newest definition (20261111130000_baseline), with the
-- column added to its payout-setup refusal; nothing else in it changes, its
-- trigger is not touched, and create or replace keeps its grants.
--
-- Order with the app: applied straight after this file's pull request
-- merges, before that app runs against the database. The app writes the
-- column in the same update as payouts_enabled, so on a database without
-- it the Connect sync and the webhook's update would fail (the webhook is
-- retried by Stripe; the return page shows the stored state).

alter table public.profiles add column payout_requirements_due boolean;

comment on column public.profiles.payout_requirements_due is
  'Stripe lists something currently due or past due on the seller''s connected account. Null until first read from Stripe. Written only by the Connect sync and the account.updated webhook (20261218100000).';

revoke select (payout_requirements_due), update (payout_requirements_due)
  on table public.profiles from anon, authenticated;

create or replace function public.guard_profile_columns()
 returns trigger
 language plpgsql
 set search_path to 'public', 'extensions', 'pg_temp'
as $function$
begin
  if public.is_trusted_writer() then
    return new;
  end if;

  if new.profile_type is distinct from old.profile_type then
    raise exception 'profile_type cannot be changed by the account holder'
      using errcode = '42501';
  end if;

  if old.username is not null and new.username is distinct from old.username then
    raise exception 'username cannot be changed once set'
      using errcode = '42501';
  end if;

  if new.payouts_enabled is distinct from old.payouts_enabled then
    raise exception 'payouts_enabled is set by Stripe onboarding, not by the account holder'
      using errcode = '42501';
  end if;

  -- 20261108100000: whether setup has started, and the day-14 restriction,
  -- come from Stripe and the money worker, never the account holder.
  -- 20261218100000: so does whether Stripe still needs something.
  if new.payout_details_submitted is distinct from old.payout_details_submitted
     or new.payout_restricted_at is distinct from old.payout_restricted_at
     or new.payout_requirements_due is distinct from old.payout_requirements_due then
    raise exception 'payout setup state is set by Stripe onboarding, not by the account holder'
      using errcode = '42501';
  end if;

  if new.stripe_account_id is distinct from old.stripe_account_id
     or new.stripe_customer_id is distinct from old.stripe_customer_id then
    raise exception 'Stripe account references are managed server-side'
      using errcode = '42501';
  end if;

  if new.suspended_at is distinct from old.suspended_at
     or new.suspended_reason is distinct from old.suspended_reason then
    raise exception 'suspension is managed by moderation'
      using errcode = '42501';
  end if;

  return new;
end;
$function$;
