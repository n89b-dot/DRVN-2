# Plan: Home's wall narrows in place

**Status: planned 17 December 2026; not built.** Step 1, the measurement, is done: it missed its targets, so step 1b comes before anything else (see "What is built"). Piece three of the Home-against-Tuner report. Pieces one and two are PRs #357 and #358.
Neil said yes to changing the rule in `DESIGN.md` from "it dims while the new one loads" to "it narrows at once". This PR records that change.
Why it is decided this way: [`../decisions/home-narrows-in-place.md`](../decisions/home-narrows-in-place.md).

## What the member sees

In Tuner the wall answers in the same frame as the tap:

- the parts that go shrink and fade;
- the parts that stay glide to their new places, in a wave down the screen;
- new parts rise after them;
- the wall's height eases to its new size;
- the sentence changes once, to the new words.

Today the app changes the address, waits for the server to draw the new wall (a few hundred milliseconds on a good connection, seconds on a bad one), and dims the old wall meanwhile. The movement cannot start until the parts are there, so the parts have to be there before the tap.

## Where the parts come from

Each tap is answered from the first of these that has the parts:

1. **What is on the screen.** Narrowing deeper — a kind within the same whose, or a part type within the kind — only takes parts away. The loaded cards are filtered by their category and subcategory, in the order they are in. Nothing is read, so the answer is in the same frame.
2. **What was read ahead.**
   - After Home has drawn, while the phone is idle, one request reads the first page of each wall the band offers:
     - all parts;
     - each of the member's cars in the band (at most six, `HOME_CAR_LIMIT`);
     - sellers you follow, if they follow anyone.
   - Every page is read without a kind chosen. A kind is a filter of that page (source 1).
   - Choosing another car, going wider (Clear, "See Performance for every car") or going sideways (another kind) is answered from these pages.
3. **The server's answer.**
   - The address still changes and the server still reads the narrowed wall. That read is the truth.
   - When it arrives, the wall is reconciled with it, the same way a Back already merges what was kept with a fresh first page (round 9, finding 16):
     - the server's page leads;
     - cards already shown keep their place where they can, and glide where they must;
     - new cards rise;
     - a card the server no longer has (sold in between) leaves;
     - reading on skips what is already shown.
   - Only when neither source 1 nor 2 has a single part for the new wall does it dim while it loads, as today. That happens on a slow phone that has not finished reading ahead, or when what was read ahead is older than a minute.

The sentence changes once, when all its words are known:

- **Without a figure** ("Performance parts for sale"), the words are known at the tap, so it changes with the wall.
- **With a figure** ("4 Performance parts for your 2022 BMW M4"), the count is read ahead with each car's page (see "Counts" below). Where it was not, the sentence changes when the server answers, as today. It never shows a number it has guessed.

## Millions of cars

The design has to hold with millions of catalogue models and a separate car for every member. What keeps the cost bounded:

- **Every read starts from the member's own cars, never from the catalogue.**
  - A read ahead is at most eight pages: all parts, six cars, and following.
  - The cars are read server-side from the member's session, as `readWallPage` already does. The browser never sends a vehicle.
  - Nothing is computed, stored or kept warm per catalogue model. No cache is keyed by model.
  - A model nobody drives costs nothing. A model a million members drive costs each of them one indexed page.
- **The car reads are the indexed fit reads — once step 1b makes them walk the index.**
  - Measured on 17 December 2026 (`docs/performance/query-plans.md`, "Home's read ahead at two million parts"), Postgres does not walk the newest-first index for these reads. It reads every fit row of the car's make and model instead, so a popular model costs 20 to 151 ms a car, and "fits my garage" grows with the garage: 656 ms for six popular cars, a timeout at 30 or more.
  - Walking `listing_vehicle_fit_newest_idx` newest first reads one page a car: 8 to 18 ms for all six. Its cost then follows the page size, not the catalogue or the model's popularity.
- **"All parts" is not a new cost.** Its first tier, fits-my-garage, is what Home reads today. The read ahead does not change how often it runs, because the first screen already read it. It is, though, today's slowest read (above), and step 1b fixes it for the first screen too.
- **Pages are small.**
  - A read ahead reads 12 cards a wall, not 24. That is enough to fill a phone's first screen and most of a wide one.
  - The worst case is eight walls (about 100 cards, roughly 120 KB). Most members have one or two cars, which is four walls.
  - Only the first two rows of photos of each wall are fetched early, at low priority. The rest load when drawn.
- **Reading ahead is skipped** while the tab is hidden, when the phone asks to save data (`navigator.connection.saveData`), and on 2G. Then those taps dim while they load, as today.
- **One round trip, once a visit.**
  - The read ahead is one server action. It reads the member's cars and follows once, then all pages in parallel (`Promise.all`), as `readTiers` reads its tiers.
  - It runs again only after the member changes their cars or their follows, or after a minute when they tap again.
  - The database work for a visit goes from one wall to at most eight small ones. The test below measures this at two million parts before anything is built on it.

### Counts

The sentence's figure for a car is narrowed by kind. Reading every kind's count ahead for six cars is the one part that could grow with the catalogue: today's count reads every fit row of the model, and a popular model's fit rows grow with the catalogue. So:

