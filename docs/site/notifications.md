# Notifications

> The notification domain: every kind, its governing preference, and the one
> delivery seam. Code: `src/lib/notifications/`,
> `src/lib/notification-prefs.ts`, migration 0009 onward.

## Shape

One table (`notifications`: kind, section, title, body, href, actor, read_at)
renders generically on `/notifications` (two sections, unread filter,
per-item read-on-open). Opening an order also marks the notifications that
point at it read (`markNotificationsReadForPage` in
`src/lib/notifications-read.ts`), so the bell stops counting what the member
has already dealt with. The bell badge, the "N unread" line and the list all
use one rule, `kindIsShown()`: a kind the member switched off in Settings is
neither shown nor counted. Reactive kinds are written by SECURITY DEFINER
database triggers; app-raised kinds (worker alerts) go through
`deliverNotification()` — the delivery boundary — which checks the governing
preference **at write time** and is the documented seam where future channels
(email, push, or a provider like Novu) would fan out.

**Novu decision (2026-08):** evaluated, not adopted. One in-app channel needs
no workflow orchestration, and DRVN must not depend on a hosted notification
service to function. The seam is `deliver.ts`; revisit when channels
actually multiply.

## Where a notification points

Three trigger functions — `notify_on_save`, `notify_on_activity_comment`,
`notify_on_activity_reaction` — used to build a post's permalink by hand as
`'/cars/' || c.slug || '/activity/' || p.id`, joining `cars` INNER to get the
slug. When `activity_posts.car_id` became nullable (W-5), that join found no
row for a carless post: the owner variable stayed null, the branch that sends
the notification never ran, and the save, comment or reaction **worked while
the author was never told**. A silent nothing is the worst failure mode a
notification can have.

All three now call `public.post_href(post_id)` (migration 198000), the SQL
twin of `postHref()` in `src/lib/activity/href.ts`. One function, two
languages, one answer: `/cars/{slug}/activity/{id}` with a car,
`/posts/{id}` without. `supabase/tests/carless_post_reach_guard.sql` asserts
that a save, a comment and a reaction on a carless post each reach the author
at that URL, and that no notification anywhere holds a `/cars//activity/`
href. (December 2026: posting is off, those three triggers no longer fire
for a post, the guard is retired with them, and the post pages and
`postHref()` are deleted. A notice already holding one of these addresses
opens the notifications list; see "Notices for pages that are gone" below.)

## Adding a kind

1. Register it in `NOTIFICATION_KINDS` (`src/lib/notifications/kinds.ts`) —
   section, governing preference, source. A unit test keeps this registry and
   `prefKeyForKind` agreeing.
2. If preference-governed, ensure the pref key exists in
   `NOTIFICATION_PREFS`.
3. Write it: a trigger migration for reactive kinds, or
   `deliverNotification()` from app code. A kind written by a database
   function a job calls is registered as a database-written kind, with the
   function named in its description.
4. Say whose words it carries in `private.notification_member_text` (a
   migration). The account-deletion scrub reads it, and the unit tests and
   the SQL guards refuse a kind it does not classify.
5. Regenerate this page's table: `npm run docs:systems`.

## Alert etiquette (brief §C/§D)

Non-transactional alerts (saved searches) are **opt-in only**: saving is
silent; alerts are a separate explicit toggle; the worker raises at most one
summary notification per search per pass; the first pass after opt-in only
stamps a baseline so nobody is alerted about inventory that predates it.

## New parts from sellers you follow (December 2026, PRD B-2)

A member is told in the app when a seller they follow lists a part. No email,
no push. One notice per seller per run of the job, never one per part:

| Parts | Title | Body | Opens |
| --- | --- | --- | --- |
| One | `Kaito listed a new part: <title>` | none | the part, `/listings/<id>` |
| Several | `Kaito listed 3 new parts` | the newest three titles, joined by ` · ` | the seller's store, `/u/<username>?view=parts` |

The count is all of the seller's new parts. The notice's record
(`listing_refs`) keeps the newest ten, which is all the column holds. The
name is the seller's display name, or `@username` without one.

**Who is told.** A member who followed the seller (a member follow; nothing
else can be followed) at or before the moment the part went on sale, has the
"New parts from sellers you follow" switch on (`followed_sellers`, on by
default), is not suspended, and is on neither side of a block with the
seller. **About what.** Parts that are for sale when the job runs, from a
seller who is not suspended. Never a member's own parts. A part that also
matches one of the member's saved searches raises both notices: the two
switches are separate.

