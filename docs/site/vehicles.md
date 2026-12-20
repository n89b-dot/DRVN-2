# Vehicle identity & fitment

> The vehicle catalog, the car picker, and how fitment stays lightweight.
> Code: `src/lib/vehicles/`, `supabase/migrations/0041`, `0025`, `20261020100000` (generations), `20261020110000`–`140000` (part keys, products, fitment evidence, comparables).

## The canonical model

`catalog_makes` / `catalog_models` (0041) are DRVN-owned identity: DRVN
primary keys, with *references* to the sources that populated them. External
ids are never primary keys, so a new source is a column, not a migration of
everything.

Cars carry both:

- **References** — `cars.catalog_make_id` / `catalog_model_id` /
  `identity_source` (`picker` | `vin` | `manual`).
- **Display snapshots** — `cars.make/model/year` stay frozen strings, so an
  upstream catalog rename can never rewrite what a build page has always said.

Cars that predate the catalog, or were typed by hand, were given references
by `20260928181000`: make by case-insensitive exact name; model by exact
name, else the longest catalog model the car's model starts with ("M4
Competition" → M4). No model match leaves the car make-only. Only cars with
no make reference were touched, so an id a member picked is never
overridden. Marketplace's "Parts for my …" and the vehicle picker need these
references; with no main car set, the shortcut offers the newest car.

## Generations (B1)

One level below the model, and no further: `vehicle_generations`
(`20261020100000`) holds each generation of a catalog model — what
enthusiasts call it (`Mk8`, `E46`, `R34`, `ND`), the maker's platform code
(`CD`, `992`), and the years it covers. No trims, engines or variants; a
fitment that needs them says so with configuration constraints on the
product fitment instead.

- **Resolved, never guessed.** `cars.generation_id` comes from
  `catalog_model_id` + `year`: exactly one generation of the model covering
  the year, or nothing (`resolve_vehicle_generation`). A car without a year
  resolves only when its model has a single generation.
- **Changeover years are asked, not guessed.** Year ranges are the union of
  production years and main-market model years, so a 2020 Golf R covers both
  the Mk7 and the Mk8 and resolves to nothing. That is where the owner is
  asked: the garage sheet's Next note offers the generations that fit
  (`generationChoicesFor`, `src/lib/vehicles/generation-choices.ts`), and
  `setCarGeneration` writes the choice as the owner — the trigger decides
  whether it fits and marks it theirs.
- **The owner's choice stands** while it still fits the car's model and year
  (`generation_source = 'owner'`); change the year past it and the car
  resolves again. A client can't claim a choice by writing
  `generation_source` — the trigger decides.
- **The catalog moves, cars follow.** Adding, widening or removing a
  generation re-resolves that model's cars (owners' choices that still fit
  are kept). Nothing in vehicle fit or search watches these columns.
- **Curated seed.** No open source carries generations (VehiclesDB stops at
  the model), so the migration seeds ~200 enthusiast generations by hand,
  joined to the catalog by make and model name. A model the catalog doesn't
  hold is skipped; re-running the migration after a catalog import fills it
  in. Corrections are data changes, not code.

## Products and part identity (B1)

A product is **one maker's one part**. Its identity is explicit membership,
`product_part_numbers` (`20261020120000`): the (brand, part number) pairs
that *are* the product. Only three things put a pair in a product:

| Basis | Means |
| --- | --- |
| `brand_and_number` | The same brand and the same number — identical by definition, across spellings (`0280-158-117` = `0280158117`, `BOSCH` = `-Bosch`). |
| `same_product_link` | A `part_number_links` row of kind `same_product` whose two sides each name their brand. |
| `verified` | An admin decided, from the review list at `/admin/products`. |

