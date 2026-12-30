# Decision: the Marketplace opens as a shop front

**Status: decided 29 December 2026 (Neil).** Option E of the Search page drawings, which are kept on Neil's Mac and are not in the repo.

## The ruling

| Subject | Ruling |
|---|---|
| Nothing chosen | A front: the car's card and two notes, categories, part types, three more ways to shop, the newest parts last |
| A category, a search or a filter | A list with a title and one row of controls. No column beside the parts |
| The phone's controls | The car on its own pill, then Filters, Part type and the sort in a row that never changes and never slides. Chips under it |
| Filters on a phone | One button and one sheet, with every filter in it |
| Room on a phone | 40px over the title and 40px under it on every category; 8px under the car; 24px over the parts |
| The title | The category's name, whatever part type is chosen |
| Choosing a car | Never a sliding control. Offered, never applied |
| Rows that slide | The next card is plainly cut by the edge. At most one Ruler needle in view |
| The front card's words | "See the parts for your car", under the label "Your car". Never "that fit": choosing a car also finds parts that only came off the same model, and a page claims no more fit than a listing's own fitment shows |
| Counts | None on a control. How many parts there are is said once a car is chosen |

## How it is built

- **Every state is an address.** The front is `/marketplace` with nothing but a car. Anything else is the list, so taking the last filter off a list leaves `?sort=newest`, not the front (`isFront` and `listHref` in `src/lib/marketplace/state.ts`).
- **One new value, `way`.** Making boost and Brighter nights are not one filter: they are a part type, or a whole word in the seller's own title ("boost", never "booster"). They are kept in one short list (`src/lib/marketplace/ways.ts`) and are saved, shared and alerted on like any filter.
- **One read answers most of the front**: the newest 100 parts, for everyone or for the car. Only what those leave out is asked for (`src/lib/marketplace/front.ts`).
- **The notes and the three ways are fixed content**, in `src/features/marketplace/front-notes.ts` and `ways.ts`.

## What it costs with many parts

- **Under 100 parts, one read finds everything on the front.** From 100 on, that read is the newest 100 and what they leave out is asked for. At most:

| Read | At most |
|---|---|
| The newest 100 parts | 1 |
| Price ranges with fewer than five parts among them (one range always has more) | 3 |
| Part types with none among them | 8 |
| The three ways to shop, twice each: some parts, and the lowest price | 6 |
| **With no car** | **18** |
| With a car: categories with none among them, one count each, stopping at one part (one category always has some) | 5 |
| With a car: how many parts there are for it | 1 |
| **With a car** | **24** |

- The tiles' photos are then one read, and the cards in Just listed are filled in as every list's are.
- **These reads are shared for a minute** by everybody asking for the same front, except "All my cars", which is each member's own question. A signed-in member's cards (their saves, likes and fit) are read for them each time.
- **Making boost and Brighter nights are the dear part.** No column holds a theme, so they match a pattern against the title, or the part type, through `marketplace_browse_rows`. That is four of the six reads above; a theme's own list adds a count, asked for beside its page, that stops at 1,000. One part more than a page says whether there is a next page, so the parts past 1,000 can still be reached. **The pattern is not measured at volume.**
- **What the tests hold.** `src/lib/marketplace/front.test.ts`: only what the newest parts leave out is asked for. `src/lib/supabase/public-cache.test.ts`: `marketplace_browse_rows` may be shared. `supabase/tests/browse_rows_search_once_guard.sql`: a browse with no words never runs the text search. `marketplace_pages_guard.sql` and `marketplace_fit_walk_guard.sql`: `marketplace_page` returns the right parts. No test covers the front's total number of reads, or the query plan of a theme.

## A known limit

**A part type with nothing for the car can sometimes be pressed** (M-13 says it can't). It needs a chosen car with 100 or more parts for sale, and the Categories menu, which is there while no category is open. The menu then knows which of the six categories are empty, but not which of their part types: pressing an empty one opens a list that says there is nothing yet. Inside a category its own part types are right, and with fewer than 100 parts all of them are. An exact answer needs a new grouped read in the database, which is Neil's call.

## What it ends

- The 256px column of categories and filters beside the parts, and Apply filters.
- The separate Categories and Choose a vehicle sheets on a phone.