**How it runs.** It is a second pass in `/api/jobs/saved-searches`, on that
route's half-hourly timer (`drvn-saved-search-worker`) and health record
(`savedSearches`): no new timer. The whole pass is one database call,
`public.deliver_followed_seller_notices()` (`20261208150000`, server only).
Either pass can fail without stopping the other, and the run is unhealthy if
either did.

**The marker.** `private.followed_seller_notice_cursor` is one row holding a
transaction id: how far the job has read. A part carries the id of the
transaction that first put it on sale (`listings.published_xact`). A run
takes the parts from the marker up to the oldest transaction still open, and
leaves the marker there, so a part whose transaction has not finished waits
for the next run and nothing is skipped or read twice. The notices and the
marker are written by the one call, in one transaction: if it fails neither
is kept and the next run reads the same parts again. The job's first run
only places the marker, so nothing listed before then is announced.
A run reads at most 2,000 parts and says when more are waiting.

**An edit never re-sends.** `published_at` and `published_xact` are set once,
at first publication, by the database. Editing a part, pausing it, or
relisting it changes neither, so a part is announced at most once. A part
that was reserved, paused or sold when the job read past it is not announced
later.

**When the seller leaves.** The kind is classified `actor` in
`private.notification_member_text`, and the notice's actor is the seller. The
account-deletion scrub rewrites the title to "A member who has since left
DRVN listed new parts", removes the body and the link, and clears the record
of them.

`supabase/tests/followed_seller_notice_guard.sql` proves each rule above.

## The kinds

<!-- BEGIN GENERATED: notification-kinds (npm run docs:systems) -->

Source of truth: `src/lib/notifications/kinds.ts`.

