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
| Categories and part types | Always a working choice, with or without a car. None is dimmed or switched off for having nothing in it; its list says so |
| Counts | None on a control. How many parts there are is said once a car is chosen |

**On switching a choice off** (Neil, the same day). The drawing dimmed a category or part type with nothing for the chosen car, and it could not be pressed. He took it out: "So empty part types not being press is not actually a feature that I want to have. I think it is pretty cool, but I think that it is only going to create more problems and more problems at scale than it would be to just leave everything static so I don't think that any instance should actually behave like this".

So a member can now meet an empty list with a car chosen. It says where there is nothing and for which car ("Nothing in Engine for an Alfa Romeo Giulia yet"), or "No match in Engine for…" when a search or a filter is on. The car stays, and the one button goes a step wider each time: the filters off, the whole category, every part for the car, and only then every part.

**Home too** (Neil, 30 December 2026: "Yes, Home too"). Home dimmed a category or subcategory that was known to have no part, a ruling of 18 December that followed the drawing. That is gone: each one can always be pressed, on All parts, My cars and Following. The empty wall already said what there is none of; its first button now goes one step wider and keeps the car, or Following ("See all Engine", then "Everything for this car"), and the same choice for every car, or from everyone, comes second.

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
| With a car: how many parts there are for it | 1 |
| **With a car** | **19** |

- The tiles' photos are then one read, and the cards in Just listed are filled in as every list's are.
- **These reads are shared for a minute** by everybody asking for the same front, except "All my cars", which is each member's own question. A signed-in member's cards (their saves, likes and fit) are read for them each time.
- **Making boost and Brighter nights are the dear part.** No column holds a theme, so they match a pattern against the title, or the part type, through `marketplace_browse_rows`. That is four of the six reads above; a theme's own list adds a count, asked for beside its page, that stops at 1,000. One part more than a page says whether there is a next page, so the parts past 1,000 can still be reached. **The pattern is not measured at volume.**
- **What the tests hold.** `src/lib/marketplace/front.test.ts`: only what the newest parts leave out is asked for. `src/lib/marketplace/front-reads.test.ts`: a front with a car makes 19 reads at most before its photos, and asks nothing about each category. `src/lib/supabase/public-cache.test.ts`: `marketplace_browse_rows` may be shared. `supabase/tests/browse_rows_search_once_guard.sql`: a browse with no words never runs the text search. `marketplace_pages_guard.sql` and `marketplace_fit_walk_guard.sql`: `marketplace_page` returns the right parts. No test covers the query plan of a theme.

## What it ends

- The 256px column of categories and filters beside the parts, and Apply filters.
- The separate Categories and Choose a vehicle sheets on a phone.
