# DRVN search

> How search works, end to end — approachable, not mysterious. There is one
> place results are shown, the Marketplace, and one field that leads there:
>
> - **Marketplace search** — transactional inventory retrieval.
>   Code: `src/lib/marketplace/search/` and the `q` branch of
>   `src/lib/marketplace/query.ts`.
> - **The search field and its suggestions** — on every page, and they find
>   parts, then sellers, then cars (PRD 2026-12 N-2). Code:
>   `src/app/api/search/suggest/` and `src/lib/search/`, which is also where
>   the id search and indexing for cars and members live.
>
> Explore and its search are gone (December 2026). `/explore` answers with a
> redirect to the Marketplace that carries the search words and the filters
> the Marketplace also has (`exploreRedirectHref` in
> `src/lib/marketplace/state.ts`); posts are no longer searched or indexed.

## The one rule

PostgreSQL is canonical truth. A search provider only ever produces a **ranked
candidate id set**; the normal Postgres query then applies every filter and
the sort on top. No commerce decision — pricing, availability, reservation —
ever reads an index, and no visibility decision trusts an index either:
every row is read again under the row policies before it is shown.

## Marketplace: two lanes

One search box, two behaviors, split by a pure classifier
(`search/normalize.ts`, unit-tested against the brief's examples):

- **Human discovery** — `mk8 intake`, `bilstein b16`, `golf r downpipe`.
  Multi-word or low-digit terms. **Word-wise, not phrase-wise** (the pg_trgm
  RPC `search_listing_ids`, rewritten in migration 0048): each word matches
  independently against title, description, compatibility notes or the
  category slug, and a word with no direct hit can still match by
  word-similarity against the title (≥ 0.45), so `garret turbo` forgives the
  missing *t*. Ranking: more matched words first, then direct title hits,
  then whole-query title similarity. Digit-bearing words also union in
  identifier candidates, so `bilstein b16` still hits part numbers.
- **Identifier discovery** — `11427566327`, `11-42-7-566-327`, `CP9660-2S4`.
  A single token with ≥5 alphanumerics and ≥2 digits. **Never
  fuzzy-corrected**: a typo in a part number must not "helpfully" match a
  different part. Matching is an exact substring over compact forms.

### Part-number normalization

Both sides normalize to the *compact form*: lowercase, every non-alphanumeric
stripped. Listings store it as the generated column
`listings.part_number_compact` (0033); seller-supplied alternates live in
`listing_part_numbers.number_compact` (0042). `11-42-7-566-327` and
`11427566327` are the same search.

### Aliases & interchange

`part_number_links` (0042) is an **internal** graph of typed relationships
(`alternate`, `supersedes`, `superseded_by`, `aftermarket_equivalent`,
`interchange`, `same_product`). The identifier lane expands a queried compact
one hop through the graph, so an old OEM number finds a listing entered under
its successor. Users never see or manage the graph; rows are written by
imports/admin tooling (service-role only), each with internal source metadata.

## Cars and members: one family per ranking

The suggestions also name sellers and cars. Each family is **ranked within
itself** — one relevance score cannot honestly compare a person, a car and a
listing — and each has its own word-wise pg_trgm function, mirroring
`search_listing_ids`' shape, with visibility enforced *inside* the function
(they're called through the service-role client):

- **`search_car_ids`** (0057) — public cars only. Matches name,
  make/model/year, tags, about, and the structured installed-mod text (brand,
  product, part number from `mod_items`) — so `Bilstein B16 Golf R` finds a
  car through a mod.
- **`search_seller_ids`** (20261208130000) — members whose username or
  display name matches and who have a part for sale. `@kaito` and `kaito`
  both work (the `@` is stripped). Suspended and nameless profiles never
  surface. **Never** location, garage contents, follower data — members
  are discoverable by identity, not queryable as a people directory.
- **`search_profile_ids`** (0057) — the older identity search over every
  member, selling or not. The provider can still answer with it, but no page
  asks: the suggestions use `search_seller_ids`.

`search_listing_ids` matches `listings.brand` alongside the title, part
number and description (M-6, migration 190000): brand is a column, a facet
(`marketplace_brand_counts`) and a saved-search key, and adding it to the
query without adding it to `SAVED_SEARCH_KEYS` would have made saved searches
silently drop the refinement and their alerts over-match.

`search_update_ids` (0057) searched posts for Explore and was dropped with
the posts (`20261208160000`). The search queue no longer knows a post: the
`update` family is out of the queue's functions, the job and the engine's
collections, and an engine that still holds `drvn-updates` has it removed the
next time the job runs. `activity_post_search_text` went with the post
tables (`20261208180000`).

### Suggestions

`GET /api/search/suggest?q=` returns at most 3 parts, 3 sellers and 3 cars,
in that order, as direct destinations (PRD 2026-12 N-2). No posts, and no
member who sells nothing.

- **Parts** are for sale only, with the price. The part search answers with
  parts for sale and cuts to three in the database
  (`search_listings_for_sale`), so a sold or reserved match never takes one
  of the three places.
- **Sellers** are members whose username or display name matches and who
  have a part for sale, with how many (`search_seller_ids`, read through
  `src/lib/search/sellers.ts`).
- **Cars** are public cars (`search_car_ids`).

Every group is public, the same for a signed-out visitor, so the endpoint
reads no session at all. Each id search applies its own read rule and the
rows are read again under the row policies before anything is shown. A part
whose source car is private is still named; only the link to that car is
withheld. The client is `SuggestingSearchField`
(`src/components/ui/search-suggest.tsx`): ARIA combobox over the `.combo`
popover, ≥2-character threshold enforced on both sides, 150 ms debounce,
stale requests aborted, Enter without a selection submits the GET form.
The client holds the same order (parts, sellers, cars) whatever arrives,
shows two per group below 640px, and always ends on a pinned "Search for …"
option that submits the form. Suggestions orient; the results page answers.

From 901px the field is in the top bar on every page, labelled "Search
parts", and opens `/marketplace` on the words typed. On the Marketplace the
bar's field is that page's search: it shows the current words, a new search
keeps the category, the car and the filters already chosen, and the page's
own field is not drawn at the widths where the bar's is. On a phone (900px
and down) the top bar has no search, so it is the same on every page: Home,
the Marketplace and the front door draw the field themselves, and the bottom
bar reaches the Marketplace from every other page. The two "page not found"
screens carry the same field.

## Providers

Both surfaces use the same seam: `searchIds(...)` returns ranked ids (`[]` =
genuinely nothing) or `null` = "can't answer" → the caller falls through to
its own `ilike` lane. Search can degrade; it cannot break the product.

- **postgres** — always available (`marketplace/search/postgres.ts` for
  parts, `search/postgres.ts` for cars and members). **Typesense is
  optional; Postgres search is first-class and must stay correct on its
  own.**
- **typesense** — optional, self-hosted, enabled by `TYPESENSE_URL` +
  `TYPESENSE_API_KEY`; shared transport in `src/lib/search/typesense.ts`
  (plain `fetch`, 3 s timeouts, fail-soft). Marketplace keeps the
  `drvn-listings` collection (`num_typos=0` on part numbers — the identifier
  rule; identifier queries are ALWAYS answered by Postgres).
  `search/object-collections.ts` adds `drvn-cars` and `drvn-profiles` —
  one collection per family so rankings stay separate. (`drvn-updates`, the
  old posts collection, is never written or searched; its name is kept only
  in `OBJECT_RETIRED_COLLECTIONS`, so an engine that still holds it has it
  removed the next time the search job runs.) Only public,
  eligible material is ever indexed; engine hits are unioned with Postgres' answer so a
  not-yet-indexed object stays findable; **any failure falls back to
  Postgres**.

## Indexing lifecycle

- **Listings** — `syncListingToSearch(listingId)`
  (`marketplace/search/indexing.ts`) runs fire-and-forget after
  create/edit/status change in the sell actions. Non-active listings are
  deleted from the index.
- **Cars and members** — `syncCarToSearch` / `syncProfileToSearch`
  (`search/indexing.ts`), fire-and-forget from the garage actions
  (create/edit/delete car, mods saved, visibility toggled), profile settings
  and onboarding. Ineligibility deletes: a car flipping private leaves the
  index. Suspension state is applied on the next profile sync or reindex.
- **Never on the critical path** — every sync is `void`-called after the
  mutation succeeds; an index failure is reported, never surfaced.
- **Full rebuilds** — `node scripts/reindex-search.mjs` (listings) and
  `node scripts/reindex-explore.mjs` (cars and members) recreate the
  collections from Postgres and bulk-import. Run after enabling the engine,
  changing a schema, or to recover from corruption. The engine is a
  disposable projection: delete the collection and reindex; nothing else
  references it.

## Result hydration

- Parts → `fetchListings`/`hydrateListingCards` (`src/lib/marketplace/query.ts`).
- Sellers → a narrow profile projection (id, username, display name) and
  the count of parts for sale (`src/lib/search/sellers.ts`) — the complete
  public surface the seller search may touch.
- Cars → slug, make, model and year of a public car, read under the row
  policies in the suggestions route.

## Adding a searchable field or domain

1. Add the column/data to Postgres (the truth).
2. Postgres lane: extend the relevant RPC (0048/0057 pattern — word-wise
   scoring over an explicit blob; keep visibility clauses inside the
   function).
3. Engine: add the field to the collection schema + document type, include
   it in `query_by`, update the sync helper and reindex script.
4. Reindex.
5. For a **new domain**: give it its own RPC, its own collection, its own
   result representation — never merge it into another family's ranking.
   Wire its write paths to a sync helper and the reindex script, and decide
   its privacy projection explicitly before indexing anything.

## Observability

Every first-page search captures coarse analytics
(`src/lib/analytics.ts`): `search_performed` (lane + result count).
Never query text, never account-level
detail — discovery must not become a surveillance dataset. Engine failures
land in monitoring via `reportError` with automatic fallback. Result-click
ranking telemetry is deliberately absent: DRVN has no client-side capture,
and adding one for search wasn't worth the doctrine change.
