# One job, one way: the interaction rulings of 26 December 2026

On 26 December 2026 Neil asked for a review of DRVN's flows, components and interactions, looking for jobs still built more than one way, as the car picker was before `one-car-picker.md`. The review found seven plain faults and sixteen jobs built more than one way. Each was drawn beside a recommendation, and he ruled on them the same day.

The look of the pages was already uniform: no page hand-writes a component's markup. What differed was behaviour, because pages were built at different times.

## What was ruled

**Faults to fix**

- An amount is read the way a person writes it. "$1,250", "1250" and "1,250.50" all read. "12,50" is refused, with the reason. No money field changes size.
- "Pay now" on an unpaid order goes to the right checkout wherever the button appears.
- A part's state has one name and one colour on Selling and on My listings: My listings' set. A part taken off sale is "Withdrawn".
- An offer shown inside a conversation knows how many offers the buyer has left, as the Offers page does.
- A signed-out visitor is asked to sign in by the same dialog for every action, and the action they started finishes after they sign in.

**One way for each job**

- **Money.** One money field. The main amount on a form uses the large field the asking price and the counter-offer already had; smaller amounts beside it keep the small field. Both read what is typed the same way.
- **Brand.** A seller is offered the brands already on DRVN while typing, and may still type a new one. Brands match without regard to capitals or accents. There is no curated brand list. The spellings saved before that rule are merged once, by a migration (`20261230110000_brand_spelling_merge.sql`): spellings that differ only by capitals, accents and spaces become the one with the most parts for sale.
- **Profile.** One form with every field, on the Profile page and in Settings.
- **A seller's own part in a list.** One row on Selling and My listings. A draft opens its editor from either page.
- **Address.** One address form, with US wording and order.
- **Adding photos.** Each photo shows at once with its own progress, the limits are said up front, and there is a drop zone everywhere. The photo button in a message stays as it is.
- **Enlarging a photo.** The full-screen viewer everywhere. No photo opens in a new browser tab.
- **Where a dialog opens.** The centre, everywhere.
- **Closing.** Every sheet has its name and an ×. Every dialog has one Close.
- **A missing or wrong field.** DRVN's own line under the field, on every form. Never the browser's bubble.
- **"It worked."** Two looks, by one rule: a tick beside the button when you stay on the page, a line at the top of the page you land on when you move. A button stays black while it works.
- **Unsaved changes.** Edit listing warns before you leave, as Edit car does.
- **"Are you sure?"** Asked when money moves or a step cannot be taken back. Four actions gained the question: accepting an offer, accepting a refund, refunding the buyer on a return, and closing a dispute.
- **A member's lists.** Orders, Offers, My listings, Saved and Messages switch sides, show a failed load, show "nothing found" and sort the same way. The back link on an order keeps the filters.
- **Removing from Saved.** A part, a car and a member are all removed by a toggle in place, and a second tap puts them back. That holds for a saved part that has since sold: on Saved its bookmark stays once emptied. Anywhere else a sold part's bookmark only removes.
- **The first step on an empty list.** When a list has nothing in it yet, its first step is the page's one black button, on Orders, Offers, Messages, Saved and My listings. The way out of an empty filter or search stays grey.
- **A part with an offer waiting** is "Has offer", Neil's words, wherever a seller sees their own parts: Selling, My listings and a car's Parts for sale in the garage, which now reads the offers too. It was "Under offer", and the garage said "Live".
- **"Add to a car" on the order page** (PRD C-1) is hidden for launch. Neil's reasoning: adding a part belongs in editing the car, not on something just bought and not yet fitted. The code and the data stay, behind one switch (`src/features/commerce/add-to-car-shown.ts`), and the PRD lists it under Parked. It comes back from the garage.
- **Choosing the cover photo.** Ruled later the same day. Neil rejected the star and the small buttons around it as not intuitive and not practical on a phone, and asked what other apps do. Five selling apps (Whatnot, Vestiaire Collective, eBay, Nextdoor, Depop) put the cover first with a label, reorder by dragging, keep at most one control on a photo, and none uses a star. So the first photo is the cover, on a listing and on a car alike, and says so. A photo is dragged to reorder it, and has one control, a menu that makes the same moves. On a car the star used to mark a cover without moving it, so a car keeps its cover as a field of its own: its editor shows the cover first, and a new order is saved with its first photo as the cover. No car's page changes until its owner reorders.

## What was left as it is

- **Switches and checkboxes.** A switch saves at once in some places and waits for Save in others. Neil chose to leave this.

## What was not decided on the day

- Nothing is left open. The cover photo and "Add to a car" were both ruled later the same day, above.

## Why one way

A member who learns how something works on one page should not have to learn it again on the next. Each ruling took the behaviour that was already the majority, or already the better built, and made it the only one. Nothing new was designed where an existing answer would do.