- **Step 1** measured a grouped count, by category and subcategory, for the commonest car at two million parts: **6 to 8 seconds** (54,293 parts in 30 kinds). That is far over the 50 ms target, so it is not read ahead this way.
- **What it needs instead:**
  - the fit table gets the part's category and subcategory, kept by the trigger that already keeps it;
  - an index on (make, model, category, subcategory) is added;
  - each kind is counted up to 100 with a limit, so its cost stops growing at any size.
- **Until either is in,** the figure waits for the server, as today.

## What is built

| # | Piece | Where |
|---|---|---|
| 1 | **Measure first.** Done 17 December 2026 with `scripts/perf/home-read-ahead.sh`, for a member with six popular cars at two million parts:<ul><li>the whole read ahead took 0.9 to 1.1 s (target 400 ms);</li><li>fits-my-garage took 656 ms and one car up to 151 ms (target 150 ms);</li><li>a count by kind took 6 to 8 s (target 50 ms).</li></ul>The figures are in `docs/performance/query-plans.md`. | `scripts/perf/`, docs |
| 1b | **Make the fit reads walk the index.** A migration reshapes `marketplace_query_sql`'s fits-my-garage and one-car reads:<ul><li>each distinct make and model is walked newest first on `listing_vehicle_fit_newest_idx`, with the years and kind of fit checked on the index;</li><li>each part is checked row by row, stopping at the page size;</li><li>repeated cars of one model are read once.</li></ul>`compare-vehicle-fit.sql` proves the same parts in the same order. Targets: six cars under 50 ms, 138 cars under 300 ms, the read ahead under 400 ms. With planner hints alone, the walk took 8 to 18 ms for six cars. This also speeds up Home's first screen today. The build waits for it. | migration, `scripts/perf/` |
| 2 | **Cards know their kind.** `ListingCardData` gets optional `category` and `subcategory`, and Home's `CARD_COLUMNS` reads them. | `listing-card-data.ts`, `reads.ts` |
| 3 | **The read ahead.** `readWallsAhead(supabase, viewerId)` in `src/lib/home/reads.ts`: the member's walls, 12 cards each, with each car's count. It is called from a server action that takes no input. Its tests prove it reads only the member's own cars, at most eight walls, and returns nothing to a signed-out visitor. | `reads.ts`, `actions.ts` |
| 4 | **The wall keeps its walls.** WallProvider keeps the walls it has, keyed by address (`wallHref`): cards, where to read on, count, and when read. Taps change the address with the history API (`history.pushState` and `replaceState`, which Next keeps its router in step with), and ask the server for the new wall with a server action. Every way into Home still draws on the server: a reload, a shared link, a first visit. Back and Forward still work (H-18), now from the kept walls, then reconciled. `wall-memory.ts` still keeps the place when the member leaves Home and comes back. | `wall.tsx`, `wall-memory.ts` |
| 5 | **Local answer, then reconcile.** Pure functions in `src/lib/home/rules.ts`: `narrowLocally(cards, state)` and `reconcile(shown, answer)`, the second one generalising the Back merge. They are tested on their own: order kept, nothing twice, sold parts leave, the seller-run rule (B-1) applied to the local answer. | `rules.ts` |
| 6 | **The Narrow movement, as a component.** ColumnWall gets `flip`. It notes each card's place before the change and moves each one from there to its new place: <ul><li>leavers shrink to 94% and fade over 180 ms;</li><li>stayers glide over 460 to 560 ms settle, waved over 70 ms by row;</li><li>new cards rise from 26 px, from 90 ms and 30 ms apart;</li><li>the wall's height eases.</li></ul>The times are tokens; with less movement, it swaps. The pattern lives in `src/lib/motion` (`useFlip`), so another list can use it. It is registered, with an example. | `column-wall.tsx`, `src/lib/motion`, registry |
| 7 | **Record it.** The Narrow row of `DESIGN.md`'s pattern table is marked built. The WallProvider comment and the PRD's H-18 wording are checked against what it now does. | docs |

## How it is proved

- **Unit tests:**
  - narrowing locally and reconciling (step 5);
  - the read ahead's bounds and privacy (step 3);
  - the history modes kept (deeper or wider pushes, sideways replaces).
- **A browser test that holds the server back.**
  - Playwright delays the server action by two seconds.
  - A tap on a kind, a car or Clear must change the wall's cards and the sentence before the answer arrives.
  - When the answer arrives, the wall must match it.
  - With reading ahead off, the wall dims as today.
- **Back and Forward:** three taps, Back three times, Forward once. Each step shows the right wall and sentence, with no page draw from the server.
- **Filmed beside the drawing** at 390 and 1440, as piece two was.
- **The 2M measurement** (step 1) is repeated after the build, through a real PostgREST, and recorded.
- **Chrome, Safari and Firefox**, on a phone and a desktop.

## What does not change

- The address holds what is chosen.
- A reload or a shared link draws the same wall on the server.
- Reading on as the member scrolls, the end panel, the seller-run rule and what a card says about fit (the server works these out per car, exactly as now).
- A member's own parts are never shown on their Home.

## Size and order

- About two to three days of building after step 1.
- Steps 2, 3 and 5 can be built side by side.
- Step 4 needs 3 and 5.
- Step 6 can be built beside 4, against a fake list.
- One PR per step, or 2+3+5 together. Each is stacked on #358 until #356 to #358 merge.
