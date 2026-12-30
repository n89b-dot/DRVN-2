# DRVN product requirements

> **Approved by Neil, 15 December 2026.** This is the one product definition. It replaces `DRVN-PRD-2026-12.md`, `DRVN-PRD-2026-09.md` and everything before them, which stay only as history.
>
> **How this file is kept.** It says what DRVN is, in the present tense. When a ruling changes something, the sentence here is rewritten. Nothing is added as an amendment, and nothing here says what used to be true. Why a thing was decided, and when, goes in [`decisions/`](decisions/). How work is done goes in [`plans/`](plans/). How it looks goes in [`../DESIGN.md`](../DESIGN.md).
>
> **Ids.** Tests and the Intelligence OS cite requirements by id. An id keeps its meaning for good. A requirement that is replaced takes a new number, and the old number is listed under [Retired ids](#retired-ids).

## 1. The product

**DRVN is the marketplace for parts for modified cars.** You shop by the car you drive, every seller has a garage you can look at, and the part that comes off one car goes on to the next.

| Place | What it is for |
|---|---|
| **Home** | Parts for sale, the ones that fit your cars first. The signed-in starting page |
| **Marketplace** | Everything for sale: search, categories, filters, cart and checkout. Works with no account |
| **Garage** | Your cars and what is on them. Adding a car gets you parts for it |
| **Profile** | A member's shop: their cars, parts for sale, what they have sold, their reviews |
| **Selling** | Everything a seller manages: listings, offers, orders, payouts |
| **Messages** | Conversations with buyers and sellers |

The community is the long-term goal. It is added later, as its own design, on a marketplace people already use.

### Principles

1. **The car gives context and is never a gate.** You can list tyres with no car behind them, buy with no account, and shop with no garage.
2. **There is always something to buy in front of you.** A visitor sees parts on the first screen, and so does a member.
3. **Following means "show me what they list".** A social feature is in the product when it helps someone buy or sell.
4. **Rules decide what you see, and they are the same for everyone.** Your cars, who you follow, and what is newest. No learned ranking.
5. **Never claim more fit than the evidence shows.** See [Fit](#fit).
6. **Software acts only inside limits you set.**
7. **Cut means removed.** A page that leaves the product leaves the code.

### Words

Home, Marketplace, Garage, Profile, Selling, Messages. In the menus (the side menu, the phone's bottom bar and the phone's menu) the Marketplace is named **Search**; the page, its address, the browser tab and the links back to it say Marketplace. A car is its year, make and model; cars have no names. Never "Explore", "post", "update" or "feed" on a screen.

## 2. Goals and limits

**Goals**

- A first-time visitor sees parts for sale on the first screen and can search without an account.
- A member with a car sees parts for that car first.
- Search finds parts, from every page.
- Following a seller means seeing their new parts.
- No screen says a part fits a car unless the listing's own fitment covers it.
- A shopper never has to post, follow or add a car to buy.
- Changing a part on a car is the easiest way to list one.
- A seller can bring a listing over by pasting its link.
- A person's shop looks and works like the Marketplace.

**Not being built**

- Posting of any kind: updates, reactions, comments. A feed, Explore, Trending.
- A learned or per-member Home. Onboarding by intent.
- The agent at launch. [The agent](#the-agent) is the definition for when it is switched on.
- Maintenance logs, notes, records, "% complete".
- Direct messages from a profile. Away mode. Buy now on cards. Dispatch-time statistics.
- A separate shop entity, catalogue sync, stock counts, product ratings, sale events, bulk edit.
- Whole-car sales. Part history across several cars. Names for cars.
- Agents messaging other people. Automatic payment.

What each of these waits for is under [Parked](#parked).

## 3. Design

[`DESIGN.md`](../DESIGN.md) is the design system: typeface, colour, shape, movement, components and how pages are laid out. The design it describes is called Tuner. This document says what is on a page and how it behaves; `DESIGN.md` says how it looks. Where a drawn Tuner page and this document disagree about what is on a page, this document wins.

Three things about design are product requirements, because they decide what people can do:

| ID | Requirement | P |
|---|---|---|
| DS-1 | Every screen is built from the shared components. If a component exists for something, the page uses it. A new component is added to the system first, then used | P0 |
| DS-2 | `/docs/components` shows every shared component, drawn with the real component | P0 |
| DS-3 | Every page works at 390 and 1440 pixels wide, in light and dark, with a long car name, with no photo, and with nothing to show | P0 |

## 4. Requirements

**P0** the product does not hold without it. **P1** needed for the screens to be real. **P2** later.

### Getting around

| ID | Requirement | P |
|---|---|---|
| N-1 | Side menu order: Home, Search, Garage, then Selling, Messages, Profile, Settings. Search is the Marketplace: a magnifier and the word Search, here, in the phone's menu and in its bottom bar, because searching is what you go there to do. The agent has no row while it is off | P0 |
| N-2 | **One search, and it finds parts.** It says what it searches. Suggestions list parts first, then sellers, then cars. Enter opens the Marketplace on those words. On a wide screen it is a field in the top bar on every page. On a phone the top bar has no search, so it is the same on every page: Home has the field under the top bar, the page's full width, the Marketplace has its own, and from every other page the bottom bar opens the Marketplace in one tap. Where the bottom bar hides, the Marketplace is in the menu, as Search | P0 |
| N-3 | **List a part** is the one filled action in the menus | P0 |
| N-5 | Messages shows when something is unread | P1 |
| N-6 | `/explore` redirects to the Marketplace and carries the search words across | P0 |
| N-7 | On a phone a bottom bar holds Home, Search, List a part, Garage and Messages, as icons. Search is the Marketplace: a magnifier that opens it, named Search for screen readers, as the menus name it (N-1). List a part is the centre one and the only filled one. Each icon has its name for screen readers. Signed out it holds Search, Sell and Join. The bar hides on checkout and on the sell form. Notifications, saved, the cart and the full menu are in the top bar, in that order, so the cart is beside the menu | P0 |

### Front door

| ID | Requirement | P |
|---|---|---|
| F-1 | The landing page's headline is **the parts marketplace for modified cars**. Its first screen has that headline, a search field, Shop all parts, Sell my parts and the categories. "What do you drive?" follows as a section of its own, with the car picker (M-1), then real parts for sale. The pitch leads with fit and buyer protection. The car a part came off is a supporting point lower down. A signed-in member who opens `/` goes to Home | P0 |
| F-2 | The page's title and description say "parts marketplace for modified cars". The lockup is the wordmark alone | P1 |
| F-3 | Onboarding ends on adding a car, with "Skip, just browsing". Skip goes to Home. After signing in, a person returns to where they were | P0 |

### Home

| ID | Requirement | P |
|---|---|---|
| H-7 | Home is a page of parts for sale. The first screen, on a phone and on a wide screen, shows parts a member could buy | P0 |
| H-15 | Home is **one wall of parts** that only scrolls down. It is narrowed in three steps: **whose**, **what kind** (the six categories), then **which exactly** (that category's subcategories). Whose is three tabs: All parts, My cars, and Following, for sellers you follow. My cars goes straight to one car, the one last looked at while Home has been open, or else the main car, and a row of all your cars opens under the tabs, each its own photo and full name, one tap to change. That row is open only while My cars is chosen. With one car the tab says My car; with none it is not there. The ruler under the tabs can be slid from one to the next, and the parts change when it is let go. A category's button always says its full name, on a phone as on a wide screen. A chosen category or subcategory has a × and is let go by pressing it again. A category or subcategory known to have no part is dimmed and does nothing when pressed: on all parts and on one of your cars, one the whole shop has none of; on sellers you follow, one they have none of. With a car chosen, a category the shop has can be pressed even if none of its parts fit the car. A keyboard or screen reader still reaches a dimmed one; the one chosen is never dimmed, nor one with a part on the wall, and until it is known all of them are lit | P0 |
| H-16 | "All parts" puts yours first: parts that fit your cars, then parts off the same model and parts from sellers you follow, then everything else, newest first within each. A member's own parts are left out. The wall keeps loading, so Home is never empty while anything is for sale | P0 |
| H-17 | The title is a sentence that says what is showing, for example "4 Performance parts for your 2022 BMW M4 Competition". A number appears in it only when the wall is narrowed to one of your cars. With nothing to show it says so in words | P0 |
| H-18 | What is chosen is kept in the address, and every choice is a link to its own, so a tap made while the page is still loading is taken. Back undoes the last choice before it leaves the page | P0 |
| H-19 | Each part says in one line why it is there: the fit line (FT-2), or "You follow {name}" | P0 |
| H-20 | The wall ends by saying that is everything for what is chosen, with a way to widen it. No alert button (M-10) | P1 |
| H-21 | Someone who opens Following and follows nobody sees sellers to follow: members with parts for sale, owners of their own model first | P1 |
| H-11 | A member with no car sees all parts and one line asking what they drive. It is an offer, never a gate | P0 |
| H-14 | The order comes from fixed rules. No model and no learned ranking | P0 |
| H-6 | "Needs you" and seller figures stay in Selling, not on Home | P1 |

### Marketplace

| ID | Requirement | P |
|---|---|---|
| M-1 | **With nothing chosen the Marketplace is a shop front.** In order: which car the parts are for, beside two notes (every order is protected; list a part); the six categories; part types by photo; three more ways to shop; and the newest parts last, with four price ranges that narrow them in place. A section with nothing to show is left out: part types need at least four with a part. On a phone it starts with its search field; wider, the search is in the top bar. Its name, Marketplace, is the page's heading for screen readers. Choosing a car keeps the front and makes all of it about that car, with that car's own photo. A category, a search or a filter opens the list: a way back, a title (the category's name, or All parts) and one row of controls (M-3). Signed out it is the same page: no line about buying without an account. The member's cars are offered as buttons and are never applied for them ([decision](decisions/search-page-shop-front.md)). Any other car is chosen with the **car picker**: one field that shows the popular makes, then that make's popular models, with the rest behind "Show every make" and "Show every Volkswagen model". Typing finds any make or model in the list, and a make alone is enough. The list is the cars people in the US have: those sold there, and the ones brought in and owned there ([decision](decisions/one-car-picker.md)) | P1 |
| M-13 | Categories are the six category shapes with their names, on the front, and on the list one Category control, which becomes Part type inside a category; there are no counts, and every category and part type can always be pressed: one with nothing for the chosen car opens a list that says so and offers a way on | P0 |
| M-3 | Filters: car (one, all of mine, or any other), category and part type, condition, brand, price, ships from. On a wide screen each is a pill in one row over the parts, opening its choices under it, then Clear, Save search and the sort. On a phone the car has a pill of its own, then one row that never changes: Filters (every filter, in one sheet), Part type and the sort; what was chosen is chips under it. A choice applies as it is pressed. There is no column beside the parts | P0 |
| M-14 | **The part card.** Photo, save, add to cart, like. The car it came off, as a link. Title, price, condition and shipping cost or pickup. The fit line when there is one. The seller's photo and name. No rating, no small photo of the car, no description, no count of the seller's parts, no Buy now. Home's card is the same component, shorter: photo, save, price, like, title, and why it is there | P0 |
| M-15 | Two cards across on a phone. From 1024px as many as fit, none narrower than 192px: with the side menu open, five at 1440, 1512 and 1728. The page stops growing at 1240px, so it is never six | P0 |
| M-6 | Brand is filled in from the mod or the importer, can be edited, and can be filtered and searched | P1 |
| M-7 | A used part can say how many miles are on it | P1 |
| M-8 | The part page, cart, guest checkout and public questions work as built. Offers follow O-1 to O-6 | P0 |
| M-9 | A signed-in buyer can message a seller about a part for sale. New contacts are limited, and a block between two members stops them, except about an order they share | P0 |
| M-10 | A search is saved from the Marketplace, and its alert is switched on from Saved. There is no one-tap "Alert me to new parts" button | P1 |
| M-11 | A part's questions and answers are public and are the one place people write about a part | P0 |
| M-12 | A part can be saved and liked. When someone likes a part, its seller is told | P1 |

### Fit

The line on a part that says whether it goes on your car. It is the promise the product is trusted on, so the rule is about what may be claimed.

| ID | Requirement | P |
|---|---|---|
| FT-1 | One set of words says why a part is shown for a car, everywhere it is said. It lives in `src/lib/marketplace/fitment.ts` | P0 |
| FT-2 | What may be said, and when, is the table below | P0 |
| FT-3 | The database and shared code return the kind of evidence, never a sentence. Screens take the words from FT-1 | P0 |
| FT-4 | Nothing is claimed from a shared make or platform alone | P0 |
| FT-5 | A seller says which cars a part fits with the **car picker** (M-1), up to ten, each with a first and a last year or none for every year. A car the list doesn't have is typed in, and buyers see it as typed | P0 |

| What DRVN knows | What the part says |
|---|---|
| The seller listed your car as one it fits. Where they gave years, yours is one of them | **Fits your 2022 BMW M4**, or **Fits** where the page has already named the car (Home narrowed to it) |
| It came off the same model as yours, and the seller did not list your car | Same model as yours, check it fits |
| The seller listed your model for certain years, and you have not given your car's year | Add your car's year to check |
| The seller listed your model for other years | Listed for other years |
| Nothing | No line at all |

### Profile and shop

| ID | Requirement | P |
|---|---|---|
| P-11 | The profile opens with who the person is (photo, name, place, a line about them, their links) beside a photo of their main car, with a fallback when there is none. Followers, following and cars are a line of text | P1 |
| P-2 | Visitors can follow, open the shop and share. No message button | P0 |
| P-3 | Tabs: Overview, Garage, Parts, Reviews. The owner also sees Saved | P0 |
| P-4 | Overview is the main car and parts for sale | P1 |
| P-5 | The main car leads everywhere cars are listed, then the newest | P1 |
| P-6 | The Parts tab is the shop: the Marketplace's grid and card for this seller. The public sees active and sold; the owner also sees status and edit links. The server decides what may be seen | P0 |
| P-7 | Rating, number sold and member since are shown | P1 |
| P-8 | A seller can pin one short note above their parts | P1 |
| P-9 | A seller can set a default lowest offer as a percentage of price. It is private | P2 |
| P-10 | Only a member can be followed, never a car. Following puts their new parts on your Home and sends a notice when they list one. The person followed is told | P0 |

### Garage

| ID | Requirement | P |
|---|---|---|
| G-7 | Garage opens on a card for each car, main car first: photo, year make model, what is on it and for sale from it, a link to parts for it, **List a part** and **Manage**. No large figures. A car with no photo keeps its place | P0 |
| G-9 | Adding a car, at sign-up too, and changing one use the **car picker** (M-1) with the car's year. A VIN fills it in for the member to check, and is never shown to anyone. A car DRVN's list doesn't have is typed in under "My car isn't listed": it keeps the owner's words and no part is matched to it. Words that are exactly a listed car's are saved as that car | P0 |
| G-8 | Managing a car shows Overview, Mods, Parts and Media. Nothing is written over a photo of a car, except where its photos are put in order: there the first photo is the cover and says so, and each photo has one control, its menu | P1 |
| G-5 | A car's Parts tab holds what is for sale and sold from it, and what came off and is not listed, with List it | P0 |
| G-6 | Each car opens the Marketplace on parts for it | P1 |
| L-1 | Adding a mod starts with pasting a product link. Typing and pasting a list also work | P1 |
| L-2 | The link fills in title, brand, part number, image, shop and price, all editable. A failed link falls back to typing | P1 |
| L-3 | The public car page shows each mod's picture and a plain link to the shop | P1 |
| L-4 | A shop's product photo never becomes a listing photo | P0 |
| W-9 | The public car page shows the car's photos, its mods, what came off it and the parts for sale from it. A car can be saved and liked, not followed. When someone likes a car, its owner is told | P1 |

### How parts move

| ID | Requirement | P |
|---|---|---|
| A-1 | Removing or replacing a mod asks what happens to the old part: list it, or just remove it. Replacing is its own action and keeps the old row | P0 |
| A-2 | A removed part is kept and shown as "Came off this car" | P0 |
| A-4 | "List it" opens the sell form filled in from the mod and the car. Leaving it unfinished loses nothing | P0 |
| B-1 | A new part from a seller you follow appears on Home under Following. At most three in a row from one seller | P0 |
| B-2 | It also sends an in-app notice, one per seller per run, however many parts they list. It has its own switch. No email and no push | P1 |
| C-2 | When everything in an order has been returned and its refund is done, each part goes back to its seller as a draft: the same listing, with its photos, fitment and old price, for the seller to check and publish. It never goes straight back on sale, and the seller is told. A return of part of an order, or one not yet refunded, changes nothing | P1 |

### Offers

| ID | Requirement | P |
|---|---|---|
| O-1 | Buyers can counter back: up to three buyer offers per listing, strict turns, 72 hours a turn. A seller's counter never goes above the asking price | P0 |
| O-2 | An offer below the seller's lowest is declined, uses one of the three, and never reveals the number | P0 |
| O-3 | The seller's lowest price is private. Showing it is a choice, off by default | P0 |
| O-4 | Every move is one safe database step and keeps the terms it was made on | P0 |
| O-5 | A seller can cancel an accepted offer only before checkout begins | P0 |
| O-6 | Offers are not available on DRVN Shipping listings, which are priced at checkout | P0 |

### The agent

**Off at launch.** No member sees agent controls. It is opened from Selling when it is switched on. The shapes it is built to are in [`decisions/agent-foundations.md`](decisions/agent-foundations.md).

| ID | Requirement | P |
|---|---|---|
| AG-1 | One agent per member, covering selling, buying and the Garage | P0 |
| AG-2 | For sellers: a lowest price, a target and a style. It counters inside those limits and recommends accepting; it does not accept by itself at launch | P0 |
| AG-3 | For buyers: a ceiling and a style. It can accept a counter under the ceiling. The member always pays | P0 |
| AG-4 | It never messages other people. An offer it sent says so in the history, at acceptance and at checkout | P0 |
| AG-5 | Prices come from rules and the owner's limits, never from the AI model | P0 |
| AG-6 | Approving limits allows counters inside them. Every other change asks first | P0 |
| AG-7 | Its page shows Needs you, Working and Done, and its settings | P0 |
| AG-8 | Talking to it is for getting things done on DRVN. Full screen on a phone, a side panel on a wide screen | P1 |
| AG-9 | Garage jobs: update my build, list what came off, paste a build, listing from photos | P1 |
| AG-10 | A small Agent action on listings, offers, cars and mods opens it on that thing | P1 |
| AG-11 | Every task works without it | P0 |
| AG-12 | Admin can pause it, in whole or in part, without touching existing offers or orders | P0 |

### Admin

| ID | Requirement | P |
|---|---|---|
| AD-1 | Admin uses the same design system and components as the rest of DRVN, at a working density. Its pages and what they do stay as built | P1 |
| AD-2 | The Cars page holds every car a member typed because the list doesn't have it (G-9), with the garage cars and parts that say it. Staff choose which listed car it is, add it to the list, or leave it as typed. Choosing or adding ties every car and part that says it, and each decision is in the audit log | P1 |

### Launch settings

What is on and off at launch is recorded in [`release-evidence/launch-configuration.md`](release-evidence/launch-configuration.md). Order emails are sent from launch: a sold part, the buyer's receipt, dispatch and delivery, disputes, refunds and the payout-setup reminders reach the member's inbox as well as their notices, and a live deployment does not start without an email provider ([decision](decisions/order-emails-at-launch.md)). DRVN launches when Neil says it is ready.

## 5. What we measure

Orders, listings, follows and saves are counted from the database. Anything about what a visitor looked at needs analytics, which is off until Neil switches it on.

- **Do people find something to buy?** Searches that end on a part, searches with no result, where part views come from.
- **Do parts arrive?** Parts listed, and how many came from an import or from a part coming off a car.
- **Do parts sell?** Share sold within 30 days, time to first sale, completed orders.
- **Does the car help?** Share of members with a car, share of orders for parts shown for that car.
- **Does following work?** Members following a seller, orders from followed sellers.
- **Do they come back?** Second orders, as a buyer and as a seller.
- **Is the fit line honest?** Returns and disputes about fit, per completed order.

## Parked

| Idea | Comes back when |
|---|---|
| Posting, comments, reactions, a feed, Explore, Trending | Neil's separate work on social defines it |
| The agent | The launch configuration turns it on |
| A learned Home | The rules plainly fail one kind of member |
| Onboarding by intent | It is scheduled as its own piece of work |
| Away mode | Sellers ask, or late dispatch becomes a complaint |
| Dispatch-time statistic | Orders record paid and shipped times reliably |
| Buy now on cards | People drop out between cart and checkout |
| The agent accepting offers by itself | Sellers rarely cancel in the beta |
| "Find one that fits my car" watches | There is enough for sale for them to find things |
| Outside agents | The agent's abilities are stable and there are users |
| Admin and analytics agents | The member agent is proven |
| Maintenance, notes, records | Members ask unprompted |
| Adding a part you bought to a car (C-1). It is built and hidden: the order page no longer offers it | Editing a car offers "Add a part you bought", where a build sheet is worked on |
| Shops, catalogue sync, stock, product ratings | Real shops ask to list more than one of something |
| Part history across cars, whole-car sales | Purchases are regularly added to cars, and parts sales are healthy |

## Retired ids

These are never used again. The document named beside each says what it meant.

| Ids | Replaced by | Read in |
|---|---|---|
| H-1 to H-4, E-1 to E-4, W-1 to W-5, A-3 | Removed | `DRVN-PRD-2026-09.md` |
| H-5, H-8, H-9, H-10, H-12, H-13 | H-15 to H-21 | `DRVN-PRD-2026-12.md` |
| N-4 | N-7 | `DRVN-PRD-2026-12.md` |
| M-2, M-4, M-5 | M-13, M-15, M-14 | `DRVN-PRD-2026-12.md` |
| P-1 | P-11 | `DRVN-PRD-2026-12.md` |
| G-1 to G-4 | G-7, G-8 | `DRVN-PRD-2026-12.md` |
| E-5, E-6, E-7, W-6, W-7, W-8 | Done. What they asked for is true and is covered by N-2, N-6 and section 2 | `DRVN-PRD-2026-12.md` |
| D-1 to D-10 | Recorded as decisions | `decisions/marketplace-first.md` |
