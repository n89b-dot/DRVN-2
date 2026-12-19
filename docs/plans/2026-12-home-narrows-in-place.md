# Plan: Home's wall narrows in place

**Status: planned 17 December 2026, rewritten 18 December 2026 after review; partly built 18 December 2026.**

- Built: step 1b (the fit read, #385); step 2 (cards carry their kind, tier and when they were read); step 5's previews from the cards on screen (`previewFrom` in `rules.ts`, design C); step 7 (the movement, #389). A tap shows the cards on screen that belong to the new wall, in the frame of the tap, under words that say what they are and never a figure; the server's wall then glides from them.
- Not built: reading ahead (step 3) and the Route Handler (step 4). They are kept on branch `tuner/home-read-ahead` and come back later behind a switch that is off. Step 6 (history of Home's own, `popstate`) is not built either. Until then a tap still asks through the router, so the server's answer is a navigation, and its first page replaces the preview whole, through the glide.

- Step 1, the measurement, is done. It missed its targets, so step 1b comes before anything else (see "What is built").
- This is piece three of the Home-against-Tuner report. Pieces one and two are PRs #357 and #358.
- Neil said yes to changing the rule in `DESIGN.md` from "it dims while the new one loads" to "it answers at once". This PR records that change.
- Why it is decided this way: [`../decisions/home-narrows-in-place.md`](../decisions/home-narrows-in-place.md).

## What the member sees

In Tuner the wall answers in the same frame as the tap:

- the parts that go shrink and fade;
- the parts that stay glide to their new places, in a wave down the screen;
- new parts rise after them;
- the wall's height eases to its new size;
- the sentence changes to the new words.

Today the app changes the address, waits for the server to draw the new wall, and dims the old wall meanwhile. That wait is a few hundred milliseconds on a good connection and seconds on a bad one. The movement can't start until the parts are there, so the parts have to be there before the tap.

## The rule

- **A choice changes the controls at once.**
- **When Home already has parts for the new wall, it shows them in the same frame.** They are a preview until the server answers.
- **When Home has none in memory, the old wall dims and stays busy, as today.**
- **A missing preview never means there are no results.** Only a complete answer from the server may show an empty wall, its ending, or a count.
- **The server decides** which parts belong, their order, what each says about fit, and the count.

A preview may be short. That is better than a wrong count, an ending that isn't true, or an empty wall too soon.

## Where a preview comes from

Built today: source 1 only. Every tap also asks the server, whatever the preview.

1. **What is on the screen.**
   - Narrowing deeper only takes parts away: a kind within the same whose, or a part type within the kind.
   - The loaded cards are filtered by their category and subcategory (`previewFrom`). Each tier keeps its order; where the seller-run rule (B-1) holds, it is applied again, since filtering can bring one seller's parts together.
   - Only from a wall read whole: a tier that failed, or fit evidence not all read, gives no preview.
   - Never a part sold, reserved or unavailable, or one not yet checked again after Back. The member's own parts are never on the wall (the server's reads leave them out), so a preview, which only filters it, never has them either.
   - Only for fifteen minutes after the cards reached the browser, timed on the browser's own clock, never against the server's. After that the wall is old enough that waiting for the server is right. (The orchestrator's ruling, 18 December 2026, against the review's one minute, which was for cards read ahead and never seen. Neil may overturn it.)
   - Only cards already known to be this member's, for this whose, are filtered. A card is never moved into another car's wall because of what its fit line says.
   - A later tap with no cards of its own keeps the preview showing, dimmed and not to be pressed, under its own words. Its cards never become another wall's.
2. **What was read ahead** (built, off: `HOME_READ_AHEAD=on` turns it on, after the second benchmark; see "How it is proved").
   - Once the first wall is usable, while the phone is idle, Home reads the first page of the other walls the band offers. Those are all parts, each of the member's cars in the band (at most six, `HOME_CAR_LIMIT`), and Following if they follow anyone.
   - It considers at most eight walls, and reuses the first page already drawn when that page answers one of them: the browser names that wall, and it is left out. A wall the member leaves is kept beside them, for the way back.
   - What is on the screen comes first. A part the screen knows is sold, or is checking again, is in no preview; a Save or Like made since shows.
   - A Back or a Forward, and a wall being drawn again, let go of all of it: a wall restored checks every card, and an older read must not say what it may no longer.
   - An answer for another member, or for other cars than the page was drawn with, is not used.
   - Each page is read without a kind chosen, and a kind filters it (source 1). Twelve cards of a wall may hold none of a rarer kind. Then there is no preview, and the wall dims (see "The rule").
   - The whole garage still decides All parts. The six-car limit applies to the band.
3. **The server's answer** (see "Reconciling" below).

The sentence says what the cards under it are:

- **With a preview**, it changes at the tap to that wall's words with no figure ("Performance parts for sale", "Engine parts for your 2022 BMW M4"). A car's wall has a figure once the server answers, so its sentence changes twice: the words at the tap, then the count.
- **Without a preview**, the old words stay over the old, dimmed wall until the server answers. Nothing is said about a wall not drawn.
- **A figure** comes only from the server's complete answer for exactly that choice.
- **An incomplete page never supplies a total.** It never supplies an ending ("That is everything") either.

## How a tap reaches the server

- **A private Route Handler, not a server action.**
  - Next sends a page's Server Functions one at a time: `node_modules/next/dist/docs/01-app/01-getting-started/07-mutating-data.md`, line 207.
  - A read ahead running as a server action would hold a tap's request behind it. So it runs through a Route Handler, `src/app/api/home/wall/route.ts`. Reading ahead and a tap are separate requests, and a tap gives up a read still out.
- **One `POST`, two operations:**
  - `{ mode: "ahead", drawn? }` (built; `drawn` is the wall already on the page, left out);
  - `{ mode: "wall", whose?, cat?, sub?, cursor? }` (not built: a tap is still the page's own navigation).
  - The browser names a wall with the same fields as its address. It never sends a member, a seller list, a car, a make, a model, a year or a page size.
- **The handler, in order:**
  1. `requireSameOrigin` (`src/lib/http/origin.ts`).
  2. JSON only, at most 4 KB, read with `readBoundedBody`. Any field it doesn't expect is refused.
  3. The member's Supabase client, with `getClaims()` checked, as Home's actions do today. A missing or invalid session gets 401.
  4. A rate limit of its own for reading ahead, through `allowAction` (`src/lib/rate-limit.ts`). Taps keep their own allowance.
  5. Cars and follows are read from the session. The state goes through `parseWallState`, and cursors through `decodeWallCursor`.
  6. It returns only the cards, the canonical state, the count, the cursor and the Home fields that operation needs.
  7. Every answer, success or failure, is sent `Cache-Control: private, no-store` (`NO_STORE`) with `Vary: Cookie`. A failed read returns a controlled error.
- **Next's automatic Server Action protections don't apply to a Route Handler.** Its origin check, session check, rate limit and errors are therefore the handler's own, and are tested.
- **In the browser:**
  - WallProvider keeps one controller for the tap and another for reading ahead, and numbers each request.
  - A tap cancels reading ahead and any earlier tap.
  - An answer is used only if:
    - it is the newest request;
    - its address is still the one wanted;
    - it is for the member and account revision now signed in.
  - The same check guards errors and clearing the busy state.
  - The cancel signal is passed to the database reads where they take one. Further work stops when a request is cancelled. Cancelling in the browser does not by itself stop Postgres, which is why reading ahead is bounded.
- **Reading ahead and tapping share one reader.** Its first-page and next-page work moves into one function in `src/lib/home/reads.ts`, used by the page's first draw, the handler and the existing actions. The page's first draw stays on the server.

## Reconciling

- **A fresh first page decides the leading cards and where to read on from.**
- **A card missing from that page may only have moved further down.** Something newer may have pushed it to page two. Its absence alone never shows that it sold.
- **Cards kept on screen are checked separately.** The check covers whether each is visible, still for sale, and still in the chosen wall. It reuses `marketplace_page`'s supplied-ID path, with the same filters and seller exclusions. Following is checked against the member's follows now.
  - Each card comes back as one of: still belongs; no longer for sale; outside this wall; not checked.
  - A card leaves only when the check shows it no longer belongs.
  - If the check fails, the card stays and is marked not checked. It is never shown as current, and a retry is offered.
  - Only the cards the screen means to keep are checked. Checking every loaded card on every tap would undo the speed this plan is for.
- **Three cases:**

| What happened | What Home does |
|---|---|
| A new choice | Shows the preview, then takes the server's first page and cursor |
| Back or Forward | Restores the kept wall and its place, then checks every card on it, the first page's too (Next can hand back the page it kept). Until a card is read again its fit line keeps its room and says nothing |
| Reading on | Reads on from the server's cursor, skipping cards already shown |

- **Today's `actions.ts` refresh is not enough for this.** It refreshes marks, price and status, but can't say whether a card still belongs to the chosen kind, garage or followed sellers.

## History, freshness and privacy

- **The address still holds what is chosen.**
  - Taps use the existing `historyMode` and `wallHref`: deeper and wider choices push, sideways choices replace.
  - Each history entry gets its own Home key, stored in the history state. The private cards stay in the tab's memory.
- **`history.pushState` and `replaceState` get a fresh state object of Home's own.** Next keeps its own router fields (`node_modules/next/dist/client/components/app-router.js`, around line 286). Spreading `history.state` into ours could bypass that.
- **Back and Forward are handled explicitly** (`popstate`). The entry is restored without pushing another one, and pending work is cancelled first.
- **Kept walls are keyed** by member, history entry and canonical address, with a revision for the garage and follows.
  - They are dropped on sign-out, on a change of account, and when the garage or follows change.
  - The existing limit of eight entries (`wall-memory.ts`) stays, and the total number of kept cards is limited too.
  - `wallMemoryKey` returns nothing without the Navigation API, so the history entry's own key is the fallback.
- **A card read ahead is used for a preview for at most a minute** (cards on screen: fifteen minutes, see "Where a preview comes from").
  - After a hidden tab comes back, it is checked again.
  - Signed photo addresses are never used past their expiry.
- **A direct visit, a shared link or a reload is still drawn on the server.**

## Millions of cars

The design has to hold with millions of catalogue models and a separate car for every member. What keeps the cost bounded:

- **Every read starts from the member's own cars, never from the catalogue.**
  - The cars are read server-side from the member's session. The browser never sends a vehicle.
  - Nothing is computed, stored or kept warm per catalogue model, and no cache is keyed by model.
  - The number of catalogue models does not decide the number of walls Home reads ahead: that is at most eight.
- **How many rows a read examines depends on how many parts match the vehicle, the year and the other filters.** So popular, rare and empty combinations are each measured (see "How it is proved").
- **Shared work:**
  - The same vehicle and year are read once.
  - Cards are filled in once per listing.
  - What a card says about fit, and why it is shown, is worked out separately for each wall.
- **Reading ahead is small and yields:**
  - 12 cards a wall, not 24;
  - two walls at a time to start with, raised only after measuring;
  - cars and follows read once a batch;
  - only the first two rows of photos of each wall fetched early, at low priority (not built: the second benchmark says first what reading ahead costs);
  - skipped while the tab is hidden, when the phone asks to save data (`navigator.connection.saveData`), and on 2G.
- **The fit reads must walk their index first: step 1b.**
  - Measured on 17 December 2026 (`docs/performance/query-plans.md`, "Home's read ahead at two million parts"), Postgres reads every fit row of a car's make and model for these reads.
  - So fits-my-garage takes 0.9 to 1.2 s for six popular cars and times out from 30 cars up.
  - A walk of `listing_vehicle_fit_newest_idx` per make and model took 10 ms for six cars and 58 ms for 138 in the reviewer's run. That has not been repeated yet: step 1b repeats it.
- **The seed has 400 models** (`scripts/perf/seed-volume.sql`). The measurement proves two million parts. It does not prove millions of models, so step 1b's measurement adds a seed with far more.

### Counts

- The sentence's figure for a car is narrowed by kind.
- **Reading every kind's count ahead is too slow.** Step 1 measured a grouped count by category and subcategory for the commonest car at two million parts: **6 to 8 seconds** (54,293 parts in 30 kinds), far over its 50 ms target.
- **What it would need:**
  - the fit table gets the part's category and subcategory, kept by the trigger that already keeps it;
  - an index on (make, model, category, subcategory);
  - each kind counted up to 100.
- **Until then the figure waits for the server**, as today. That is later work, if a measured foreground count is still too slow.

## What is built

| # | Piece | Where |
|---|---|---|
| 1 | **Measure first.** Done 17 December 2026 with `scripts/perf/home-read-ahead.sh`, for a member with six popular cars at two million parts:<ul><li>the database work for 21 reads together took 0.9 to 1.1 s;</li><li>fits-my-garage took 656 ms;</li><li>one car took up to 151 ms;</li><li>a count by kind took 6 to 8 s.</li></ul>That 21-read figure is a database comparison only (see "How it is proved"). | `scripts/perf/`, docs |
| 1b | **Make the fit reads walk the index.** A separate database PR that reshapes `marketplace_query_sql`'s fits-my-garage and one-car reads:<ul><li>each distinct make and model is walked newest first on `listing_vehicle_fit_newest_idx` (an ordered walk, `OFFSET 0`, with the listing checked row by row);</li><li>it stops at the page size.</li></ul>It comes with its migration, the guard's checks, and a full comparison run proving the same parts in the same order. It lands before reading ahead is built, and speeds up Home's first screen today. | migration, `scripts/perf/` |
| 2 | **Cards know their kind.** `ListingCardData` gets optional `category` and `subcategory`. `CARD_COLUMNS` and `PartRow` read them, and `buildCards` carries them into each card. | `listing-card-data.ts`, `reads.ts` |
| 3 | **One reader, split.**<ul><li>`reads.ts` is split into three parts: choosing rows, filling in the unique rows once, and working out each wall's fit and reason.</li><li>Its page size becomes a parameter: 24 for a page, 12 for reading ahead. A tier's limit is then 13 for the first tier and 25 for the rest.</li><li>`readWallsAhead` is added. `readWall` behaves as today.</li></ul> | `reads.ts` |
| 4 | **The Route Handler and the request order** (see "How a tap reaches the server"). | `src/app/api/home/wall/route.ts`, `wall.tsx` |
| 5 | **Previews and reconciling.**<ul><li>`narrowLocally` is added in `rules.ts`, with the seller-run rule (B-1) applied only to the tiers that use it.</li><li>The bounded check of kept cards is added in `reads.ts`.</li><li>`wall-memory.ts` is extended, not replaced by another cache.</li></ul> | `rules.ts`, `reads.ts`, `wall-memory.ts` |
| 6 | **History** (see "History, freshness and privacy"). | `wall.tsx`, `wall-memory.ts` |
| 7 | **The Narrow movement, as a component.** ColumnWall gets `flip`. It notes each card's place before the change and moves each one from there:<ul><li>leavers shrink to 94% and fade over 180 ms;</li><li>stayers glide over 460 to 560 ms settle, waved over 70 ms by row;</li><li>new cards rise from 26 px, from 90 ms and 30 ms apart;</li><li>the wall's height eases.</li></ul>The times are tokens. With less movement it is a cut. The pattern lives in `src/lib/motion` (`useFlip`) so another list can use it, and it is registered with an example. | `column-wall.tsx`, `src/lib/motion`, registry |
| 8 | **Record it.** `DESIGN.md`'s Narrow row is marked built. The WallProvider comment and the PRD's H-18 wording are checked against what it now does. | docs |
| later | **Indexed counts by kind**, if a measured foreground count is still too slow. | migration |

## How it is proved

**Measurement gates.**

- Step 1's 21-read benchmark stays, labelled as a database comparison.
  - It checks every HTTP status and the shape of every answer, parallel calls included.
  - One failed request fails the run.
- A second benchmark, `scripts/perf/home-page.mjs`, measures the real, signed-in Home page and the read-ahead route, for a member with six popular cars who follows sellers and one with one car. It ran at two million parts on 19 December 2026 ([`../performance/query-plans.md`](../performance/query-plans.md)). Reading ahead stays off: it still needs a limit on all members' reads together, which the limit per member does not give. What it is for:

| Measure | What it includes |
|---|---|
| Database | Every tier, Following, counts, the real limits and failures |
| Server | Cars, follows, filling in cards, marks, fit evidence, photo signing |
| Browser | Time until usable, compressed answer size, photo requests |
| Load | Members at once, cancelling, how long a tap takes while reading ahead runs, cold and warm |
| Scale | Popular and rare models, unknown years, empty kinds, large garages, far more models than 400 |

- The database target stays at 400 ms. The end-to-end target is set from the full measurement, not guessed.

**Unit tests**, each named for what it proves:

- `reads.test.ts`:
  - "A named car's wall never keeps another car's fit" (built in #357);
  - "The displayed All parts page is reused";
  - "Two identical cars share a vehicle read while keeping separate walls";
  - "Following and All parts share card filling without sharing their reason lines";
  - "A kept part leaves after its category or fitment changes".
- `rules.test.ts`:
  - "A new listing pushes the twelfth card onto page two without deleting it";
  - the pure `previewFrom` cases.
- `wall.test.tsx`: "A failed check keeps an unchecked card and offers a retry".
- `route.test.ts`:
  - "An unsigned or cross-origin request can't read walls";
  - "A caller can't choose another member's garage or raise the page limit".
- The history modes are kept: deeper or wider pushes, sideways replaces.

**Browser tests (Playwright):**

- "A tap completes while reading ahead is held for two seconds".
- "An earlier answer arriving last can't replace the latest wall".
- In the new `e2e/home-narrowing.spec.ts`:
  - "Twelve Engine parts followed by one Brake part never produce a false empty wall";
  - "A matching preview appears before the server answers";
  - "A preview never supplies the total or the end panel";
  - "Changing cars never reuses another car's fit wording".
- "Back restores three choices and their positions while an obsolete request is still outstanding".
- "Signing in as another member can't restore the previous member's wall".
- The existing Back test in `e2e/movement.spec.ts` is extended with a new listing above the kept place.

**Also:**

- Filmed beside the drawing at 390 and 1440, as piece two was.
- Chrome, Safari and Firefox, on a phone and a desktop.

## What does not change

- The address holds what is chosen.
- A reload or a shared link draws the same wall on the server.
- What a card says about fit is the server's, worked out per car as now. So are reading on as the member scrolls, the end panel and the seller-run rule.
- A member's own parts are never shown on their Home.

## Size and order

1. **Step 1b**, the database PR, first. Its migration is applied to shared dev and staging by the orchestrator before the app merges.
2. **Steps 2, 3 and 5** can be built side by side.
3. **Step 4** needs 3. **Step 6** needs 4 and 5.
4. **Step 7** can be built beside them, against a fake list.

Each stage is measured before the next. One PR per step, stacked on #358 until #356 to #358 merge.
