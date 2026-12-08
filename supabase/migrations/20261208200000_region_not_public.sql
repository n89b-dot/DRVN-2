-- A member's region is no longer public (PRD 2026-12 §8, Neil's ruling of
-- 7 December 2026; build plan step 7, finding F7).
--
-- The region a member once entered in Settings only ever fed Home's Local
-- tab, which is gone. Settings no longer asks for it and no page shows it.
-- What members entered is kept, and after this file it is no longer readable
-- through the API by visitors or by other members. The member's own copy is
-- in their account export, which the server reads; account deletion clears
-- it as before. The member's right to write the column stays: changing their
-- country clears a region that belonged to the old one.
--
-- Changes one right. Drops nothing and changes no row.
--
-- Order with the app: AFTER the app that no longer reads the column is what
-- is running (the pull request before this one). The Settings page of the
-- app before it selects profiles.region as the signed-in member and fails
-- to load once this is applied.

revoke select (region) on table public.profiles from anon, authenticated;
