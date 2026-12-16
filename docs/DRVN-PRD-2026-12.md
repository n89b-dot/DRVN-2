# DRVN Product Requirements — December 2026 direction

> **Superseded on 15 December 2026 by [`PRD.md`](PRD.md)**, which is the current product definition. Kept as history.

> **Status (2026-12-08):** Approved by Neil on 8 Dec 2026. This is the product definition DRVN is being built towards. It supersedes [`DRVN-PRD-2026-09.md`](DRVN-PRD-2026-09.md), which is retained as history; where the two disagree, this document wins. The work that delivers it is in `plans/2026-12-marketplace-first-plan.md` (in git history), and the decision is recorded in [`decisions/marketplace-first.md`](decisions/marketplace-first.md).
>
> **Where it comes from.** Neil's direction notes and conversation of 5 Dec 2026 (launch as a marketplace, social later), his steer of 7 Dec (no posting; removed code is deleted), the Glasshouse v5 mockup's arrangement of pages (`design-mockups/glasshouse-v5/README.md`, 4 Dec), the marketplace-first review of 5 Dec, and a check of that review against `main` at `f4691926`.
>
> **Not in this document.** Who DRVN recruits first (Neil's own work). Whether DRVN takes the Glasshouse look (decided separately, after this). Hosting, email, Stripe and the other owner launch items (tracked in the Intelligence OS).

## Decisions

D-1 to D-4 were answered by Neil on 7 Dec 2026. D-6 to D-9 came out of the removal audit of 7 Dec (§8) and were answered by Neil the same day. D-10 came out of the second review of that audit and was answered the same day, as was D-5. No decision is open. Neil approved the document on 8 Dec 2026, so each answer below is a ruling.

| | Decision | Answer | Notes |
|---|---|---|---|
| D-1 | Where a signed-in member starts | **Neil, 2026-12-07: Home is kept**, as a page of parts (§4.2) | The Marketplace stays its own page, one tap away |
| D-2 | Posting | **Neil, 2026-12-07: gone.** There is no posting on DRVN at launch: no updates on a car, no composer, no reactions, no comments (§4.8) | Social is planned separately. A part keeps its public questions and answers |
| D-3 | Likes | **Neil, 2026-12-07: kept on parts.** A part can be saved and liked, as today; so can a car | Reactions on posts go with posting (D-2) |
| D-4 | What happens to the code of a page that leaves | **Neil, 2026-12-07: removed.** The code is deleted, not hidden. For posts the data goes too (D-6); all other member data stays in the database (§8) | `main` is tagged first, so every removed page can be read again |
| D-5 | Following a car | **Neil, 2026-12-07: members only.** A car cannot be followed. The car page's Follow button, the list of followed cars on Saved, the Followers figure in the Garage and the "followed your car" notice go, and existing car follows are deleted | Saving and liking a car stay. The follow section on Home is sellers only |
| D-6 | Old posts and their photos | **Neil, 2026-12-07: deleted.** Posts, comments, reactions and post photos are deleted from the database and from storage, after a copy is put in a folder outside the repo in case the images are wanted (§5) | Until they are deleted any visitor can read a published post through the API, whether or not a page exists. Every account before launch is test data (ruling of 2026-11-10) |
| D-7 | How a member deletes an old post | **Not needed.** D-6 deletes every post, so nothing is left for a member to delete | The Privacy page's sentence about deleting an update goes with the rest of the rewording (§8) |
| D-8 | The Garage's main action on a car | **Neil, 2026-12-07: dead buttons are removed.** "Post update" goes and nothing replaces it; "Edit the car" is the first action | "List a part" for that car is the natural main action if one is wanted later |
| D-9 | What ranks the car tiles on the landing page | **Neil, 2026-12-07: nothing new is built.** The landing page is to be redesigned. It stops asking for the post ranking and shows what it already falls back to, recent public cars | The redesign is its own piece of work |
| D-10 | Where "See all" goes from Home's sections | **Neil, 2026-12-07: only where a filter exists.** The Marketplace can filter by one car and sort by newest, so **For your cars** and **Newly listed** link to it. It has no filter for "who I follow" or for several makes at once, so those two sections show more in place and have no link | No new Marketplace filters are built |

## What this reverses

Each of these is an earlier ruling, reversed by the approval of 8 Dec 2026. Nothing else in the September PRD is reopened.

- **"One product, two front doors"** (September §1). There is one way in: parts for sale.
- **Explore as a destination** (§4.3). It leaves the navigation.
- **Home as a feed of posts** (H-1 to H-4) and the **Post button in the top bar** (N-3).
- **Posting** (§4.8, W-1 to W-5, and loop A-3): the quick post, the full editor, updates on a car, reactions and comments.
- **"Every post is about a car or a part and has a photo"** (principle 3 and a September goal). There are no posts.
- **The phone bar of 2026-10-17** (N-4: Explore · Marketplace · Home · Garage · Agent).
- **"Two search bars are fine"** (2026-09-24). One search, and it finds parts.
- **"No personalisation" (principle 4) and the non-goal "personalised Home"**, narrowly: Home is ordered by fixed rules from a member's own cars and follows. A learned or per-member layout stays a non-goal.
- **"No push or email for new listings"** (September B-2), in part: a new part from a seller you follow sends an in-app notice. Still no email and no push.
- **The marketplace head line** "Find the part. See the car it came off." (M-1). Neil, 2026-12-04: the car a part came off supports the pitch; it is not the pitch.

## 1. The product

**DRVN is the marketplace for parts for modified cars. You shop by the car you drive, every seller has a garage you can look at, and the part that comes off one car goes on to the next.**

One marketplace, with the car as context. The community is the long-term goal and is added later, on top of a marketplace people already use.

- **Marketplace** is everything for sale: search, categories, filters, cart and checkout. It works with no account.
- **Home** (signed in) is the Marketplace arranged for you: parts for your cars, new parts from sellers you follow, then everything newly listed.
- **Garage** is your cars and what is on them. Adding a car gets you parts for it, and what comes off it is the easiest thing to list.
- **Profile** is a member's shop: their cars, their parts for sale, what they have sold, their reviews.
- **Selling** is everything a seller manages: listings, offers, orders, payouts.

### What changed from September

September defined DRVN as car-centred with community and commerce as two equal ways in. The public landing page moved back to "the parts marketplace for modified cars" on 2026-10-17, but the signed-in product stayed social: Home is a feed of posts with three recommended parts beside it. A buyer who signs in loses the marketplace they were promised. This document makes the signed-in product match the front door.

- Home becomes a page of parts. Explore leaves the product. So does posting: there are no updates, reactions or comments. A part keeps its public questions and answers.
- Follows, saves, likes, the Garage, mods, the public car page, the profile and its store, and the three loops all stay. They are the reasons to look at a seller.
- The commerce system is not touched: listings, search, cart, checkout, offers, orders, returns, payouts and the admin tools are as built.
- A page that leaves is removed from the code, not hidden. Posts are deleted from the database as well, after a copy is taken; other data stays (§7, §8).

### Principles

1. **The car gives context; it is never a gate.** You can list tyres with no car behind them, buy with no account, and shop with no garage. (Carried.)
2. **There is always something to buy in front of you.** A visitor sees parts for sale on the first screen, and so does a member on every page that is not their own admin.
3. **Following means "show me what they list".** A social feature is in the launch product when it helps someone buy or sell. The rest waits.
4. **Rules decide what you see, and they are the same rules for everyone.** Home is ordered by your cars, who you follow and what is newest. No learned ranking, no layouts per member.
5. **Never claim more fit than the evidence shows.** A part off the same model is described as that. "Fits" is said only when the listing's own fitment says so.
6. **Software acts only inside limits you set.** (Carried; the agent is off at launch.)
7. **Cut means removed.** A page that leaves the product leaves the code, so the code describes the product. Member data is not dropped to get there, with one exception Neil ruled: posts, their comments, reactions and photos are deleted after a copy is taken (D-6). Follow, save, like and block are marketplace features and stay.

### Vocabulary

Home, Marketplace, Garage, Profile, Store, Selling, Agent. "Explore", "post" and "update" leave the product's vocabulary. Not "Shop" for the Marketplace, not "feed" on any screen.

## 2. Goals and non-goals

**Goals**

- A first-time visitor sees parts for sale on the first screen of `/` and can search without an account.
- A signed-in member's first screen is parts, and a member with a car sees parts for that car first.
- Search finds parts, from every page, and says so.
- Following a seller means seeing their new parts.
- No screen says a part fits a car unless the listing's own fitment covers it.
- A shopper never has to post, follow or add a car to buy.
- Changing a part on a car is the easiest way to create a listing. (Carried.)
- A seller can bring a listing over from a post elsewhere by pasting its link. (Launch configuration: on.)
- A person's store looks and works like the marketplace. (Carried.)
- The commerce system is not rebuilt. Code for pages that leave is removed, and no member data is dropped.

**Non-goals this cycle** (each is a ruling, not an oversight)

- Posting of any kind: updates on a car, the quick post, the editor, reactions, comments on anything. (Removed: §7.)
- Explore as a destination, a mixed feed, Builders to follow, Trending, the Local tab. (Removed: §7.)
- A second app, a new repository or a new database for the marketplace. A rewrite of commerce.
- A learned, modular or per-member Home. Onboarding by intent.
- The agent at launch. §4.9 stays the definition for when it is switched on.
- Maintenance, notes, records, car facts, "% complete".
- Polls, video upload, location tags, reposts, communities, free-form "what's on your mind" posts.
- Direct messages from a profile. Away / holiday mode. Buy now on marketplace cards. Dispatch-time statistics.
- Horizontal content shelves. New accent colour. New typeface. Sidebar artwork.
- Separate shop entity, catalogue sync, stock, product ratings, brand strips, sale events, bulk edit, stats dashboards.
- Whole-car sales. Part history across several cars.
- Names for cars (ruled out 2026-11-28).
- Build intelligence (ruled out 2026-10-18).
- Agents messaging other people. Automatic payment. Agent auto-accept of offers at launch. Open-ended chit-chat with the agent. Dynamic bundles. Admin and analytics agents.

A community-built product record (one entry per real part, grown from DRVN's own listings, Garages and sales) is **not** "catalogue sync": nothing is fed in from brands or retailers.

## 3. Design system rulings

- **Typeface unchanged:** IBM Plex Sans and IBM Plex Mono, as in `docs/site/typography.md`.
- **Accent unchanged** (`--live`). **Light theme unchanged.**
- **Dark theme moves to a cooler paper** (one block, `[data-theme="dark"]` in `src/app/styles/00-tokens-base.css`): `--paper #121418`, `--paper-deep #0c0e11`, `--tile #1c1f25`, `--tile-2 #171a1f`, `--ink #eceef2`, `--dim #8a909b`, `--img-fallback #22262d`, `--on-ink #14161a`, `--ghost-hover #262a31`; ink-tint tokens swap `240,238,229` → `236,238,242`.
- **Reuse before create.** Screens are composed from the registry. A new component is made only when it is clearly better than extending or composing an existing one, and it is then registered, documented and given a specimen. CSS-only needs become named recipes, not wrapper components.
- If imagery is ever generated, use the Higgsfield MCP. Nothing here requires it.
- **Glasshouse is not ruled here.** The concept in `design-mockups/glasshouse-v4` and `glasshouse-v5` is under review, and whether DRVN takes its look is a separate decision made after this document. Until then the rulings above stand. This document uses v5 only for what is on each page and in what order.

## 4. Requirements

Priority: **P0** the direction doesn't hold without it · **P1** needed for the screens to be real · **P2** later.

State is measured against the September PRD: **Carried** no change asked, as September defined it · **Change** exists and changes · **New** · **Removed** leaves the product; its code is deleted (§7, §8) · **Decision** a ruling with nothing to build.

### 4.1 Shell and front door

| ID | Requirement | P | State |
|---|---|---|---|
| N-1 | Rail order: Home, Marketplace, Garage, then Selling, Messages, Profile, Settings. No Explore row. No Agent row while the agent is off | P0 | Change |
| N-2 | **One search, and it finds parts.** The top bar's search is on every page and its label says what it searches ("Search parts"). Suggestions list parts first, then sellers, then cars; Enter opens the Marketplace on those words. On the Marketplace the top bar is that page's search and no second field is drawn on wide screens. On a phone, search is the first thing on Home and on the Marketplace | P0 | Change |
| N-3 | The Post button leaves the top bar; nothing on DRVN starts a post (§4.8). **List a part** is the one filled action in the shell | P0 | Change |
| N-4 | (Reverses 2026-10-17.) Below 1081px a bottom bar: **Home · Marketplace · List a part · Garage · Messages**. List a part is the centre and the one filled item; Messages carries a dot when something is unread. Profile, Notifications and Cart stay in the top bar; the Index menu stays for everything else. Signed out: Marketplace · Sell · Join (draft: Sell opens sign-up and returns to the sell form). The bar hides on checkout and the sell form | P0 | Change |
| N-5 | Messages shows an unread count | P1 | Carried |
| N-6 | `/explore` leaves every navigation surface and the sitemap. The address redirects to the Marketplace, carrying search words across. Public car pages and profiles keep their addresses | P0 | New |
| F-1 | The landing page keeps its headline, **the parts marketplace for modified cars**, the "What do you drive?" picker and its two actions. Its first screen shows real parts for sale and a search field. The pitch leads with fit and buyer protection; the car a part came off is one supporting point lower down (Neil, 2026-12-04). A signed-in member who opens `/` goes to Home | P0 | Change |
| F-2 | The landing page's title and description say "parts marketplace for modified cars". The lockup is the wordmark alone: the line beside it ("Builds and parts") was removed on 8 December 2026 (Neil's call: change it to what makes sense, or remove it) | P1 | Carried |
| F-3 | Sign-up, onboarding and return-to-where-you-were are unchanged. Onboarding still ends on add-a-car with "Skip — just browsing", and Skip goes to Home | P0 | Carried |

### 4.2 Home

Home is kept (D-1). September's H-1 to H-4 are replaced; the new rows take new numbers so that no old id changes meaning.

| ID | Requirement | P | State |
|---|---|---|---|
| H-7 | Home is a page of parts for sale. It has no feed of posts, no tabs and no post box. The first screen, on a phone and on a wide screen, shows parts a member could buy | P0 | Change |
| H-8 | Sections in this order, each a grid of the Marketplace's own card with "See all" opening the Marketplace on the same filter where the Marketplace has one (D-10: For your cars and Newly listed; the other two show more in place): **For your cars** (one block per car, main car first) · **From sellers you follow** (newest first, at most three in a row from one seller) · **More for your makes** · **Newly listed**. A section with nothing to show is not drawn. Newly listed pages on, so Home is never empty while anything is for sale | P0 | New |
| H-9 | A card that is in a section for a reason says why in one line: the fit wording of FT-1, or "You follow {name}". A member's own parts are left out | P0 | New |
| H-10 | Under For your cars, one line: "That's everything for your cars right now". No alert button (M-10). With nothing listed for them it reads "Nothing is listed for your cars yet" | P1 | New |
| H-11 | A member with no car sees Newly listed and one line asking what they drive, which opens add-a-car. It is an offer, never a gate | P0 | New |
| H-12 | Wide screens, side column: **Your cars** (main first; each row says how many listed parts are for that car and opens the Marketplace on it) · **Sellers to follow** (members with parts for sale whom you do not follow, owners of your own model first). Replaces September's H-4 | P1 | Change |
| H-13 | Categories are one tap from Home | P1 | New |
| H-14 | The order comes from fixed rules over the member's cars, follows and listing dates. No model and no learned ranking | P0 | Decision |
| H-5 | Phones: one column; side-column blocks become full-width blocks lower on the page; nothing scrolls sideways | P0 | Carried |
| H-6 | "Needs you" and seller figures stay in Selling, not on Home | P1 | Carried |
| H-1, H-2, H-3 | The Following · For you · Local feed and the quick post box | — | Removed |

### 4.3 Explore

| ID | Requirement | P | State |
|---|---|---|---|
| E-6 | Explore is not linked from anywhere a member or visitor can reach (N-1, N-4, N-6) | P0 | New |
| E-7 | What Explore was used for is reached another way: a seller or a car through search suggestions (N-2), a car through the part that came off it, a member's other parts through their profile | P0 | New |
| E-5 | Parts are visible to signed-out visitors in the Marketplace, in search and in suggestions | P0 | Carried |
| E-1 to E-4 | The wall, its card kinds, its segments, Trending and Builders to follow | — | Removed |

### 4.4 Marketplace

| ID | Requirement | P | State |
|---|---|---|---|
| M-1 | The page head says what the Marketplace is and that orders are protected (was "Find the part. See the car it came off."). On wide screens the top bar is this page's search (N-2), with the vehicle control beside it. The main car is offered as the first one-tap choice — never applied for the visitor; an explicit or URL-supplied vehicle wins and a cleared filter stays cleared | P1 | Change |
| M-2 | Category tiles stay icons with counts | P0 | Carried |
| M-3 | Desktop left sidebar: Category, Brand, Condition, Price, Ships from, Fits my garage. Below desktop width: today's sheet, same fields | P0 | Carried |
| M-4 | Four / three / two cards across | P0 | Carried |
| M-5 | Card: photo + bookmark · title · price · condition and grade · fitment · one line of description · seller photo, name, "N for sale" · "Off my {car}" → build · add-to-cart. No rating, no car thumbnail, no Buy now | P0 | Carried |
| M-6 | Brand on listings: prefilled from the mod or importer, matched from titles otherwise, backfilled, editable. Saved searches and their alerts understand it | P1 | Carried |
| M-7 | Optional "miles on this part" for used parts | P1 | Carried |
| M-8 | Item page, cart, guest checkout and Q&A unchanged, with brand and miles in the record block (M-6, M-7). "Posts about this part" (W-4) goes with posting (§4.8). The item-page redesign is its own session. Offers follow negotiation v2, §4.9 O-1…O-6 | P0 | Change |
| M-9 | (2026-11-07, Neil's ruling R-directcontact) **Message seller** on an item page: a signed-in buyer can ask the seller about a part for sale; it lands in their conversation, where the seller replies. New contacts are limited in the database, and a block between two members stops it (and every other contact), except messages about an order they share. Direct messages from a profile stay a non-goal, and agents never message people (AG-4) | P0 | Carried |
| M-10 | **Alerts.** A search is saved from the Marketplace result row, as today, and its alert is switched on from the Saved page. There is no one-tap "Alert me to new parts" button (Neil, 2026-12-07). The launch configuration has no email provider, so a match is an in-app notice and is not mailed (OS id R-email) | P1 | Carried |
| M-11 | A part's questions and answers are public and are the one place people write about a part. There are no comments on parts | P0 | Decision |
| M-12 | A part can be saved and liked, as today (D-3) | P1 | Carried |

**Fit wording**

Today the recommender matches a member's car to a listing's source car on make and model only, then says "Fits your {car}" (`recommend_listings` and `src/lib/recommendations.ts`). The Marketplace's own fit code is more careful and is the rule from here on.

| ID | Requirement | P | State |
|---|---|---|---|
| FT-1 | One vocabulary says why a part is shown for a car, everywhere it is said: cards, Home, recommendations, the item page, alerts. It is the evidence contract already in `src/lib/marketplace/fitment.ts` (`explainMatch`): seller-stated match · from the same model · year needed · outside the seller's years · not confirmed | P0 | Change |
| FT-2 | "Fits your {car}" is said only when the listing's own fitment covers that car, year included where the seller gave years. A part that only came off the same make and model says that ("Off a {year make model}"), and is never called a fit | P0 | Change |
| FT-3 | `recommend_listings` and its TypeScript fallback return the kind of evidence, not a sentence. Each screen writes the words from FT-1. Nothing groups or filters on the wording | P0 | Change |
| FT-4 | No fit statement is drawn from a shared make or platform alone | P0 | Decision |

### 4.5 Profile and Store

| ID | Requirement | P | State |
|---|---|---|---|
| P-1 | Header: banner (main car's cover if public, else another public car's cover, else a plain header — no new setup step), avatar, name, bio, location, links; followers · following · cars. No About block | P1 | Carried |
| P-2 | Visitor actions: Follow (compact) · **Store** · share. No Message | P0 | Carried |
| P-3 | Tabs: Overview · Garage · Parts · Reviews; owner also sees Saved. No Updates tab, no Builds tab, no activity log | P0 | Change |
| P-4 | Overview: main car · parts for sale | P1 | Change |
| P-5 | Main car: drives featured car, default banner, car order everywhere (main first, then newest), Garage focus, and the first suggestion in the Marketplace vehicle picker | P1 | Carried |
| P-6 | Parts tab = the store: the marketplace grid and card for this seller; All / Active / Sold; owner gets status badges and edit links. Allowed statuses are decided on the server from who is viewing (public: active + sold), never from the URL; seller and status filter before counting and paging | P0 | Carried |
| P-7 | Trust strip: rating · sold · member since | P1 | Carried |
| P-8 | Store note: one short line pinned above the grid | P1 | Carried |
| P-9 | Seller default: offer floor as a % of price. The floor itself is private (O-3) | P2 | Carried |
| P-10 | Only a member can be followed (D-5). Following a member puts their new parts on your Home (H-8) and sends you a notice when they list one (B-2). The member who is followed gets a notice, as today; the one who taps Follow gets none (Neil, 2026-12-07) | P0 | Change |

### 4.6 Garage and parts by link

| ID | Requirement | P | State |
|---|---|---|---|
| G-1 | Switcher strip: every car, main first, plus All cars (today's list) and one Add vehicle | P0 | Carried |
| G-2 | Focused car: cover with a gradient scrim so text reads on any photo; no user text on the image | P0 | Carried |
| G-3 | Stat strip from existing data (engine, drivetrain, trim, mods, parts live, sold); tiles render only with values; fewer than three → no strip. The updates count goes with posting and the followers figure with car follows (D-5) | P1 | Change |
| G-4 | Tabs: Overview · Mods · Parts · Media. "Next" to-dos and earnings kept as an Overview section to evaluate | P1 | Carried |
| G-5 | Parts tab: for sale and sold from this car, plus "came off, not listed" with List it | P0 | Carried |
| L-1 | "Add mod" opens on *Paste a product link*; typing stays first-class; paste-a-list unchanged | P1 | Carried |
| L-2 | Fills title, brand, part number, image, shop, reference price; everything editable; a failed fetch falls back to typing | P1 | Carried |
| L-3 | Public build page shows the mod's thumbnail and a plain link out | P1 | Carried |
| L-4 | A shop's product photo never becomes a listing photo | P0 | Carried |
| G-6 | Each car offers **Parts for this car**, opening the Marketplace on it | P1 | New |

### 4.7 The three loops

**A — Change a part, sell the old one**

| ID | Requirement | P | State |
|---|---|---|---|
| A-1 | Removing or replacing a saved mod asks inline: "What happens to the old part?" → List it · Just remove it. **Replace** is its own action: the old row keeps its id and is marked removed; the replacement is a new row. Editing in place is for typos. "Delete — added by mistake" remains, but is not offered on a row with a linked listing | P0 | Carried |
| A-2 | Removal is a state, not a delete. "Came off this car" on the public build and in the Garage | P0 | Carried |
| A-3 | The composer's sell link on a removed or replaced part. Goes with posting (§4.8); A-1, A-2 and A-4 carry the loop without it | — | Removed |
| A-4 | "List it" saves the sheet first, then opens the sell form prefilled from the mod and car. Abandoning leaves the part under "Came off this car". If the row already has a linked listing (including a draft), List it opens that listing | P0 | Carried |

**B — A listing reaches the people following you**

| ID | Requirement | P | State |
|---|---|---|---|
| B-1 | A new listing from a seller you follow appears on Home under **From sellers you follow** (H-8). Order is stable across pages; at most three in a row from one seller | P0 | Change |
| B-2 | (Neil, 2026-12-07; reverses "Home only".) A member gets an in-app notice when a seller they follow lists a part: one notice per seller per run of the alert job, naming how many parts and linking them, so a seller who lists many at once sends one. It has its own switch in notification settings, on by default. Nothing is sent about a member's own parts, across a block, or when a part is edited. No email and no push | P1 | New |

**C — Buy a part, add it to your car**

| ID | Requirement | P | State |
|---|---|---|---|
| C-1 | Delivered or completed order, per item → "Add to a car in your garage", built from the order item's frozen purchase record (not the live listing), once only; the mod line shows "Bought on DRVN · off {car}" when the source build is public | P1 | Carried |

### 4.8 Posting

Neil, 2026-12-07: there is no posting on DRVN at launch. Social is planned separately and returns as its own design, not by restoring these pages.

| ID | Requirement | P | State |
|---|---|---|---|
| W-1 to W-5 | The quick post, the full editor, tagging a part in a post, "Posts about this part" | — | Removed |
| W-6 | Nothing on DRVN starts, shows or links to a post, a reaction or a comment: not Home, the Garage, the public car page, the profile, the item page, Saved, Notifications, search, the sitemap or a share image | P0 | Change |
| W-7 | The composer, the update editor and update pages are removed from the code. Their addresses stop existing; nothing is redirected or migrated, because every account before launch is test data (ruling of 2026-11-10) | P0 | Change |
| W-8 | Existing posts, photos, reactions and comments are deleted from the database and from storage once no page reads them, after a copy is put in a folder outside the repo (D-6). Account export and account deletion lose their post sections | P0 | Change |
| W-9 | A public car page still shows the car: its photos, its mods, what came off it and the parts for sale from it. What it shows where updates were is settled in the build plan | P1 | Change |

### 4.9 Intelligence — the DRVN agent

**Off at launch** (launch configuration, `AGENTS_BETA` absent; no member sees agent controls). The section is carried so the definition is in one place for when it is switched on. One change follows from N-4: there is no Agent tab on the phone and no Agent row in the rail; the agent is opened from Selling. One follows from §4.8: the agent's Garage jobs no longer include posting an update.

Every member can have an agent that does the tedious work around buying, selling and keeping a build up to date, inside limits the member sets. To the member there is **one** agent; "seller" and "buyer" are internal scopes. Its first job is negotiating offers. Underneath, DRVN keeps a growing record of cars, generations, products and fitment so the agent can answer harder questions over time. The rollout order, the safety gates and the reasoning are in `plans/2026-10-agent-and-graph-plan.md` (in git history); the shapes every phase builds to are in [`decisions/agent-foundations.md`](decisions/agent-foundations.md).

**Negotiation v2 — for everyone, agent or not**

| ID | Requirement | P | State |
|---|---|---|---|
| O-1 | Buyers can counter back (eBay's model): up to 3 buyer offers per listing, counter-backs included, counted across every thread a buyer opens on that listing; strict turns; a seller counter never exceeds the asking price; each turn replaces the last; 72-hour expiry per turn | P0 | Carried |
| O-2 | An offer below the seller's minimum is recorded as a declined round and uses one of the buyer's 3 offers; the refusal never reveals the number | P0 | Carried |
| O-3 | The seller's minimum is private — unreadable through the database API, not just hidden on the page. Showing it on the listing is an opt-in toggle, off by default; minimums shown today become hidden when the toggle ships | P0 | Carried |
| O-4 | Every move, human or agent, is one atomic, retry-safe database step. Each issued round keeps a snapshot of its terms (amount, expiry, who sent it, the limits in force); accepting an outstanding round honours that snapshot even if limits or price changed later | P0 | Carried |
| O-5 | A seller may cancel an accepted offer only before checkout begins; after that, the normal order and refund rules apply | P0 | Carried |
| O-6 | Offers stay unavailable on DRVN Shipping listings, which are priced at checkout | — | Carried |

**The agent**

| ID | Requirement | P | State |
|---|---|---|---|
| AG-1 | One agent per member covering selling, buying and the Garage | P0 | Carried |
| AG-2 | Seller — "Let DRVN handle offers": a minimum, a target (default: asking price) and a style (Firm · Balanced · Flexible). The listing keeps one minimum (O-3); the agent's can only be stricter, never lower. Turning it on, the seller confirms once per listing that the agent's counters are binding. The agent counters inside the limits and recommends accepting, with a reason; it does not auto-accept at launch | P0 | Carried |
| AG-3 | Buyer — "Negotiate for me": a ceiling stated as item price or item + shipping, plus a style. The agent accepts a seller counter within the ceiling on its own. Payment is always made by the member | P0 | Carried |
| AG-4 | Agents never message other people. An offer an agent sent carries a quiet "via agent" in the offer history, and the accept screen and checkout summary say when an agent set the price | P0 | Carried |
| AG-5 | Prices are set by rules from the owner's limits, never by the AI model; the model understands requests and writes words | P0 | Carried |
| AG-6 | Approving the agent's limits authorises its counters within them without asking each time. Every other change the agent makes shows a confirm card first; drafts never publish themselves | P0 | Carried |
| AG-7 | Agent home: Needs you · Working · Done, plus settings (Off · Suggest · Act within my limits). Notifications open the specific task | P0 | Carried |
| AG-8 | Chat with the agent, for getting things done on DRVN — not open-ended conversation. It is opened from Selling on every screen size (N-1, N-4): full screen on a phone, a non-modal side panel on desktop that stays open while browsing. One design, two containers | P1 | Change |
| AG-9 | Garage jobs through the agent, one at a time: update my build (from words, a link or a photo; the replaced part is marked removed and listing it is offered) → list the parts that came off → paste your build → listing from photos. Posting an update went with §4.8 | P1 | Change |
| AG-10 | A small "Agent" action on listings, offers, cars and mod rows opens the agent with that object as context | P1 | Carried |
| AG-11 | Every task works without the agent. AI-assist features arrive one at a time, each also available as a plain button | P0 | Decision |
| AG-12 | Admin can pause all agent negotiation, one side, one agent or limit set, or one listing or account, without touching existing offers and orders | P0 | Carried |

Rollout: seller negotiation → buyer negotiation → chat with one Garage job → more jobs. Each step turns on for everyone behind a beta flag once the previous step's checks pass. No invited cohort.

### 4.10 Launch settings

The switches DRVN launches with are recorded in [`release-evidence/launch-configuration.md`](release-evidence/launch-configuration.md) and are not restated here. Where a requirement above depends on one (importing on, the agent off, no email provider, analytics off), it says so.

## 5. Data changes

September's data changes are built and stand. This direction adds almost nothing and removes the post tables.

| Object | Change |
|---|---|
| `recommend_listings` | Re-created to return a kind of evidence in place of the sentence "Fits your …" (FT-3). `src/lib/recommendations.ts` follows |
| Home | A read for the sections of H-8. Reuses the Marketplace query, the followed-listings rule of B-1 and the recommender. Whether it is one function or several is settled in the build plan |
| Feed, Explore and post functions | Dropped by migration once nothing kept calls them: about thirty, with the view `feed_events` (the audit lists them). `suggested_builders` is replaced by Sellers to follow (H-12). `trending_models` is dropped with no replacement: the landing page stops calling it (D-9). B-1's followed-listings rule is lifted out of the feed and kept in whatever Home reads |
| `garage_car_stats`, `saved_counts`, `saved_page` | Re-created without posts before the post tables are dropped. They read those tables, so the Garage, Home and Saved fail the moment the tables go if they are left as they are |
| `activity_posts`, `activity_images`, `activity_post_listings`, `activity_reactions`, `activity_comments` | Emptied, then dropped (D-6), in two migrations. First every post is deleted, after a copy of the five tables and the post photos is put in a dated folder outside the repo; the database's existing rules for a deleted post remove its comments, reactions, tags, saved rows and notices and queue its photos for cleanup. Then the empty tables are dropped |
| Post tables: who can write | Members can no longer insert, change or delete rows in the five post tables through the API, and the function that writes a post is dropped. Today the database's own rules allow it whether or not a page exists. Closed in the same pull request that removes posting |
| What else names the post tables | Thirty-three functions that stay (photo signing, photo cleanup, account deletion, account export, copyright takedown, the block rule, the search queue) are re-created without posts in the migration that drops the tables, before the drop. The list photo signing checks is rewritten first: it names the two post tables, and signing for the whole site stops if a listed table is missing. That list changes twice: the entries for post functions go when those functions are dropped, the entries for post tables when the tables are. The account export's contract version is raised in the same change, because a half-finished export resumes by position in its list of sections; exports in progress are finished or restarted first. Old rows in the cleanup queue, the photo-copy table and the signing table that name the post bucket are cleared before their checks are narrowed |
| Post photos | Deleted with the posts by the media cleanup job, then checked against what is really in storage: the job skips a photo whose origin is not recorded and never sees an upload that was not attached to a post, so the delete alone does not prove the folder is empty. A listing, a car or the record of a sale can point at a file in the post folder; those are counted and moved to their own folder first. The two storage buckets for post photos (`activity-images` and its public copy) are removed only when empty, and the rules and checks that name them stop naming them |
| Saving and reporting a post | Refused for new rows when posting is removed, in the database's own target rule and not only on the page; today a save written straight to the database is accepted for any post. Saved posts go when the posts are deleted; reports on posts and replies are deleted with them; the allowed values are then narrowed |
| `follows` | A follow is of a member only (D-5). Existing car follows and their notices are deleted, the table's rule is narrowed, and `set_social_relationship`, `notify_on_follow`, the owner's read rule, the block rule, `garage_car_stats`, `saved_counts` and `saved_page` lose their car branch, in the migration that deletes the posts |
| Timers | `drvn-explore-builders` (every 10 minutes) and `drvn-explore-trending` (every 2) are unscheduled in the migration that drops their functions, and the job list is changed in the database, the app and the monitoring script together. The trending timer feeds the landing page's car tiles, so it stops only after the landing page has stopped calling it (D-9) |
| Search queue | The database stops queuing search work for posts: two triggers go and four functions lose the `update` entity |
| The agent's job names | `draft_car_update` leaves the list the database holds (§4.9) |
| Notifications | The "Comments & reactions" setting goes, after the notices it governed have been deleted with the posts; a kind with no setting is otherwise always shown. The comment, reaction, post-removed and reply-removed kinds go |
| Follows, saves, likes | Unchanged, except that a post can no longer be saved |

Not needed: new tables. Dropped: the five post tables (D-6) and the two ranking tables the Explore timers fill (`explore_builder_rankings`, `explore_trending_models`). No other table or column is dropped.

## 6. Measures

Orders, listings, follows and saves can be counted from the database. Anything about what a visitor looked at needs analytics, which is off in the launch configuration; which of these are switched on is Neil's decision.

- **Does a visitor find something to buy?** Searches that end on an item page · searches with no result · item views by where they came from (For your cars, followed sellers, Newly listed, search).
- **Do parts arrive?** Listings published · share that started from an import · share that started from a part coming off a car.
- **Do parts sell?** Share of listings sold within 30 days · time from listing to first sale · completed orders.
- **Does the car help?** Share of members with a car · share of orders for a part shown under For your cars · share of purchases added to a car · share of removed mods that become listings.
- **Does following work?** Members following at least one seller · orders for a part shown under followed sellers.
- **Do they come back?** Buyers and sellers with a second completed order.
- **Is the fit wording honest?** Returns and disputes that cite fit, per completed order.

## 7. Removed and parked — and what would bring each back

**Removed.** The code is deleted. Posts and their photos are deleted too, after a copy is taken (D-6). None of these returns by restoring the old pages; each comes back, if it does, as new work with its own ruling.

| Removed | Comes back when |
|---|---|
| Posting: updates on a car, the quick post, the editor, reactions, comments | Neil's separate work on social defines it |
| Explore and a mixed feed of builds, updates and parts | The marketplace has steady completed sales and repeat buyers, and members are following sellers. Neil sets the bar |
| Following · For you · Local on Home | With the feed above |
| Builders to follow, Trending | With the feed above |

**Off or parked.** Built and switched off, or never built.

| Idea | Bring it back when |
|---|---|
| The agent (§4.9) | The launch configuration turns it on; rollout order as §4.9 |
| A learned or per-member Home | The fixed Home plainly fails one kind of member |
| Onboarding by intent | Scheduled as its own session |
| Away mode | Sellers ask, or late-dispatch complaints appear |
| Dispatch-time statistic | Orders record paid and shipped times reliably |
| Buy now on cards | Cart-to-checkout drop-off suggests it |
| Agent auto-accept of offers | The beta shows a low seller cancellation rate |
| "Find one that fits my car" watches | There's enough inventory for them to find things |
| Outside agents (MCP / API) | The agent's capabilities are stable and there are users |
| Admin and analytics agents | The member agent's runtime is proven |
| Maintenance, notes, records | Members ask unprompted |
| Shop entity, catalogue sync, stock, product ratings | Real shops ask to list more than one of something |
| Part history across cars · whole-car sales | Purchases are regularly added to cars · the parts marketplace is healthy |

## 8. How this is delivered

- **Same repository, same database.** Short branches off `main`, small pull requests, as now.
- **Tag first.** Before the first removal `main` is tagged, so every removed page can be read or recovered from that point.
- **Removed means deleted.** Pages, components, API routes, tests, stories, registry entries and style rules that only a removed feature uses are deleted, in pull requests that do nothing else. A removal never rides along with a new feature.
- **What is not removed.** `src/features/social` holds the follow, save, like and block actions the Marketplace uses and stays; only its use of post reactions goes. The public car page, the Garage and the profile stay and lose their update sections.
- **Posts are deleted; other data stays.** Posts, comments, reactions and post photos are deleted from every database and from storage (D-6), after a copy of the five tables and the post photos is put in a dated folder outside the repo, which is public. The delete is permanent. Nothing else a member made is touched.
- **The database changes in three migrations, and the app goes first each time.** This is the reverse of the rule in `supabase/MIGRATIONS.md`, which applies a migration before its pull request merges; that rule suits additions. For a removal the app that no longer uses the thing is merged and live first, and the migration follows as its own pull request. The table drop is the clearest case: the account deletion job deletes from the post table as its last step, so dropping the table under the running app would leave a deletion failed after the member's data was already scrubbed. Writes close in the pull request that removes posting. The posts are deleted, and the feed, Explore and post functions, the timers and the ranking tables go, only after every kept page has stopped reading posts. The empty post tables are dropped last and on their own, because photo signing, photo cleanup, account deletion, account export and copyright takedown all name them and are rewritten in that change. Each migration gets its `supabase/MIGRATIONS.md` row and is proved on a throwaway database first.
- **The removal audit.** A read of the code and schema on 7 Dec 2026 found 70 things the removals touch, each with a fix and the step that closes it. A second review by Codex the same day, checked against the code, added five and corrected eighteen, and the rulings on following added six more, for 81: https://claude.ai/artifact/U1RKPisaWdmuzRNhFiap6o. The build plan, `plans/2026-12-marketplace-first-plan.md` (in git history), is written from it and carries every finding.
- **Search is moved, not removed.** Every search field in the product (the top bar, both not-found pages) calls `/api/explore/suggest`, and the search job reads the Explore search library. That code becomes the product's search under N-2: it is re-homed and narrowed to parts, sellers and cars before anything named Explore is deleted.
- **Where posts reach beyond the feed.** The build plan covers each of these: the public car page, the Garage panels, the profile's data, the item page ("Posts about this part"), Saved (saved posts), Notifications and their settings, the sitemap, share images, the report button and admin queues for posts and comments, the agent's code for posting (`src/lib/capabilities/build.ts`, `src/features/agent`), the analytics event names, and the feed components in `src/components/ui` with their registry entries and specimens.
- **New work the removals uncover.** "Sellers to follow" (H-12) needs its own read; the one behind Builders to follow goes with the feed. The notice for a followed seller's new parts (B-2) is new: a job on the saved-search alert path, a notification kind and a settings switch.
- **The region field.** Settings asks for a region that only ever fed Home's Local tab. The field and its hint are removed and what members entered is kept (Neil, 2026-12-07). Country stays: order deadlines read it.
- **Words that describe removed features.** The Terms, Privacy and Copyright pages and the counsel packet speak of posts, updates and comments. They are reworded (Neil, 2026-12-07) to go live once the posts are deleted, and the change goes to counsel with the rest.
- **The Intelligence OS.** Open items about Explore, the feed or posting are closed as removed, with this document as the evidence, so they stop counting as launch work.
- **In the current design.** Built from the component registry in the Livesheet system. A Glasshouse decision, if it comes, is a later, separate piece of work, and it then has fewer pages to cover.
- **Order of work.** The fit wording (FT-1 to FT-4) is a pull request of its own and is in before Home (step 4), which is built on it. Then, one pull request each: (1) search moves out of Explore and points at the Marketplace (N-2), because every search field runs through Explore's code; (2) posting is removed and the database closed to new posts, with the post box and delete button taken off the pages that live until steps 3 and 4; (3) posts come off the pages that stay, every dead button goes and so does following a car in the app; (4) Home (§4.2), shell and navigation (§4.1), with Explore and the feed deleted; (5) the posts are deleted and storage is checked, and car follows are deleted and refused in the same migration; (6) the empty post tables are dropped, as two pull requests, app first; (7) wording, documents and leftovers. Steps 2 to 5 follow each other closely: between them posts exist with no page to manage them.
- **Tests that name September's ids** (`e2e/prd-p0-behaviour.spec.ts`, `src/app/(product)/home/tabs.test.ts` and others) change or go with the requirement they prove, in the same pull request. So does the Intelligence OS's record of evidence (`docs/plans/2026-11-readiness-crosswalk.md` and its `.json`): a check fails when it cites a test file that no longer exists.
- **Done on approval (2026-12-08), in one change:** this file lost "draft"; `CLAUDE.md`, `src/lib/docs/site.ts`, `docs/product-overview.md` and `CHANGELOG.md` point here; the September PRD is marked superseded; the direction is recorded for the Intelligence OS in `docs/decisions/marketplace-first.md`; and the build plan is at `docs/plans/2026-12-marketplace-first-plan.md` (in git history).