**Everything else is an edge, never identity.** `alternate`, `supersedes`,
`superseded_by`, `interchange` and `aftermarket_equivalent` links name a
*different* part and stay in `part_number_links` (which also feeds the
search identifier lane, unchanged). Links now carry brand scope on each side,
`confidence`, provenance (`source_ref`, `created_by`) and verification;
confidence never merges anything.

**Keys.** Listings already had `part_number_compact` (0033). Build lines now
have the same generated column plus `brand_key` (`20261020110000`): the brand
lower-cased with everything but letters and digits removed, so the paste
parser's `-Bosch` and a typed `BOSCH` agree, and `Öhlins` keeps its letters.
Records reach their product through the membership on (brand key, number),
never a stored id — a seller who edits either field moves the listing, and a
merge moves every record at once.

**Growth.** `grow_products()` runs in full once as the backfill, then hourly
over what changed since the last run (pg_cron `drvn-grow-products`: the
listings and build lines `product_grow_queue` holds — triggers queue them
when their brand, part number or status changes, never on a price or a view
— plus alternates and links added since, and links touching those numbers) and in full nightly (`drvn-grow-products-full`,
04:47). It makes a product for every brand + number
on a listing (not draft or removed) or build line that no product holds,
applies brand-scoped same-product links, and files what it can't decide in
`product_identity_reviews`:

