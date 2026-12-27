-- One brand, one spelling: the spellings saved before 26 December are merged.
--
-- Since 26 December 2026 a typed brand is saved in the spelling DRVN already
-- has: "ohlins", "ÖHLINS" and " Öhlins " are all saved as "Öhlins" when that
-- is how it is listed (src/lib/marketplace/brands.ts, `foldBrand` and
-- `snapBrand`). That left the parts saved before it. Where two spellings of
-- one brand were already there, both stayed, each with its own parts, and
-- both were still suggested. Neil's ruling of 26 December: merge them, once.
--
-- Two spellings are one brand when they differ only by capitals, accents and
-- spaces, as `foldBrand` decides it for Latin, Greek and Cyrillic letters.
-- (For other scripts `foldBrand` also drops marks this leaves on, so this
-- merges a little less there, never more.) "Ohlins Racing" is another name
-- and is left alone. There is still no curated list of brands.
--
-- The spelling kept for a brand is the one `snapBrand` already saves new
-- parts under: the one with the most parts for sale. Then, to settle a tie:
-- the one used most across every listing and build line, one with a capital,
-- one with an accent, and last the first by byte order, so the same data
-- always gives the same answer. The kept spelling is stored tidied: single
-- spaces, none at the ends.
--
-- What is rewritten:
--   listings.brand        every listing except one held by a checkout
--                         (reserved), whose row is left alone until the hold
--                         ends. A sold listing's brand is rewritten too: the
--                         order keeps its own frozen copy of what was bought.
--   mod_items.brand       every build line.
--   saved_searches        a saved search's brand (in params), so its alerts
--                         go on finding the parts: the Marketplace matches
--                         the brand as stored, whatever its capitals but not
--                         its accents, and a saved "ohlins" would stop
--                         matching parts now stored as "Öhlins". DRVN built
--                         the search's name from its filters, the brand last
--                         (saved-search-name.ts); where the name still ends
--                         with the old spelling, it ends with the new one.
--
-- What follows by itself, from triggers and jobs already in place:
--   - each rewritten listing and build line is queued for search again;
--   - the Marketplace's brand counts (the suggestions) are recounted by
--     their own job within a minute;
--   - a merge across an accent changes the key the parts catalogue files a
--     part number under ("ohlins" to "öhlins"). The rewritten rows are queued
--     for it, and its next run files the number under the new key, with every
--     rewritten listing and build line. A merge of capitals or spaces changes
--     no key.
--
-- Known and left as it is:
--   - After a merge across an accent the catalogue has two entries for the
--     part number, the old key's and the new one's. An order keeps the brand
--     as it was bought, so sales made under the old spelling stay under the
--     old entry, and price comparables for the merged parts no longer count
--     them (price_comparables reads the order's own copy). So do part-number
--     links staff scoped to the old key. Mending that means a catalogue key
--     that ignores accents, which is its own change.
--   - A brand with nothing for sale under any spelling is merged to the one
--     used most in drafts, sold listings and build lines. A new listing only
--     snaps to a spelling with parts for sale, so the next seller may still
--     type a second spelling of it.
--   - A member who saved the same search under two spellings of a brand now
--     has two searches that are the same. Neither is deleted.
--   - An editor open on a rewritten listing or build line when this runs is
--     told once that the row changed, as after any other edit to it.
--
-- Deletes nothing and changes no table, function or policy. On a database
-- where every brand has one spelling with no stray spaces, and on an empty
-- one, it changes nothing.
-- Running it twice changes nothing the second time. A listing's and a build
-- line's updated_at move, as for any edit.
--
-- The three rewrites are one statement, so they share one reading of which
-- spelling is kept and land together, whether the file is applied in one
-- transaction (the migration runner) or a statement at a time (CI's guard
-- job). It makes no working table. The two helper functions are temporary
-- and go when the session that applied this ends.
--
-- A search saved under an old spelling in the instant this runs is not seen
-- by it. Running the file again picks it up.

-- `foldBrand`, in SQL: accents off (NFD, then the combining marks), every
-- run of spaces to one, none at the ends, lower case. A brand that is
-- nothing but spaces folds to null and is left alone.
create or replace function pg_temp.brand_fold(p_brand text) returns text
language sql immutable as $$
  select nullif(lower(btrim(regexp_replace(
    regexp_replace(normalize(p_brand, NFD), '[\u0300-\u036F\u0483-\u0489\u1AB0-\u1AFF\u1DC0-\u1DFF\u20D0-\u20FF\uFE20-\uFE2F]+', '', 'g'),
    '[\s\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'), ' ')), '')
$$;

-- A spelling as it is stored once kept: composed characters, single spaces,
-- none at the ends. Capitals and accents are the seller's.
create or replace function pg_temp.brand_tidy(p_brand text) returns text
language sql immutable as $$
  select btrim(regexp_replace(normalize(p_brand, NFC),
    '[\s\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'), ' ')
$$;

-- The one spelling kept for each brand in use, every stored spelling that is
-- not it, and the three rewrites. Spellings that differ only by spaces are
-- counted as one. The rewrites find their rows by the stored brand, not by
-- folding every row again.
with spelling as materialized (
  select distinct on (c.fold) c.fold, c.spelling
  from (
    select pg_temp.brand_fold(u.brand) as fold,
           pg_temp.brand_tidy(u.brand) as spelling,
           count(*) filter (where u.for_sale) as for_sale,
           count(*) as total
    from (
      select l.brand, l.status = 'active' as for_sale from public.listings l where l.brand is not null
      union all
      select m.brand, false from public.mod_items m where m.brand is not null
    ) u
    group by 1, 2
  ) c
  where c.fold is not null
  order by c.fold,
           c.for_sale desc,
           c.total desc,
           (c.spelling <> lower(c.spelling)) desc,
           (normalize(c.spelling, NFD) ~ '[\u0300-\u036F]') desc,
           c.spelling collate "C"
),
variant as materialized (
  select u.brand as was, w.spelling as becomes
  from (
    select l.brand from public.listings l where l.brand is not null
    union
    select m.brand from public.mod_items m where m.brand is not null
  ) u
  join spelling w on w.fold = pg_temp.brand_fold(u.brand)
  where u.brand <> w.spelling
),
-- A listing reserved by a checkout in progress is left alone.
relisted as (
  update public.listings l
     set brand = v.becomes
    from variant v
   where l.brand = v.was
     and l.status <> 'reserved'
  returning 1
),
rebuilt as (
  update public.mod_items m
     set brand = v.becomes
    from variant v
   where m.brand = v.was
  returning 1
),
-- A saved search's brand, and the end of its name where that is the brand.
researched as (
  update public.saved_searches s
     set params = jsonb_set(s.params, '{brand}', to_jsonb(w.spelling)),
         name = case
           when right(s.name, char_length(s.params ->> 'brand')) = (s.params ->> 'brand')
             then left(left(s.name, char_length(s.name) - char_length(s.params ->> 'brand')) || w.spelling, 120)
           else s.name
         end
    from spelling w
   where jsonb_typeof(s.params -> 'brand') = 'string'
     and pg_temp.brand_fold(s.params ->> 'brand') = w.fold
     and (s.params ->> 'brand') <> w.spelling
  returning 1
)
select (select count(*) from relisted) as listings_rewritten,
       (select count(*) from rebuilt) as build_lines_rewritten,
       (select count(*) from researched) as saved_searches_rewritten;