| Kind | Section | Preference | Written by | What it means |
| --- | --- | --- | --- | --- |
| `follow` | engagement | `profile_follows` | DB trigger | Someone followed your profile. |
| `save` | engagement | `car_engagement` | DB trigger | Someone saved your car, profile or post. |
| `comment` | engagement | `comments` | DB trigger | A comment on your build update. |
| `reaction` | engagement | `comments` | DB trigger | A reaction on your build update. |
| `review` | engagement | `reviews` | DB trigger | A review after a completed trade. |
| `listing_save` | marketplace | `listing_saves` | DB trigger | Someone saved your listing. |
| `question` | marketplace | `questions` | DB trigger | A question on one of your parts. |
| `offer_new` | marketplace | `offers_sales` | DB trigger | A new offer on your listing. |
| `offer_countered` | marketplace | `offers_sales` | DB trigger | The seller countered your offer — opens the offer. |
| `offer_declined` | marketplace | `offers_sales` | DB trigger | The seller declined your offer — opens the offer. |
| `offer_accepted` | marketplace | `offers_sales` | app (deliver.ts) | The seller accepted your offer — opens checkout (offer-actions.ts; the trigger no longer writes a second one). |
| `offer_counter_accepted` | marketplace | `offers_sales` | DB trigger | The buyer accepted your counter — opens the order. |
| `offer_withdrawn` | marketplace | `offers_sales` | DB trigger | An offer was withdrawn. |
| `offer_countered_back` | marketplace | `offers_sales` | DB trigger | The buyer countered your counter — opens the offer (negotiation v2, 20261017160000). |
| `offer_expired` | marketplace | `offers_sales` | DB trigger | A turn ran out and the offer expired — sent to both sides (20261017160000). |
| `offer_agent_recommends_accept` | marketplace | `offers_sales` | DB trigger | Your agent needs your answer: as seller, an offer reached your target or the buyer's final offer clears your minimum; as buyer, the seller's counter is over your max — opens the offer (A3a/A3b, 20261022100000–110000). |
| `offer_agent_deal_reached` | marketplace | `offers_sales` | DB trigger | A deal your agent reached: as seller, the buyer accepted its counter (opens the offer, where Cancel before checkout lives); as buyer, it accepted the seller's counter within your max (opens checkout) (A3a/A3b). |
| `offer_agent_out_of_rounds` | marketplace | `offers_sales` | DB trigger | Out of rounds, with the gap: as seller, the buyer has no offers left and is below your minimum; as buyer, the seller's counter is over your max (A3a/A3b). |
| `order_sold` | marketplace | `offers_sales` | DB trigger | Your part sold. |
| `order_paid` | marketplace | `offers_sales` | DB trigger | Payment confirmed on an order. |
| `order_shipped` | marketplace | `order_updates` | DB trigger | Your order shipped. |
| `order_delivered` | marketplace | `order_updates` | DB trigger | Delivery confirmed. |
| `order_disputed` | marketplace | `order_updates` | DB trigger | A dispute opened on an order. |
| `order_partially_refunded` | marketplace | `order_updates` | DB trigger | Part of an order was refunded, with the amount: to the buyer and the seller (20261111090000). The email is always sent. |
| `dispatch_reminder` | marketplace | always shown | DB trigger | A paid order is due to be dispatched within a day: once per order, to the seller (database job, 20261111090000). |
| `payout_setup_reminder` | marketplace | always shown | DB trigger | Payouts are not set up and a sale is waiting: one a day on days 3, 7 and 12 (database job, 20261111090000). |
| `receipt_due` | marketplace | always shown | DB trigger | Your untracked order will be marked delivered in a few days unless you confirm receipt or report a problem (database job, 20261006100100; only when the owner turns auto-confirm on). Never muted: it is the buyer's notice. |
| `receipt_auto_confirmed` | marketplace | always shown | DB trigger | No problem was reported in time, so your order was marked delivered (database job, 20261006100100). |
| `dispute_resolved` | marketplace | `order_updates` | DB trigger | A dispute was resolved. |
| `dispute_escalated` | marketplace | `order_updates` | DB trigger | A dispute was escalated to support. |
| `report_reviewed` | engagement | always shown | app (deliver.ts) | A report you filed was reviewed (marketplace section for listing/user reports). |
| `post_removed` | engagement | always shown | app (deliver.ts) | Moderation removed one of your posts; its text is kept in the audit log. |
| `comment_removed` | engagement | always shown | app (deliver.ts) | Moderation removed one of your replies. |
| `account_suspended` | marketplace | always shown | app (deliver.ts) | Your account was suspended, with the reason. Posting, replying, messaging, Q&A and offers are blocked. |
| `account_restored` | marketplace | always shown | app (deliver.ts) | Your suspension was lifted. |
| `password_changed` | marketplace | always shown | app (deliver.ts) | Your password was changed from Settings (readiness 53). Always sent: Supabase Auth's own password-changed email is off unless the project turns it on. Never muted. |
| `saved_search` | marketplace | `saved_searches` | app (deliver.ts) | New inventory matching a saved search with alerts on. |
| `followed_seller_listing` | marketplace | `followed_sellers` | DB trigger | A seller you follow listed parts: one notice per seller per run of the half-hourly job, with the count, opening the part or the seller's store (database function deliver_followed_seller_notices, called by /api/jobs/saved-searches; 20261208150000). |
| `copyright_takedown` | marketplace | always shown | app (deliver.ts) | Your listing or photos were removed after a copyright notice, with the admin's note and how to dispute it (R69-dmca, 20261107231002). Never muted. |
| `policy_updated` | marketplace | always shown | DB trigger | DRVN's Terms or Privacy Policy changed materially: the in-app announcement both pages promise, linking to what changed (announce_policy_update, 20261107231003). Never muted. |

<!-- END GENERATED: notification-kinds -->

**Offers and follows** (`20260928160000`):

- Every offer notification opens the offer, `/offers/<id>` — they used to
  point at `/orders`. The trigger writes `offer_new` (to the seller),
  `offer_countered` and `offer_declined` (to the buyer) and `offer_withdrawn`
  (to the seller).
- A seller's acceptance is announced once, by the app (`offer_accepted`,
  linking to the checkout the buyer now needs); the trigger no longer adds a
  second "Your offer was accepted".
- A buyer taking the seller's counter tells the **seller**
  (`offer_counter_accepted`, "Your counter was accepted", linking to the order
  it created). Before, it told the buyer and not the seller.
- `follow` is profile follows only. A car can no longer be followed
  (December 2026): the app offers no way to, so `car_follow` is out of the
  list of kinds, and the switch is "Car saves" (`car_engagement`). Notices
  already sent stay muted by that switch until they are deleted with the car
  follows (build plan step 5); `prefKeyForKind` keeps the mapping until then.

**Notices for pages that are gone** (December 2026): opening a notification
goes through `notificationDestination` (`src/lib/notifications/destination.ts`).
A notice whose stored address is a post page, which no longer exists, is
marked read and opens the notifications list.

**Messages are not notifications** (since 20260928140000). The `message` kind
and its "Messages" preference are retired: chat no longer reaches the bell,
and the rail's Messages badge — the number of people waiting on you, kept live
over realtime — is the one signal. Old `message` rows were marked read.
