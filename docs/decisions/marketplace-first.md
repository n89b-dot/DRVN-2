# Decision: DRVN launches as a marketplace for car parts

**Status: decided 8 December 2026 (Neil).** He approved `docs/DRVN-PRD-2026-12.md`
on that date. It supersedes `docs/DRVN-PRD-2026-09.md`. The work is in
`docs/plans/2026-12-marketplace-first-plan.md`. Nothing has been built or removed
yet: `main` was at `f4691926` when the code was read.

## The decision

DRVN launches as the marketplace for parts for modified cars. The community is the
long-term goal and is added later, on a marketplace people already use.

Removed from the product, the code and the database:

- **Posting**: the quick post, the full editor, updates on a car, comments and reactions.
- **Explore** as a destination, with Trending and Builders to follow.
- **The Home feed** (Following, For you, Local).
- **Following a car.** Only a member can be followed.

Kept: Marketplace, Home (as a page of parts), Garage, Profile and its Parts tab,
Selling, Messages, saved searches and their alerts, and follow, save, like and block.
The agent stays off at launch.

## Neil's rulings

His words are quoted where he gave them.

| Date | Subject | Ruling |
|---|---|---|
| 5 Dec 2026 | Direction | Launch as a marketplace for car parts; social later. |
| 7 Dec 2026 | Removed code | Removed pages are deleted from the code, not hidden. |
| 7 Dec 2026 | Home | Kept, as a page of parts for the member's cars and from sellers they follow. |
| 7 Dec 2026 | Comments on parts | None. A part's questions and answers are the one place people write about it. |
| 7 Dec 2026 | Likes | Kept on parts. |
| 7 Dec 2026 | Posting straight to the database | "Needs to not exist"; closed by migration. |
| 7 Dec 2026 | Old posts and photos | "Can be simply deleted", after a copy is saved "in some kind of folder". |
| 7 Dec 2026 | Landing page car tiles | Nothing new is built; the page is to be redesigned. |
| 7 Dec 2026 | Dead buttons | "All dead buttons should be removed." Garage's "Post update" is not replaced. |
| 7 Dec 2026 | Terms, privacy, copyright, counsel packet | Updated to match. |
| 7 Dec 2026 | Home's "See all" | "Only where a filter exists." |
| 7 Dec 2026 | Being followed | The member followed is told; the member who taps Follow is not. This is how it works today. |
| 7 Dec 2026 | Following a car | "You can only follow a member." |
| 7 Dec 2026 | One-tap "Alert me to new parts" | Not built. Alerts are switched on from Saved. |
| 7 Dec 2026 | Region field in Settings | The field goes; stored values stay. |
| 7 Dec 2026 | New part from a seller you follow | Sends an in-app notification. Reverses September's B-2 for in-app notices; no email, no push. |
| 8 Dec 2026 | The December PRD | Approved. |

## What it reverses

The September rulings this ends are listed in the PRD under "What this reverses":
two front doors, Explore as a destination, Home as a feed of posts, posting, "every
post is about a car or a part and has a photo", the phone bar of 17 Oct 2026, two
search bars, and "no push or email for new listings" for in-app notices.

## What this means for open launch items

- Launch items whose subject is Explore, the Home feed, posting, updates, comments
  or reactions are closed as **removed by this decision**, not as fixed. The
  evidence is this file and `docs/DRVN-PRD-2026-12.md` on `main`.
- Items about a page that stays (Marketplace, checkout, orders, offers, messages,
  Garage, Profile, Selling, sign-in) are unaffected.
- The removal has its own work, in eight steps, in the build plan. Its finding ids
  (A1 to I5) are the plan's own and are not OS ids. Batch ids for the steps are the
  OS's to assign; until it has, pull requests use a plain title and `Resolves: none`.
- This record was written in the repo. Nothing was written to the OS itself.

## What is not decided here

Who DRVN recruits first. Whether DRVN takes the Glasshouse look. The landing page's
redesign. What would bring each removed feature back is in the PRD, §7.