- **one number, several brands** — different parts sharing a number, or one
  brand spelled two ways (counting only
  identifiers something still points at, so a corrected brand isn't one);
- **no brand** — a known number written without a brand (dismiss only; it
  can't join a product until it has one);
- **link without brands** — a `same_product` link that would join two
  products without saying whose numbers they are;
- **also-known-as clash** — a listing's own alternate number belongs to
  another product of the same brand.

Only a number with a digit, 3–64 characters compacted, starts a product
("kit" in the number box doesn't). Reviews close themselves (`obsolete`) when
the ambiguity goes away. Decisions go through
`resolve_product_identity_review` — a full admin with a fresh TOTP step-up,
audited as `product.merge` / `product.keep_separate` / `product.dismiss`.
Each run's result is kept in `product_grow_runs`; full runs also record
coverage, and the admin page shows the latest.

**Internal.** Products, membership, reviews and runs have no client access,
like `part_number_links`: a product named from a private car's build line
must not be readable as a catalog. Member-facing reads arrive as agent
capabilities.

**The purchase keeps the brand.** The commercial snapshot gains
`part.brand`; `addPurchaseToCar` copies it to the build line. Snapshots from
before the change have no brand and the line gets none, never today's
listing's.

## Fitment evidence (B1)

`listing_fitments` stays one seller's claim about one listing.
`product_fitments` (`20261020130000`) is for claims about a **product**, and
it records what each claim is worth instead of flattening it to "fits":

- **source** — `manufacturer`, `admin`, `community`, `drvn_inference`, with
  `source_ref` (catalogue page, URL) and **`stated_on`** (when the source said
  it, not when it was stored);
- **relationship** — `fits`, `fits_with_modification` (must say what, in
  `notes`), `does_not_fit`;
- **verification** — `unverified`, `verified` (with who and when),
  `disputed`, `retracted` (hidden from reads);
- **configuration constraints** — `engine_codes`, `gearbox_codes`,
  `brake_packages`: plain codes the source used ("EA888 gen3", "DQ381",
  "PCCB"). Null means no constraint; an empty list is refused. No variant
  catalog.

A claim names a catalog model and optionally one of its generations and a
year range; the generation is a composite foreign key with the model, so it
can never belong to another model. Public read (it's product data), written
only by the service role. B1 creates the table; B2 fills it. "Installed on
17 Mk8s" is not a claim — it's a count over build lines, recorded by members,
not verified (B2).

## Price comparables (B1)

`price_comparables(brand, part number, currency = 'USD', exclude listing)`
(`20261020140000`) says what a part sells for and is listed at:

- **Identity first.** The brand + number resolves to its product, and every
  number the product holds counts; before a product exists the pair itself
  is the key. No brand, no answer.
- **Sold** — completed orders only, last 730 days, the price the buyer paid
  (an accepted offer's price), per unit, **net of refunds**: a line with a
  completed return isn't a sale; other refunds on the order, less what
  completed returns refunded, come off each line by its share of the goods;
  a line refunded to nothing drops out. Brand and number come from the
  purchase snapshot (older snapshots: the sold listing's brand). Each sale
  carries condition, shipping and age (`median_shipping_cents`,
  `newest_days`, `median_age_days`, `by_condition`).
- **Asking** — parts for sale now with the same identity, sellers not
  suspended, optionally without the caller's own listing.
- **The newest 500 sales of each number** are read, from an index in
  purchase order, so a part sold thousands of times can't make the call slow.
- **Minimum sample: 3.** Below it the answer is a count, never a price, so
  one negotiated price can't be read off a "median"; the same floor applies
  per condition.

Aggregates only — no line, order, buyer or seller. SECURITY DEFINER (sold
prices are in orders nobody else can read), callable by signed-in members
and the service role, not visitors. The snapshot's part number is read
through an expression index on `order_items`, so each number is an index
probe at any volume (2M-part timings in `docs/performance/query-plans.md`).

## Data sources

| Source | Role | License |
| --- | --- | --- |
| NHTSA vPIC (`src/lib/vehicles/vpic.ts`) | VIN decoding, and nothing else | US public data, keyless API |
| [VehiclesDB](https://vehiclesdb.com) (`scripts/import-vehiclesdb.mjs`, pinned release in `scripts/lib/vehicle-catalog.mjs`) | Global make/model breadth (277 car makes / ~4,900 models from 14 countries' registers), aliases ("Rabbit" ↔ Golf), popularity deciles | CC-BY 4.0 — **attribution required**: "Vehicle data by VehiclesDB" with a link, shown in the Add Car dialog foot and here |

Refresh: re-run the import script (pure upserts, safe anytime).

## The car picker

`CarPicker` (`src/components/commerce/car-picker.tsx`) is the one way to say
which car ([decision](../decisions/one-car-picker.md)). The Marketplace's
vehicle, the front door, sign-up, the Garage and a listing's fitment all use
it.

It reads three public, cached routes, all answered from one copy of the list
held in memory (`src/lib/vehicles/catalog.ts`):

| Route | Answers |
| --- | --- |
| `/api/vehicles/catalog/makes` | Every make that has a model, A to Z, the popular ones marked |
| `/api/vehicles/catalog/models?make=` | One make's models, the popular ones marked, with their aliases |
| `/api/vehicles/catalog/search?q=` | Models across every make that match what was typed, best first, and a year typed with them. Rate limited like autocomplete (`RATE_LIMITS.carSearch`) |

- **What is popular** is data: `picker_order` on `catalog_makes` and
  `catalog_models`, written by hand in a migration
  (`20261229090000_car_picker_order.sql`). A make where no model has a place
  shows its whole list.
- **What is left out** is data too: `hidden` on `catalog_models` marks a row
  that isn't a name to choose a car by (a motorhome, a body code, a second
  spelling). Nothing is deleted, and a car or an address that names a hidden
  row still resolves and still matches.
- **A performance model is a model of its own** ("Focus RS" beside "Focus").
  Nothing ties the two: a part for one isn't shown as fitting the other.
- **Filled in by hand.** `20261229100000_catalog_gaps.sql` adds missing cars
  (`source = 'drvn_curated'`), other names people type, and capitals. An
  import writes VehiclesDB's own values over a row, then runs that seed again
  (`CATALOGUE_SEEDS` in `scripts/lib/vehicle-catalog.mjs`), so an import never
  undoes it.
- **What matches** is `src/lib/vehicles/search.ts`, the same rules in the
  browser and on the server. Spaces, dashes, capitals and accents don't
  matter; a make answers to its short names ("vw"), a model to its aliases
  ("rabbit"). Letters inside a word count only when nothing better matches.

## A car in the Garage

Add a car, sign-up's "What do you drive?" and a car's Manage page share
`CarIdentityFields` (`src/features/garage/car-identity-fields.tsx`): the car
picker with its year, and the VIN. `readCarIdentity`
(`src/lib/cars/car-identity.ts`) reads what they post. A saved car is one of
two things:

1. **Listed.** It has the list's make and model, as ids and as words. Saving
   a car whose ids did not change leaves both exactly as they are.
2. **Not listed** ("My car isn't listed"). It has the words its owner typed,
   at least a make, and no ids. No part is matched to it, however close its
   words are to a listed car's: a fit is never claimed that nobody chose.
   `catalog_model_id is null` is what "not listed" means; there is no
   separate mark.

**Staff decide the ones not listed** on the console's Cars page
(`/admin/cars`, `src/lib/admin/car-list.ts`). `unlisted_cars()`
(20261229120000) gathers every garage car and fitment row with no
`catalog_model_id` by its words; nothing files them. Staff choose the listed
car with the same picker, add the car to the list, or leave it as typed.
`resolve_unlisted_car()` does it in one transaction: the make or model the
list lacks is added (`source = 'drvn_staff'`), every row that says the typed
words says the list's and is tied, and the audit log gets a row. It refuses a
hidden name. A car added shows in everyone's picker within a minute
(`carListChanged` and `CAR_LIST_CACHE` in `src/lib/vehicles/catalog.ts`); the
row staff decided is tied at once.

**The VIN** fills the picker in and saves nothing by itself (`readVin` in
`garage/actions.ts`, rate limited as `RATE_LIMITS.readVin`). The member sees
the car and may change it. When the registry names a model the list names
another way (a BMW 328i is a 3 Series), the make is filled in and the model
is asked for. Saving a new VIN looks it up once more for the trim, engine,
drivetrain and body. The VIN stays private, and the words never say
"verified". When the registry is down, it says so: a correct VIN is never
called wrong because the service didn't answer, and the car still saves.

A car has no name of its own (removed 28 November 2026). It is called what it
is, its year, make and model ("2024 Volkswagen Golf"), on every card, page,
label and link; `carTitle` in `src/lib/vehicles/label.ts` is the one place
that builds those words. The make is required, so every car has a title.

## Fitment (brief §G)

What a part fits lives in `listing_fitments` (make, model, optional years):
**the seller's word, never DRVN's**, and the UI always says so. The sell page
and a listing's edit page take up to ten cars with the car picker, each with
a first and last year (`sell/fitment-picker.tsx`).

- **Words and ids.** A row keeps its words and gains `catalog_make_id` and
  `catalog_model_id`. The database sets the ids from the words on every write
  (`tie_fitment_to_list`, 20261229110000): a name is unique in the list, so
  the words name one row or none. The ids a form posts only let the picker
  draw a row as chosen.
- **Not listed** is `catalog_model_id is null`. Such a row still matches a car
  whose words are the same, as every row does today.
- **Every read still matches on the words**: the Marketplace, Home, search
  and "fits your car" (`src/lib/marketplace/fitment.ts`), exact but for
  capitals, erring open on missing years. Reading by id instead would let a
  renamed model keep its parts, and replace two text comparisons with one
  number.
- A part released off a build (`?car=` links) starts with a row for that car.
  Choosing a source car in the form offers a one-press `+ Add the {car}`,
  never applied without the press.
- **An import** fills a row only for a make and model the list has by exactly
  that name, never by another name: an advert's "E46" is not every 3 Series.
  Anything else it says stays in the notes, word for word.

Deliberately **not** built: manual trim/engine/drivetrain qualifier entry
(bloats the form for data the catalog/VIN can eventually auto-fill) and any
user-facing fitment-confidence percentage.
