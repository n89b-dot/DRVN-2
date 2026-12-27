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
-- spaces, exactly as `foldBrand` decides it. "Ohlins Racing" is another name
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
--   saved_searches.params a saved search's brand, so its alerts go on finding
--                         the parts: the Marketplace matches the brand as
--                         stored, whatever its capitals, and a saved "ohlins"
--                         would stop matching parts now stored as "Öhlins".
--                         The search's own name is the member's and is left.
--
-- What follows by itself, from triggers and jobs already in place:
--   - each rewritten listing and build line is queued for search again;
--   - the Marketplace's brand counts (the suggestions) are recounted by
--     their own job within a minute;
--   - a merge across an accent changes the key the parts catalogue files a
--     part number under ("ohlins" to "öhlins"). The rewritten rows are queued
--     for it, and its next run files the number under the new key, with every
--     rewritten listing and build line. The entry under the old key stays,
--     with no part left under it; this deletes no catalogue entry. A merge
--     of capitals or spaces changes no key.
--
-- Deletes nothing and changes no table, function or policy. On a database
-- with one spelling for every brand, and on an empty one, it changes nothing.
-- Running it twice changes nothing the second time. A listing's and a build
-- line's updated_at move, as for any edit.

-- `foldBrand`, in SQL: accents off (NFD, then the combining marks), every
-- run of spaces to one, none at the ends, lower case. A brand that is
-- nothing but spaces folds to null and is left alone.
create function pg_temp.brand_fold(p_brand text) returns text
language sql immutable as $$
  select nullif(lower(btrim(regexp_replace(
    regexp_replace(normalize(p_brand, NFD), '[\u0300-\u036F\u1AB0-\u1AFF\u1DC0-\u1DFF\u20D0-\u20FF\uFE20-\uFE2F]+', '', 'g'),
    '[\s\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'), ' ')), '')
$$;

-- A spelling as it is stored once kept: composed characters, single spaces,
-- none at the ends. Capitals and accents are the seller's.
create function pg_temp.brand_tidy(p_brand text) returns text
language sql immutable as $$
  select btrim(regexp_replace(normalize(p_brand, NFC),
    '[\s\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+', ' ', 'g'), ' ')
$$;

-- The one spelling kept for each brand in use.
create temp table brand_spelling on commit drop as
with used as (
  select l.brand, l.status = 'active' as for_sale from public.listings l where l.brand is not null
  union all
  select m.brand, false from public.mod_items m where m.brand is not null
),
counted as (
  select pg_temp.brand_fold(u.brand) as fold,
         pg_temp.brand_tidy(u.brand) as spelling,
         count(*) filter (where u.for_sale) as for_sale,
         count(*) as total
  from used u
  group by 1, 2
)
select distinct on (c.fold) c.fold, c.spelling
from counted c
where c.fold is not null
order by c.fold,
         c.for_sale desc,
         c.total desc,
         (c.spelling <> lower(c.spelling)) desc,
         (normalize(c.spelling, NFD) ~ '[\u0300-\u036F]') desc,
         c.spelling collate "C";

create unique index on brand_spelling (fold);

-- Every stored spelling that is not the kept one, and what it becomes. The
-- rewrites below then find their rows by the stored brand, not by folding
-- every row again.
create temp table brand_variant on commit drop as
select u.brand as was, s.spelling as becomes
from (
  select l.brand from public.listings l where l.brand is not null
  union
  select m.brand from public.mod_items m where m.brand is not null
) u
join brand_spelling s on s.fold = pg_temp.brand_fold(u.brand)
where u.brand <> s.spelling;

create unique index on brand_variant (was);
analyze brand_variant;

update public.listings l
   set brand = v.becomes
  from brand_variant v
 where l.brand = v.was
   and l.status <> 'reserved';

update public.mod_items m
   set brand = v.becomes
  from brand_variant v
 where m.brand = v.was;

update public.saved_searches s
   set params = jsonb_set(s.params, '{brand}', to_jsonb(w.spelling))
  from brand_spelling w
 where jsonb_typeof(s.params -> 'brand') = 'string'
   and pg_temp.brand_fold(s.params ->> 'brand') = w.fold
   and (s.params ->> 'brand') <> w.spelling;
