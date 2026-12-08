# Build plan — marketplace first (December 2026)

> Delivers [`../DRVN-PRD-2026-12.md`](../DRVN-PRD-2026-12.md), approved by Neil on 8 Dec 2026. The decision is recorded in [`../decisions/marketplace-first.md`](../decisions/marketplace-first.md).
>
> **Status (2026-12-08): approved, not started.** No app code has changed and no database has been touched. `main` was at `f4691926` when the code was read.
>
> **Where it comes from.** A read of the code and the database schema on 7 Dec 2026 for everything the removals touch: five separate reviews (search, app code, database, the systems around them, tests and docs), each main claim checked against the files. A second review by Codex the same day, checked item by item against the code, added five findings and corrected eighteen. Neil's rulings of 7 Dec added six more. 81 findings in all, every one below with its fix and the step that closes it. The same content as a page, with filters: https://claude.ai/artifact/U1RKPisaWdmuzRNhFiap6o
>
> **How to read the findings.** They are in the audit's words, written to Neil: "you" is Neil and "I" is the session that ran the audit. Ids (A1 to I5) are this plan's own and are not Intelligence OS ids.

## What is being done

Posting (the composer, updates, comments, reactions), Explore and the Home feed are removed from the product, the code and the database. Home becomes a page of parts. Search finds parts, then sellers, then cars. Only a member can be followed. Marketplace, checkout, orders, offers, messages, reviews, saved searches and sign-in do not read or write a post anywhere, which is why this is a removal and not a rebuild. Step 4 is the one step that is a build.

## Ground rules

- **The app goes first.** The app stops using a thing before the database stops offering it. For a removal this is the reverse of the rule in `supabase/MIGRATIONS.md` (apply, then merge), which suits additions: the pull request that stops the app using the thing is merged and live first, and the migration follows as its own pull request. This plan is the recorded exception. Finding B15 is why.
- **Search leaves Explore before Explore is deleted.** Every search field in the product runs through Explore's code.
- **Removed means deleted.** Pages, components, API routes, tests, stories, registry entries and style rules that only a removed feature uses are deleted, in pull requests that do nothing else. A removal never rides along with a new feature.
- **Steps 2 to 5 follow each other closely.** Between them posts exist with no page to manage them and stay readable through the data API.
- **The delete is permanent, per database.** Step 5 takes a copy of the five post tables, the post photos and the car follows first, in a dated folder outside the repo (the repo is public), beside the earlier backups in `~/drvn-db-backups/`. Neil confirms at the point of applying migration 3 to each database.
- **Every migration** is proved on a throwaway database first, gets its `supabase/MIGRATIONS.md` row, and regenerates the schema snapshot and the generated types. Functions stay closed by default: revoke all, grant by name, pinned search path. A migration that drops a table needs its entry in `supabase/migration-targets.json`.
- **Tests are deleted, never skipped** (the release reporter counts a skip as a failure to report). A test that proves a kept rule is rewritten in the pull request that changes what it tests.
- **The readiness crosswalk is updated in every pull request that deletes a test it cites** (`docs/plans/2026-11-readiness-crosswalk.md` and its `.json`); the check N410 fails otherwise.
- **Components.** Home and the shell are composed from `src/components/registry.ts`; new CSS is a named recipe in its family file; the registry, docs and recipe ratchets pass. Read the relevant guide in `node_modules/next/dist/docs/` before writing route code (`AGENTS.md`).
- **Pull requests.** One step is one pull request unless the step says otherwise. Titles and `Resolves:` lines follow `docs/ids.md`; the batch ids for this plan are the Intelligence OS's to assign, and until it has, a pull request uses a plain title and `Resolves: none`.
- **Not in this plan.** Who DRVN recruits first. Whether DRVN takes the Glasshouse look. The landing page's redesign. Hosting, email, Stripe and the other owner launch items.

## Order of work

| Step | What | Database | PRD |
|---|---|---|---|
| Before | The fit wording (FT-1 to FT-4), a pull request of its own, in before step 4 | Re-creates `recommend_listings` | FT-1 to FT-4 |
| 0 | Before anything | No migration | PRD §8, "Tag first" |
| 1 | Move search out of Explore | Migration 1, adds only: `search_seller_ids`, `suggested_sellers` | N-2, E-7, M-1 |
| 2 | Turn posting off | Migration 2: closes writes, safe against today's app | N-3, W-6 (in part), W-7, A-3, AG-9 |
| 3 | Take posts off the pages you keep | No migration | W-6, W-9, P-3, P-4, P-10 and D-5 (in the app), G-3, M-8, D-8 |
| 4 | Home as a page of parts; Explore and the feed deleted | No migration for Home. The notification for a followed seller's new parts (D10) adds one small migration: a marker for how far its job has read | H-7 to H-14, N-1, N-4, N-6, E-6, E-7, B-1, B-2, G-6, AG-8, D-9, D-10 |
| 5 | Delete the posts | Migration 3: deletes data. Applied only after steps 3 and 4 are live | W-8, D-6, D-5 (in the database), PRD §5 |
| 6 | Drop the empty post tables | Migration 4: the delicate one. App first, then the migration | W-8, PRD §5 |
| 7 | Words and leftovers | No migration | F-2, PRD §8 "Words that describe removed features", the region field |

## Before step 4: the fit wording

Home shows why a part is there on its first screen, so the words have to be right before Home is built on them. `recommend_listings` and its TypeScript fallback return the kind of evidence, not the sentence "Fits your …"; each screen writes the words from the one vocabulary in `src/lib/marketplace/fitment.ts`. "Fits your {car}" is said only when the listing's own fitment covers that car. Finding C17 (under step 4) has the detail. Done when no screen claims fit from a shared make and model alone, and a test proves it for a part whose years do not cover the car.

## Step 0 — Before anything

**Done looks like:** Tag `main`.

No code. A tag on today's `main`, so every removed page can be read again from that point.

**Database:** No migration. **PRD:** PRD §8, "Tag first". **Findings:** 0.

**Checks before it merges:**

- The tag exists on the remote and points at the commit before the first removal.

## Step 1 — Move search out of Explore

**Done looks like:** Search keeps working with Explore still there.

The search boxes, the suggestions and the job that keeps part search current all move to their own home and point at Marketplace. Suggestions become parts, sellers, cars. Explore is still live until step 4, so its own search field and search code are re-pointed at the new home in the same change. Nothing is deleted yet.

**Database:** Migration 1, adds only: `search_seller_ids`, `suggested_sellers`. **PRD:** N-2, E-7, M-1. **Findings:** 8.

**Checks before it merges:**

- Every search field opens Marketplace; no request goes to an Explore address except from Explore's own page.
- Suggestions list parts, then sellers, then cars, and a sold part is never suggested.
- Explore still works.

### Findings closed in step 1

#### A1 · Breaks — Every search box sends people to Explore

- **What happens:** The search field in the top bar and the one on both "page not found" screens submit to `/explore`. Once Explore is deleted, every search from those places lands on a missing page.
- **Fix:** Point the forms at `/marketplace` and label the field "Search parts". The two not-found pages also lose their "Explore builds" button.
- **Where:**
  - src/components/ui/livesheet-bar.tsx:200, :326 (two copies of the bar)
  - src/app/not-found.tsx:35, :43
  - src/app/(discover)/not-found.tsx:17, :25
  - src/app/(docs)/docs/components/page.tsx:407 (specimen)

#### A2 · Move first · corrected by Codex — Search suggestions live inside Explore's folders

- **What happens:** The list that drops down as you type is served by `/api/explore/suggest`, and the code that does the searching sits under `src/lib/explore`. Delete those folders and suggestions stop everywhere.
- **Fix:** A new `/api/search/suggest` and a new home in `src/lib/search` for the three files that do the work. Explore stays live until step 4, so its own search field and its search code are re-pointed at the new home in the same pull request. Move first, delete Explore later.
- **Where:**
  - src/app/api/explore/suggest/route.ts:5-6, :57-58
  - src/lib/explore/search/{provider,postgres,indexing}.ts → src/lib/search/
  - src/lib/explore/search/typesense.ts → src/lib/search/object-collections.ts
  - src/components/registry.ts:86, :632-633; docs/site/search.md
  - src/app/(discover)/explore/search-bar.tsx:58; src/lib/explore/search/query.ts:19-20, :174; tests/operations/search.test.ts:9

#### A3 · Breaks — The job that keeps listing search current imports Explore code

- **What happens:** The background job that updates the search index for parts pulls three functions from the Explore folder. Deleting the folder stops the whole app from building.
- **Fix:** Move car and profile indexing and their schemas into `src/lib/search` in the same pull request as A2.
- **Where:**
  - src/app/api/jobs/search/route.ts:7, :10
  - src/lib/search/collections.ts:3
  - scripts/reindex-explore.mjs, scripts/reconcile-search.mjs

#### A4 · Breaks — Suggestions still offer posts, and call every member an account

- **What happens:** Suggestions come back in four groups: builds, updates, accounts, parts. "Updates" are posts. "Accounts" is every member, whether or not they sell anything. A second list in the component puts builds first regardless of what the server sends.
- **Fix:** Three groups in this order: parts (with the price), sellers (with how many parts they have for sale), cars. A small new database function returns only members with a part for sale.
- **Where:**
  - route.ts:11-12, :58, :73-79 (groups)
  - src/components/ui/search-suggest.tsx:65 GROUP_ORDER
  - search_profile_ids: no listing condition, scans every profile per keystroke
  - new: search_seller_ids (or filter through seller_active_counts)
  - search-suggest.test.tsx:28, :41; route.test.ts

#### A7 · Gap · corrected by Codex — Sold and reserved parts use up the suggestion slots

- **What happens:** The database returns the best three parts including sold and reserved ones, then the app hides those. A search with two sold matches shows one part.
- **Fix:** Ask the database for parts that are for sale only, before it ranks and cuts. Fetching more and filtering afterwards can still come back with none. A small change in step 1's migration.
- **Where:**
  - search_listing_ids: status in ('active','reserved','sold'), ranked together, no status in the order
  - suggest route: .eq("status", "active").in("id", listingIds.slice(0, 3))
  - src/lib/explore/search/postgres.ts:34 slices to the limit in the app

#### A8 · Gap — Two search boxes on Marketplace on a wide screen

- **What happens:** Once the bar searches parts, Marketplace has the bar's field and its own field a few centimetres apart. This is the "three search bars" problem from your note, down to two.
- **Fix:** Hide Marketplace's own field at the width where the bar's is shown, and have the bar show the current search while you are on Marketplace.
- **Where:**
  - filter-bar.tsx:76 (own field)
  - bar needs a small client child reading the URL, inside Suspense, keyed on q
  - not verified: useSearchParams behaviour in this Next version

#### H3 · Breaks — Moving a file counts as a new offender in three baselines

- **What happens:** Three checks keep a per-file list of known shortcuts and fail when a file exceeds its allowance. A moved file is a new file with no allowance, so moving the search code out of Explore fails ordinary pull request checks, not only the nightly run. The nightly run then also insists the lists shrink when files are deleted.
- **Fix:** Regenerate two of the lists with their built-in switch in the same pull request. The third is edited by hand and each entry needs a written reason.
- **Where:**
  - tests/ci/unbounded-reads-baseline.json (UPDATE_UNBOUNDED_READS_BASELINE=1)
  - tests/ci/photo-owner-reads-baseline.json (UPDATE_PHOTO_OWNER_BASELINE=1; total must stay ≤ 30)
  - tests/ci/unsigned-photo-reads-baseline.json: hand edit, why ≥ 8 words; test lines 56, 87-99 use feed_hydration
  - src/components/recipe-baseline.json: about btn 43→36, pagehead 35→30, tile__head 29→28 (UPDATE_RECIPE_BASELINE=1)

#### H7 · Breaks · corrected by Codex — Fifty reference screenshots of the signed-out pages

- **What happens:** The suite compares the landing page, Marketplace, sign-in, sign-up and buyer protection against stored pictures at five screen sizes, on Mac and on Linux, and fails above a 2% difference. The bar is in every picture. Changing its search field and menu will probably cross that line; I could not measure it without running it.
- **Fix:** Regenerate the pictures for both systems with each change that alters them, starting at step 1, where the bar's search field changes on every one of these pages. Look at each picture before accepting it.
- **Where:**
  - e2e/responsive.spec.ts; maxDiffPixelRatio 0.02
  - e2e/responsive.spec.ts-snapshots: 50 PNGs (darwin and linux)
  - e2e/responsive.spec.ts:49 ROUTES = /, /marketplace, /login, /signup, /protection

## Step 2 — Turn posting off

**Done looks like:** Nobody can write a post, comment or reaction.

The composer, the update pages, the Post buttons, the quick post box and the agent's post job are deleted. Home, the feed and the post pages live for two more steps, so their post box, delete button and reaction buttons are stripped here and they become read-only. The same pull request closes the database to new posts, comments and reactions, and to new saves and reports of a post, and rewrites the database checks that post or save one.

**Database:** Migration 2: closes writes, safe against today's app. **PRD:** N-3, W-6 (in part), W-7, A-3, AG-9. **Findings:** 12.

**Checks before it merges:**

- No screen offers a way to post, comment or react.
- A signed-in member writing straight to the data API is refused for posts, comments, reactions, saving a post and reporting a post. A guard proves each.
- Home, the feed and the post pages still load, read-only.

### Findings closed in step 2

#### B1 · Stays open · corrected by Codex — Members can still write posts, comments and reactions

- **What happens:** The database grants every signed-in member the right to add, change and delete rows in the five post tables, and the function that writes a post is open to them. With the pages gone, anyone with their own sign-in and a little skill can still post, comment and react, and each comment or reaction still sends the author a notification.
- **Fix:** Your ruling: the migration is done. Step 2 takes away add, change and delete on the five tables from members and visitors, drops the write rules, the two writer functions and the comment and reaction triggers. The tables themselves go in step 6.
- **Where:**
  - tables/public.activity_posts.sql:50-51 grant delete, insert, select, update to anon, authenticated (same on comments, reactions, images, post_listings)
  - step 2 revokes insert, update, delete only. Not select: the feed view is security-invoker and ships until step 4
  - policies: authors_insert/update/delete_activity, users_create_comments, authors_update/delete_comments, post_authors_delete_comments, users_manage_own_reactions, authors_manage_activity_images
  - write_activity_post (granted authenticated), sync_activity_post_listings (definer)
  - triggers: activity_comments_notify, activity_reactions_notify, *_write_quota

#### B5 · Stays open · corrected by Codex — Saving a post still works and still notifies its author

- **What happens:** The save action accepts "post" as a target. A member can still save a post by its id, and its author gets "saved your update" with a link to a page that no longer exists.
- **Fix:** Step 2 removes "post" from the save function and the notification, and makes the check that a target exists refuse "post" outright, on a new save and on a changed one. Simply deleting that check's post branch would not do it: anything it does not recognise is let through, and a member can write to the saves table directly. Saved posts that already exist are removed when the posts are deleted.
- **Where:**
  - set_social_relationship.sql:18; social_target_must_exist.sql:14; notify_on_save.sql:28
  - src/features/social/actions.ts:11, :118; remove-button.tsx:14
  - trigger activity_posts_forget_social → forget_deleted_social_target('post') deletes saves and notifications naming the post
  - saves_target_type_check narrowed in step 6
  - policy saves.users_manage_own_saves checks only auth.uid() = user_id
  - social_target_must_exist.sql: the final else branch is `return new`

#### B6 · Stays open — Reports can still be filed against posts and comments

- **What happens:** The rule on reports only checks who is filing. New reports about content nobody can see would still open cases for you to review.
- **Fix:** Step 2: the rule accepts listings, members and cars only, and the report button and action narrow to the same three. Step 5 deletes the reports already filed on posts and replies; nothing removes those automatically.
- **Where:**
  - policy reports.users_file_reports; reports.sql:25 reports_subject_type_check
  - reports have no foreign key to posts: delete by subject_type in ('post','comment')
  - check the ops cases those reports opened (trigger ops_case_report_sync)
  - src/features/moderation/actions.ts:20; report-button.tsx:11, :16-17

#### B7 · Stays open — The upload route still accepts post photos

- **What happens:** Photos reach storage through one server route, and that route still lists the post photo folder. A member could keep storing photos there, 60 an hour, attached to nothing.
- **Fix:** Step 2 removes the post folder from the upload route's list. It leaves the lists that read, sign and delete existing photos in step 6, when there are none left.
- **Where:**
  - src/app/api/media/public-photo/route.ts:13 BUCKETS
  - src/lib/media-upload.ts:30
  - keep in: photo-urls.ts:20, media-url.ts:55, :64, media-public-copies.ts:40, account-deletion-worker.ts:15

#### C4 · Stays open — The post-writing actions sit inside the Garage actions file

- **What happens:** Six server actions that create, edit, draft and delete posts live in the same file as profile settings and account deletion. Deleting the composer does not delete them; they stay callable.
- **Fix:** Delete the six actions, their imports and their test.
- **Where:**
  - src/app/(product)/garage/actions.ts:753-1220: createQuickPost, createRichActivityPost, saveActivityDraft, discardActivityDraft, updateActivityPost, deleteActivityPost
  - activity-actions.test.ts; analytics calls at :824, :900

#### C7 · Breaks — Garage's main button is "Post update"

- **What happens:** The one accent button on your own car in Garage posts an update. It leads to a deleted editor.
- **Fix:** Your ruling: removed, like every dead button. "Edit the car" becomes the first action. If you later want a main action there, "List a part" with the car already chosen is the natural one.
- **Where:**
  - src/app/(product)/garage/focused-car.tsx:69-71 href /garage/{id}/update/new variant="live"
  - garage/sheet-actions.tsx:14-16

#### C14 · Wrong words — The sign-in prompts name things that are gone

- **What happens:** When a signed-out visitor taps Follow, Like, Reply or React they see a prompt explaining why to sign in. Reply and React prompts have no button left to trigger them; the Follow and Like ones describe the feed and Explore.
- **Fix:** Delete the reply and react prompts. Reword follow and like.
- **Where:**
  - src/lib/auth-intent.ts:24, :82-84, :105-106, :111-130, :137, :143

#### C15 · Breaks · found by Codex — Pages that live two more steps import what step 2 deletes

- **What happens:** Step 2 deletes the post actions and the composer. But Home stays as it is until step 4 and the post pages until step 3, and they import those very things: Home imports the quick post box and the "post an update" prompt, the post page imports the delete button, and the feed list still draws reaction buttons for posts. Delete the actions alone and the build fails.
- **Fix:** Step 2 also strips those entry points from Home, the feed and the post pages, so for the two steps they still exist they only show posts and cannot change them.
- **Where:**
  - src/app/(product)/home/page.tsx:31-35 PostUpdatePrompt, QuickPost
  - src/app/(discover)/posts/[postId]/page.tsx:10, :195 DeletePostButton
  - src/components/ui/feed-list.tsx:53-59 emits kind: "post"
  - src/stories/activity-blocks.stories.tsx:3

#### G1 · Breaks — The agent can draft a post, and its card links to the deleted editor

- **What happens:** One of the agent's jobs is "Post an update": it drafts the post from chat photos and hands you a card that opens the update editor. The agent is off at launch, so nobody sees this on day one. It breaks the day the agent is switched on.
- **Fix:** Remove the job end to end: the capability, its place on the allow-list, the starter prompt, the card and the line in the agent's instructions that tells it to use it. The list of the agent's job names is also held in the database and compared by a test, so this needs a line in step 2's migration. Old chat cards of that kind are harmless.
- **Where:**
  - src/lib/capabilities/build.ts:294-336 draftCarUpdate; registry.ts:3, :20; allow-list.ts:16-17, :21
  - src/lib/ai/run.ts:12, :161-162, :262, :465-467
  - src/features/agent/cards.ts:73-74, :85, :241, :248-259; starters.ts:34; chat.ts:124-126; agent-chat.tsx:27-28, :266-273
  - src/lib/agent/photo-job.ts:9, :16; chat-photos.ts:59
  - tests: one-agent.test.ts:32, chat-photo-ref.test.ts:29, agent-evals.test.ts:460-487, e2e/agent-photos.spec.ts:63, :97
  - public.agent_audit_vocabulary.sql:12 lists draft_car_update; src/lib/ai/tool-provenance.test.ts:121-131 compares

#### H4 · Breaks · corrected by Codex — About twenty database checks name things that will be dropped

- **What happens:** The SQL checks that run in CI call Explore, feed and post functions by name, and several insert a post to test something else. Calling a dropped function or writing to a dropped table is an error, so each fails. Six exist only for removed features; the rest mix removed and kept things.
- **Fix:** Retire the six, edit the others to test what remains. They do not all wait for step 5: the checks that write a post or save one fail the moment step 2 closes that door, so they change in step 2. The function ones change in step 5 and the ones that need the tables in step 6. Every changed check must name its canonical id in its failure message, which is a repo rule.
- **Where:**
  - retire: home_feed_rpc_guard, carless_post_reach_guard, sitemap_post_page_guard, activity_write_guard, activity_quick_post_guard, update_read_rule_guard
  - rewrite: precomputed_aggregates_guard (:329 expects three jobs), search_at_volume_guard, social_retrieval_guard (proves N31, N60, N61), social_moderation_guard
  - trim: direction_security_guard, function_search_path_guard, car_name_removed_guard, car_vin_privacy_guard, listing_watch_counts_guard, photo_signing_rules_guard, public_photo_copies_guard:65-69, media_integrity_guard:316-341, deletion_late_holds_and_previews_guard:152, blocks_and_message_seller_guard
  - insert posts to test deletion or takedown: account_deletion_scrub_guard, copyright_takedown_holds_guard
  - bash scripts/test-sql-guards.sh (ci.yml:346)
  - step 2: direction_security_guard.sql:26, media_integrity_guard.sql:320, social_retrieval_guard.sql:346, social_moderation_guard.sql:267-272
  - step 6, missed before: foreign_key_index_guard.sql:68-75 (names activity_comments.author_id), member_photos_private_guard.sql:34-38 (inserts into activity-images)

#### H5 · Breaks — Twelve end-to-end specs exercise removed features, and they must be deleted, not skipped

- **What happens:** Twelve of the seventy browser test files post updates, search Explore or read the feed. The release report counts any skipped test that is not on a short named list as a failure, so switching them off is not an option. Two of the files are also named in the list that splits the suite across machines.
- **Fix:** Delete the tests for removed features in the step that removes each one. Three are worth rewriting against the new search and Home, because what they protect still matters: a private car never appears in search, a signed-out visitor finds parts in suggestions, and there is no Buy now on Home.
- **Where:**
  - go: e2e/explore-search.spec.ts (9 tests), activity-recovery.spec.ts, direction-journeys.spec.ts:334-408, marketplace-browsing.spec.ts:98-124, mobile-layout.spec.ts:163-176, garage-sell-lifecycle.spec.ts:58-100, agent-photos.spec.ts:97-101
  - rewrite: direction-journeys.spec.ts:141-256, discovery-remediation.spec.ts:81-114, remediation-security.spec.ts:337-389 (three browsers), a11y.spec.ts:10
  - e2e/release-reporter.ts:23, :53-54; e2e/parts.json:17, :23; scripts/ci-e2e-parts.mjs
  - e2e/fixtures.ts:69 deletes posts by author with the service role: edit in step 6, it fails once the table is gone

#### H11 · Breaks · corrected by Codex — The Intelligence OS holds proof for requirements that are being removed

- **What happens:** Eight launch items are marked proven by tests that will be deleted. I first wrote that nothing fails when those tests go. That was wrong: a check requires every file the record cites to exist, so the first pull request that deletes one goes red. Separately, each merged pull request needs its row in the review queue within two days or the nightly check fails.
- **Fix:** Each pull request that deletes a cited test updates the record in the same change and regenerates it, keeping the proof for the parts of a mixed item that survive. One dated direction record, in the form the OS reads, marks the removed items "by design". Each pull request carries its ids in the title and a `Resolves:` line.
- **Where:**
  - docs/plans/2026-11-readiness-crosswalk.md:67-68, :82-83, :89-93 (N434, N435, N460-N464); N63
  - tests/ci/os-report-table.test.ts: needs a "For the Intelligence OS" table, file in docs/, not docs/plans/
  - npm run docs:crosswalk; docs/review-evidence/codex-queue.md
  - tests/ci/pr-resolves.test.ts; migration-order.test.ts; migrations-md.test.ts
  - tests/ci/crosswalk-json.test.ts:76-84 N410: every proving test or guard the crosswalk names is on disk

## Step 3 — Take posts off the pages you keep

**Done looks like:** No kept page reads or links to a post; every dead button is gone; a car can no longer be followed.

Car page, Garage, profile, listing page, Saved, notifications, admin reports and the sitemap stop reading posts. The post pages themselves are deleted. The car page loses its Follow button, Saved loses its list of followed cars and the Garage loses its Followers figure. After this, nothing a member can reach touches the post tables or follows a car.

**Database:** No migration. **PRD:** W-6, W-9, P-3, P-4, P-10 and D-5 (in the app), G-3, M-8, D-8. **Findings:** 18.

**Checks before it merges:**

- Car page, Garage, profile, item page, Saved, Notifications, admin reports and the sitemap make no query to a post table.
- No dead button or link is left; a car has no Follow button.
- The post pages answer "not found".

### Findings closed in step 3

#### C1 · Breaks — Every listing card imports the post reaction code

- **What happens:** The like and save buttons on a part card share a file with post reactions and import from the post folder. Delete that folder and every page with a part card stops building.
- **Fix:** Remove the post branch and its two imports from the shared buttons.
- **Where:**
  - src/features/social/card-actions.tsx:11-12, :41-44, :113-115

#### C2 · Breaks — The photo grid component imports the feed

- **What happens:** The grid used for part cards on the sign-in backdrop and the Saved page lives in the same file as the feed's grid cell, which imports feed and post code.
- **Fix:** Delete the feed cell and its export, registry entry and test. The part cell stays.
- **Where:**
  - src/components/ui/mosaic.tsx:4, :15, :312-448
  - src/components/ui/index.ts:34; registry.ts:473-480; mosaic-kinds.test.tsx
  - ListingCard default variant 'feed' (listing-card.tsx:99) still used by auth layout :92 and saved :403: keep

#### C3 · Breaks — Eleven kept files import post helpers

- **What happens:** Two small helpers, one that builds a post's link and one that builds its headline, are imported by the car page, listing page, Saved page, Garage, profile, admin and the sitemap.
- **Fix:** Cut each caller as its block is removed (the rows below). Both helpers are then deleted.
- **Where:**
  - postHref / postHeadline ← cars/[slug]/page.tsx:21, listings/[id]/page.tsx:46-47, saved/page.tsx:31-32
  - garage/garage-data.ts:5, focused-panels.tsx:5, [id]/edit/page.tsx:15, actions.ts:30
  - lib/profile-data.ts:7, components/profile/profile-body.tsx:22, lib/admin/queries.ts:26, lib/catalog-sitemap.ts:2

#### C5 · Breaks · corrected by Codex — The public car page: Activity tab, build timeline and "Post an update"

- **What happens:** A car's page has four tabs and one is Activity. It also shows a build timeline made of posts, an update count, and for the owner a "Post an update" button that leads to a deleted editor.
- **Fix:** Three tabs: Build, For sale, Gallery. Remove the reads and the button. An old link with the Activity tab in it falls back to Build. The post pages under a car are deleted and their addresses are not redirected (W-7).
- **Where:**
  - src/app/(discover)/cars/[slug]/page.tsx:25 TAB_KEYS, :138 car_update_page, :140-144, :178, :355-356, :455
  - car-tabs.tsx:378-440, :475; features/garage/build-evolution.tsx (orphan)
  - delete routes: cars/[slug]/activity/[postId], posts/[postId]

#### C6 · Breaks — The car's share image prints an update count

- **What happens:** The picture that appears when a car is shared in a chat or on social counts its updates. It reads the post table as a visitor, so it fails when reads close.
- **Fix:** Remove the count from the image.
- **Where:**
  - src/app/(discover)/cars/[slug]/opengraph-image.tsx:39-43, :97

#### C8 · Breaks — Garage: "Recent updates", "Latest note" and the update editor on the edit page

- **What happens:** Garage's overview has a Recent updates tile, each car sheet shows a latest note and a tally of updates, and the car edit page has a "Build updates" tile with prompts to post.
- **Fix:** Remove all three. The figures function loses its update numbers in step 5 (B9).
- **Where:**
  - garage/focused-panels.tsx:39-46, :58-60, :83-115
  - garage-sheet.tsx:62-71, :88, :128, :151-176; garage-data.ts:40-41, :167-175
  - garage/[id]/edit/page.tsx:73, :108; activity-composer.tsx; gallery-manager.tsx:304-310; mods-editor.tsx:1128-1141

#### C9 · Breaks — Profile: the Updates tab and "Latest updates"

- **What happens:** A member's profile has an Updates tab and a Latest updates block on its overview. A member with no cars and no parts would be left with an empty overview.
- **Fix:** Remove the tab and the block. Shops already open on Parts; a member with parts and no cars should too. Old links to the Updates tab fall back to the default.
- **Where:**
  - src/lib/profile-data.ts:147-158, :229-238
  - src/components/profile/profile-body.tsx:56-91, :268-278, :319-339
  - src/lib/profile-href.ts:10, :23; u/[username]/page.tsx:236-238

#### C10 · Breaks — The listing page shows "Posts about this part"

- **What happens:** A part's page lists posts that tagged it, each linking to a post page.
- **Fix:** Remove the block and its read.
- **Where:**
  - src/app/(discover)/listings/[id]/page.tsx:168-184, :368-390, :778-797

#### C11 · Breaks — Saved: "Saved updates" and three "Explore builds" buttons

- **What happens:** The Saved page has a Saved updates section, counts posts in its header, and its empty states send people to Explore.
- **Fix:** Remove the section and the count. The buttons go to Marketplace. The saved rows themselves stay untouched.
- **Where:**
  - src/app/(product)/saved/page.tsx:150, :185-223, :293, :340, :447-490, :586, :591
  - saved_page('post'), saved_counts().posts

#### D3 · Breaks — Old notifications open a missing page

- **What happens:** A member with an old "commented on your update" or "reacted" or "saved your update" notification taps it, it is marked read, and they land on "page not found".
- **Fix:** Step 3 makes a notice whose page is gone open the notifications list. Step 5 removes the notices themselves: deleting a post already deletes the saved-post rows and notices that name it, and the migration clears any comment and reaction notices that rule misses.
- **Where:**
  - notify_on_activity_comment / _reaction / notify_on_save set href to post_href()
  - src/app/(product)/notifications/open/[id]/route.ts:19 redirects to the stored href unchecked
  - forget_deleted_social_target: delete from notifications where target_id = old.id
  - not verified: that comment and reaction notices carry the post's id as target_id

#### D6 · Leftover — The car page's Follow button, Saved's followed cars and the Garage's Followers figure

- **What happens:** Your ruling: only a member can be followed. Three places show following a car today: the Follow button on a car's public page, the "Following" tab on Saved, which lists followed cars beside followed sellers, and the Followers figure on each car in the Garage.
- **Fix:** Step 3 removes all three. Saving and liking a car stay. The follow action in the app accepts a member only.
- **Where:**
  - src/app/(discover)/cars/[slug]/page.tsx:177 reads follows for the car; :367 FollowButton
  - src/app/(product)/saved/page.tsx:61, :153, :238, :247 followed_build section and count
  - src/app/(product)/garage/focused-car.tsx:43; garage-sheet.tsx:92; garage-data.ts:54, :182
  - src/features/social/actions.ts:13 FollowTargetType = "car" | "profile"; :130
  - PRD G-3 lists followers in the car's stat strip

#### D8 · Wrong words — The "followed your car" notice and its setting

- **What happens:** Notifications has a kind for "someone followed one of your cars" and Settings has a switch labelled "Car follows & saves". With no way to follow a car, the kind is dead and the label is wrong. The notice for being followed yourself is separate, already works the way you ruled, and stays: the person followed is told, the person who tapped Follow is not.
- **Fix:** Remove the car-follow kind and rename the switch "Car saves". Nothing is built for the member notice.
- **Where:**
  - src/lib/notifications/kinds.ts:24 follow (stays); :25 car_follow (goes)
  - src/lib/notification-prefs.ts:13-16 "New followers" (stays); :21-22 "Car follows & saves"; :99; :129
  - public.notify_on_follow: profile branch notifies the followed member only

#### E2 · Breaks — The sitemap sends search engines to post pages and to Explore

- **What happens:** The sitemap lists every published post and the Explore page. Worse, it reads the post table as a visitor and throws "Sitemap enumeration unavailable" on any error, so closing reads first would take the whole catalogue sitemap down.
- **Fix:** Remove posts and Explore from the sitemap in step 3, before the database closes.
- **Where:**
  - src/lib/sitemap-pages.ts:5, :24; src/lib/catalog-sitemap.ts:24, :40-52; src/app/sitemap.ts:27
  - sitemap_post_page; catalog-sitemap.test.ts:48-106; catalog/sitemap/[id]/route.test.ts:32

#### E4 · Leftover · corrected by Codex — Old public links to posts stop existing

- **What happens:** Post pages have been in the sitemap, so links to them may exist. After removal they are "not found" pages.
- **Fix:** Nothing to build. The PRD already rules this (W-7): the addresses stop existing and nothing is redirected, because every account before launch is test data. My first version proposed a redirect to the car page; that contradicted W-7 and is withdrawn.
- **Where:**
  - docs/DRVN-PRD-2026-12.md W-7
  - /cars/[slug]/activity/[postId], /posts/[postId]
  - `/explore` still redirects (N-6)

#### F1 · Breaks — The admin report queue links to post pages

- **What happens:** A report about a post or a reply shows a link to the post so you can read it before deciding. That link dies, so an open report on a post cannot be reviewed.
- **Fix:** Step 3 takes post and reply reports out of the queue's code. Step 5 deletes those report rows with the posts.
- **Where:**
  - src/lib/admin/queries.ts:1313-1316, :1346, :1354
  - src/app/(admin)/admin/reports/open-reports-list.tsx:123-134

#### F2 · Leftover · corrected by Codex — The admin's "Remove post" and "Remove reply" buttons

- **What happens:** With the posts deleted there is nothing for them to remove. One trace does stay: when an admin removed a post in the past, the admin record of that action kept the post's text, and the photo quarantine keeps copies of rows it held back.
- **Fix:** Removed in step 3, with the function behind them dropped in step 5. I would leave the admin record as it is, since it records what an admin did, and clear the quarantine's post copies with the posts. Say if you want the admin record cleared too.
- **Where:**
  - src/lib/admin/actions.ts:757-843, :926; open-reports-list.tsx:127-134
  - take_down_reported_content; kinds post_removed, comment_removed
  - take_down_reported_content.sql:33-45 returns the removed body → admin/actions.ts:824 → src/lib/admin/audit.ts:125
  - private.quarantine_foreign_photo_refs.sql:15-19 stores row copies

#### H6 · Breaks — Tests that pin today's tabs, menus and buttons

- **What happens:** A handful of tests state today's product word for word: the menu order with Explore in it, the profile's five tabs including Updates, Garage's three buttons starting with "Post update", and two share tests that open removed page files by their path.
- **Fix:** Rewrite each in the step that changes what it pins, and add a test for the new phone bar, which nothing pins today.
- **Where:**
  - src/components/ui/nav-routes.test.ts:89-104
  - e2e/prd-p0-behaviour.spec.ts:137 TABS, :208 "Post update"
  - src/lib/profile-href.test.ts:42
  - tests/ci/share-images.test.ts:111 SEGMENTS; src/lib/share-copy.test.ts:6-7, :63-77
  - home/tabs.test.ts (goes), home/fold.test.ts (rewrite); catalog-sitemap.test.ts:40-115; page-cache.test.ts:8
  - tests/ci/test-ids.test.ts: every changed test names a canonical id

#### H8 · Breaks — The component registry and three generated docs

- **What happens:** Every shared component has a registry entry, and tests fail if an entry's file is missing or an export has no entry. Six entries are for feed and composer components. Three docs pages are generated from registries and are compared with them in CI.
- **Fix:** Delete entries and exports together, then regenerate: components, implementation, and the notification doc if kinds change. The implementation registry has no "removed" status, so those entries are deleted, not marked.
- **Where:**
  - src/components/registry.ts:473-480, :494-501, :1352-1359, :1430-1438, :1443-1452, :1629-1639
  - src/components/ui/index.ts:32, :34
  - npm run docs:components; npm run docs:implementation; npm run docs:systems
  - src/lib/docs/implementation-registry.ts: explore-search 253, front-door 290, composer group 817-920, home-daily 1665, explore-wall 1719, quick-post 1747, carless-posts 1781, local-feed 1817

## Step 4 — Home as a page of parts; Explore and the feed deleted

**Done looks like:** The new front of the product.

Home is rebuilt as parts for sale, with the followed-sellers rule lifted out of the feed. Explore and the feed code are deleted, the menus change, `/explore` redirects to Marketplace and the landing page stops asking for the post ranking. This is the one step that is a build, not a removal.

**Database:** No migration for Home. The notification for a followed seller's new parts (D10) adds one small migration: a marker for how far its job has read. **PRD:** H-7 to H-14, N-1, N-4, N-6, E-6, E-7, B-1, B-2, G-6, AG-8, D-9, D-10. **Findings:** 10.

**Checks before it merges:**

- Home's first screen shows parts for sale on a phone and on a wide screen, for a member with cars, with none, and following nobody.
- `/explore` redirects to Marketplace with the search words.
- The phone bar is Home · Marketplace · List a part · Garage · Messages.
- A followed seller's new part appears on Home and produces one notification per seller per run.
- No file under an Explore or feed path is left; registry, docs and ratchet tests pass.

### Findings closed in step 4

#### A6 · Gap — On a phone there is no search on Home, and Marketplace's is not first

- **What happens:** The bar's search field is hidden below 980 pixels wide. Home has no search of its own. For a marketplace, a phone buyer has no obvious place to type what they want.
- **Fix:** Part of the Home build: a search field at the top of Home and at the top of Marketplace on a phone. Use one width for the switch; today the bar uses 980 and the filter bar 1024.
- **Where:**
  - src/app/styles/12-overrides.css:1150-1152 .bar__search { display: none }
  - src/app/(discover)/marketplace/filter-bar.tsx:76

#### A9 · Gap — Alerts are switched on from the Saved page, and stay that way

- **What happens:** Saved searches already send an in-app notification every 30 minutes, so alerts work with email off. Saving a search leaves its alert off, and the switch is on the Saved page. The PRD had assumed a one-tap "Alert me to new parts" button.
- **Fix:** Ruled by you on 7 December: no such button. Nothing is built. Saving a search from Marketplace stays as it is and the alert is switched on from Saved. The PRD's M-10 and H-10 lose the button.
- **Where:**
  - src/app/api/jobs/saved-searches/route.ts:80-98 (kind saved_search)
  - saved-search action: "Alerts stay off until you turn them on"
  - cron drvn-saved-search-worker */30

#### A10 · Breaks — Links to Explore are scattered across kept pages

- **What happens:** Fourteen kept files link to `/explore`: the landing page and its footer, the error screen, the Saved page, the sitemap, share text and the code that remembers where a buyer came from. All become dead links, and old links people have saved or shared stop working.
- **Fix:** A small `/explore` page that redirects to `/marketplace` and carries the search over (words, car, category, condition, price, fit). Then remove the links one by one.
- **Where:**
  - src/app/page.tsx:476, :568; (discover)/error.tsx:52; saved/page.tsx:340, :586
  - src/app/sitemap.ts:27; src/lib/share-copy.ts:53-57
  - src/lib/marketplace/state.ts:114-116; arrival.ts:23; features/marketplace/results.tsx:56-62
  - src/lib/http/page-cache.ts:26; supabase/public-cache.ts:61, :88-90
  - carry: q, vehicle, category, condition, min, max, fit; drop tab, show, page

#### C12 · Breaks — Home is built from the feed

- **What happens:** Today's Home is three feeds, a post box and a row of builders to follow, with three recommended parts beside them. Every one of those except the parts is on the removal list, so Home is a rebuild, not an edit.
- **Fix:** Home as a page of parts (PRD H-7 to H-14). "Sellers to follow" needs a new database function, because today's suggestion ranks members by cars and posts and ignores listings.
- **Where:**
  - src/app/(product)/home/page.tsx: fetchFeed, fetchFollowedFeed, fetchLocalFeed, QuickPost; :86 activity_posts; :117 suggested_builders; :370 'Fits your' filter
  - suggested_builders.sql:25 orders by car count, then post count
  - new: suggested_sellers(p_viewer, p_limit)
  - scripts/build-interface-preview.mjs:75 imports the Home page

#### C13 · Breaks · corrected by Codex — The menus list Explore and the bar has a Post button

- **What happens:** Explore is in four navigation lists and the top bar has a Post button in two places. The phone bar is Explore, Marketplace, Home, Garage, Agent.
- **Fix:** Remove Explore and Post. Phone bar becomes Home, Marketplace, List a part, Garage, Messages. The Post button comes out in step 2 with posting; the menus change in step 4. Two things do not come free with changing the list: Messages needs its unread dot wired in, since today only the Agent item gets one, and "List a part" needs its centre-button styling.
- **Where:**
  - src/components/ui/nav-routes.ts:106, :134, :146, :160, :176; nav-routes.test.ts:28
  - livesheet-bar.tsx:227 and second copy; 12-overrides.css:1143-1156 .bar__post
  - src/components/ui/app-shell.tsx:299-305 badge only for /agent; bottom-nav.tsx:74-83 renders every item alike

#### C16 · Wrong words · found by Codex — Home's "See all" appears only where Marketplace has the same filter

- **What happens:** The PRD gave every section of Home a "See all" that opens Marketplace on the same filter. Marketplace can filter by one car and sort by newest. It has no filter for "sellers you follow" and none for several makes at once, so those two links would have opened a wider list than the section showed.
- **Fix:** Ruled by you on 7 December: only where a filter exists. "For your cars" and "Newly listed" get "See all". "From sellers you follow" and "More for your makes" get "Show more" in place and no link. No new Marketplace filters are built.
- **Where:**
  - docs/DRVN-PRD-2026-12.md H-8
  - src/lib/marketplace/state.ts:4-11 ListingFilters: q, category, subcategory, condition, min, max, fit, brand, location, vehicle, vyear, ymin, ymax, sort

#### C17 · Move first · found by Codex — The fit wording has to be fixed before Home is built on it

- **What happens:** The recommender that Home will reuse says "Fits your…" whenever a part's make and model match your car, with no check of years or of what the seller actually stated. The PRD's fit rules (FT-1 to FT-3) fix that. I had it as "independent, any time before step 4", which left it out of the numbered order. Home shows these lines on its first screen, so it is a prerequisite of step 4, not a side job.
- **Fix:** Do it as its own small pull request before step 4: the database function and the app's fallback change together to return the kind of evidence, and Home and the other places that show fit use the one vocabulary.
- **Where:**
  - supabase/schema/functions/public.recommend_listings.sql:23-26 'Fits your ' || m.label
  - src/lib/recommendations.ts:94-106
  - src/lib/marketplace/fitment.ts explainMatch kinds; PRD FT-1 to FT-3

#### D1 · Move first · corrected by Codex — The rule that makes following useful lives inside the feed

- **What happens:** The only code that reads who you follow is the Home feed's function and its merge rules, and both are on the delete list. The new Home keeps a section for sellers you follow, so this is the one piece of the feed that has to be lifted out and rebuilt, not deleted. If the feed goes first, a follow does nothing.
- **Fix:** Step 4 builds the followed section on its own read before the feed is deleted. Your ruling makes it simpler: only a member can be followed, so the section is "From sellers you follow" and the rule about a part appearing once however it is followed falls away. "At most three in a row from one seller" still needs a decision in the build: today's helper spaces each page on its own. The sign-in prompt is reworded to "New parts from sellers you follow show up on Home".
- **Where:**
  - followed_feed_rows ("Home's Following feed") is the only reader besides saved_page, notify_on_follow and counts
  - src/lib/feed-merge.ts: followedFeedPage, mergeFollowedRows, spaceSellerRuns; feed-merge.test.ts
  - PRD H-8, B-1, P-10
  - src/app/page.tsx:374, :456, :474; src/lib/auth-intent.ts:82-84
  - no trigger on listings reads follows
  - src/lib/feed-merge.ts:66-79 "a run that straddles a boundary is spaced on each side separately"

#### D10 · Gap — A new part from a seller you follow sends no notification today

- **What happens:** Your ruling: it should. Nothing does this now: listing a part never looks at who follows the seller, and the September PRD had ruled the opposite ("no push or email for new listings"). So this is new work, and the one place where this plan builds something for following beyond Home's section.
- **Fix:** Build it on the path saved-search alerts already use: a job on the same 30-minute timer that finds parts newly for sale from sellers you follow and writes one in-app notice per seller, such as "Kaito listed 3 new parts", linking the parts. One notice per seller per run and not one per part, because a seller who imports forty parts would otherwise send every follower forty notices. It gets its own switch in notification settings, on by default. Nothing is sent about your own parts, to or from a member you have blocked, or again when a part is edited. No email, since email is off at launch. It goes in with step 4 or straight after, because it reads the same thing Home's followed section reads.
- **Where:**
  - no trigger on listings reads follows; September PRD B-2 "Feed only; no push or email for new listings"
  - src/app/api/jobs/saved-searches/route.ts:80-98 deliverNotification with listingRefs; cron drvn-saved-search-worker */30
  - notifications.listing_refs already allows 1 to 10 parts on one notice
  - new: kind followed_seller_listing in src/lib/notifications/kinds.ts (source app); a pref key in src/lib/notification-prefs.ts
  - needs a marker for how far each run has read (listings.published_at), so a failed run retries and nothing is sent twice
  - build decision: a part that also matches one of your saved searches gives two notices unless the job skips it

#### E1 · Breaks — The landing page asks for a ranking made from posts

- **What happens:** "What do you drive?" on the landing page asks the database for the models with the most recently posted cars. That function and its 2-minute timer are on the removal list, and the page cannot keep calling something that is gone.
- **Fix:** Your ruling: the landing page is being redesigned, so no new ranking is built for it. Step 4 removes the one call. The page already has a fallback for a quiet stretch, recent public cars, and that becomes what it always shows until the redesign.
- **Where:**
  - src/app/page.tsx:133 trending_models (window 45); fallback branch :155-180
  - trending_models_live joins activity_posts on published_at
  - refresh_explore_trending fills explore_trending_models; cron drvn-explore-trending

## Step 5 — Delete the posts

**Done looks like:** No post, comment, reaction or post photo exists.

First a copy: the five tables and the post photos go into a dated folder outside the repo. Then one migration deletes every post. Rules the database already has remove its comments, reactions, tags, saved posts and notices, and queue its photos for the cleanup job. That queue is not a guarantee, so the storage folders are then checked against what is really in them, and any photo a listing, car or order still points at is moved out first. The same migration deletes reports on posts, drops the feed, Explore and post functions, and stops the two timers. The five tables are left in place, empty. The same migration ends following a car: existing car follows and their notices are deleted and the database accepts a follow of a member only.

**Database:** Migration 3: deletes data. Applied only after steps 3 and 4 are live. **PRD:** W-8, D-6, D-5 (in the database), PRD §5. **Findings:** 11.

**Checks before it merges:**

- The copy exists outside the repo and has been opened and counted before the migration is applied to each database. Neil confirms each apply.
- The five post tables are empty; no saved post, post report or post notice is left.
- The two post-photo folders hold nothing that is not referenced by a kept row, and the public addresses of deleted photos stop answering.
- No car follow is left and the database refuses a new one.

### Findings closed in step 5

#### A5 · Breaks · corrected by Codex — The database keeps queuing search work for posts

- **What happens:** Whenever a car or a profile changes, the database queues a search job for every post on it. If the app stops knowing what an "update" job is, each one fails and retries. Today the search engine is off, so the queue is already only growing; that is an existing problem this makes worse.
- **Fix:** Until the migration in step 5, the job keeps a do-nothing answer for "update". Step 5 then drops two triggers, removes "update" from four functions, deletes the queued jobs and clears any unfinished rebuild of the post index, because the job always advances the oldest unfinished rebuild first and would stall on one. Wherever the search engine is switched on, its collection of post text is removed too, or the words of deleted posts stay searchable there.
- **Where:**
  - triggers: activity_posts.search_post, search_post_update
  - queue_search_change.sql:16, :23; queue_search_profile_change.sql:25
  - enqueue_search_document, advance_search_rebuild
  - search_rebuilds_entity_check includes 'update'
  - route.ts:17 returns early when Typesense is off
  - src/lib/explore/search/indexing.ts:121-135 writes title, intro and body text to the updates collection (drvn-updates)
  - route.ts:20-24 advances the oldest pending search_rebuilds row before any job

#### B2 · Stays open — Old posts stay readable by anyone until they are deleted

- **What happens:** The read rule on posts says any published post on a public car is visible to everybody, signed in or not. That rule does not care whether a page exists. The same goes for comments (with who wrote them) and reactions (with who reacted).
- **Fix:** Your ruling: delete them. Step 5 does it. Until then they stay readable through the data API, so steps 2 to 5 should follow each other closely and not sit half done.
- **Where:**
  - policy "published activity readable" for select to public
  - comments_follow_post_visibility, reactions_follow_post_visibility, tagged_parts_follow_the_post, activity_images_follow_post
  - 19 policies across the five tables in supabase/schema/policies

#### B3 · Stays open · corrected by Codex — Every post photo keeps a public web address

- **What happens:** Published post photos are copied into a public storage bucket so they load fast. Those copies stay downloadable by address with no page showing them. Deleting the post rows queues their photos for cleanup, but that is not a guarantee: the queue skips a photo when the storage address is not recorded for that database or does not match, a photo that was uploaded and never attached to a post is never queued, and public copies are retired separately, a batch at a time.
- **Fix:** After the delete, check the two post-photo folders against what is really in storage, remove whatever is left that nothing kept points at, and confirm the public addresses stop answering before step 6. The cleanup job keeps its support for the post folder until that is done.
- **Where:**
  - private.enqueue_deleted_media.sql:20-21 returns early with no media_storage_origin; :55-60 skips other origins and other owners' folders
  - src/lib/media-public-copies.ts:95-116, :161-169: copies retired in bounded runs
  - storage-buckets.sql:4 activity-images (private), :11 public-activity-images (public)
  - scripts/public-media-backfill.mjs:27; scripts/owner/storage-reference-check.mjs:41 list the buckets
  - not verified without running: hosted storage delete permissions, CDN caching of public copies

#### B4 · Stays open · corrected by Codex — About thirty functions and a view stay callable

- **What happens:** Explore, the feed, post pages and the rankings each have database functions that anyone can call. One matters more than the rest while posts exist: the post search runs with elevated rights and returns the ids of published posts to signed-out callers.
- **Fix:** Drop them in step 5's migration, straight after the posts are deleted, in dependency order. Four helpers cannot go yet: two are built into a column and an index on the posts table and two are trigger functions on it. They go with the tables in step 6.
- **Where:**
  - explore_build_rows, explore_update_page/rows/search_rows, feed_event_page, feed_hydration, followed_feed_rows, local_feed_rows
  - post_comment_page, post_reaction_counts, car_update_page, sitemap_post_page, post_href
  - search_update_ids: SECURITY DEFINER, granted anon + PUBLIC
  - activity_post_visible: definer, but applies the visibility rule itself (published, public car, author not suspended, or the caller's own)
  - keep until step 6: activity_post_search_text (generated column), post_search_doc (index), guard_activity_durable_write, guard_post_has_subject
  - view public.feed_events: select granted to anon

#### B10 · Breaks — Two timers keep ranking Explore, and a health check insists they run

- **What happens:** Every 2 minutes and every 10 minutes the database re-ranks trending cars and top builders for nobody. Stopping them is not one line: a job list in the database, a copy in the app and a monitoring script all say these jobs must be running, and worker health goes red if the three disagree. The 2-minute one also feeds the landing page, which step 4 unhooks (E1).
- **Fix:** Step 5's migration unschedules both, rewrites the job list and drops the two ranking tables; the same pull request edits the two copies. Dropping a table needs a named allowance in the migration settings, which is by design.
- **Where:**
  - cron-jobs.sql: drvn-explore-trending */2, drvn-explore-builders */10
  - private.scheduled_job_inventory.sql:15-16; src/lib/job-inventory.ts:25-26; scripts/check-worker-health.mjs:8
  - tests/job_inventory_health_guard.sql:62-68
  - explore_builder_rankings, explore_trending_models: select to anon
  - scripts/lib/migration-runner.mjs:104-109; supabase/migration-targets.json dynamicSqlAllowed

#### B13 · Move first — A copy of the posts and their photos, before they are deleted

- **What happens:** Your ruling is that old posts and photos are deleted, with a copy kept in a folder in case the images are wanted. The delete is permanent on each database it runs on, and the cleanup job removes the photo files soon after.
- **Fix:** Before step 5's migration is applied to a database: a dump of the five tables and a download of the post-photo folder, into a dated folder outside the repo. Outside, because the repo is public. Today that means shared dev and staging. It is a one-off, not code that gets committed.
- **Where:**
  - suggested home: ~/drvn-db-backups/posts-archive-<date>/<database>/ (earlier backups already live there)
  - pg_dump --data-only of activity_posts, activity_images, activity_post_listings, activity_comments, activity_reactions
  - bucket activity-images through the Storage API (the public bucket only holds copies)
  - then: delete from public.activity_posts cascades to the other four tables

#### B14 · Breaks · found by Codex — A listing, car or order can point at a photo in the post folder

- **What happens:** The rule for a member's photos accepts any of the four photo folders for any use, so a listing photo, a car photo, a mod photo or the record of a purchase can point at a file that lives in the post-photo folder. The cleanup job will not delete a photo something still points at, which is right. But then the folder never empties, and removing the bucket in step 6 would erase a listing's photo or the evidence of a sale.
- **Fix:** Step 2 stops new photos being attached from the post folder. Before the bucket is removed, list every kept row that points into it and move those files to the folder they belong in, with the existing tool for re-pointing a photo. Only then is the folder cleared and removed.
- **Where:**
  - private.member_media_ref_ok.sql:17-20 accepts avatars, car-images, activity-images, listing-images for any reference
  - private.public_photo_refs.sql:12-26, :42: listing and car rows keep an activity-images object live
  - public.media_object_referenced.sql:34-39, :50-52 also protects order snapshots
  - public.remap_public_media(p_old, p_new)
  - src/lib/agent/chat-photos.ts:59 copies chat photos into activity-images

#### D7 · Stays open — The database still accepts a follow of a car

- **What happens:** Removing the button does not stop it. The follow function and the table's own rule both allow a car, so a signed-in member could still follow one straight through the data API, and the owner would still get a "followed your car" notice.
- **Fix:** In step 5's migration, after the button is gone: delete the existing car follows and their notices, narrow the table's rule to members only, and take the car branch out of the functions that handle it. The existing car follows are test data and go into the same copy as the posts.
- **Where:**
  - tables/public.follows.sql: follows_target_type_check allows 'car', 'profile'; grants insert to authenticated
  - public.set_social_relationship.sql:36 follow accepts ('car', 'profile')
  - public.notify_on_follow: car branch writes kind car_follow to the car's owner
  - policy "target owners read follows": car branch; private.block_ends_follows.sql:14-16; social_target_must_exist car branch for follows
  - public.garage_car_stats.sql:57-59 follow_counts, followers column; public.saved_counts.sql:23-24 followed_builds; public.saved_page.sql:35-38 followed_build
  - all three functions are already re-created for posts, so this rides the same change

#### H1 · Breaks — Stopping the two timers fails a test that cannot see a timer being stopped

- **What happens:** A test reads every migration to work out which timers exist, but it only understands "schedule", never "unschedule". All 21 timers are created in one early migration that may not be edited. So the day a migration stops two of them, the test still counts 21 and fails.
- **Fix:** Teach the test to subtract unscheduled timers, in the same pull request as the migration. The production runbook says "twenty-one" in three places and lists both jobs; it becomes nineteen.
- **Where:**
  - src/lib/job-inventory.test.ts:41 scheduledByMigrations() parses cron.schedule only
  - supabase/migrations/20261111130000_baseline.sql:39843-39863; no cron.unschedule exists in any migration today
  - docs/production-runbook.md:152, :333, :353-354, :386
  - src/lib/worker-health.test.ts:36, scripts/check-worker-health.test.mjs:43, :46 use drvn-explore-trending as their example
  - .github/workflows/worker-monitor.yml:20 checks the live deployment: migration and app ship together

#### H2 · Breaks — Five lists in the app are pinned to the database

- **What happens:** The app keeps its own copy of five lists that also live in the database, and a test compares each pair: the timers, the places photos appear, the functions safe to cache, the write limits, and the agent's job names. Change one side alone and the test fails.
- **Fix:** Each list changes in the same pull request as the migration that changes its other half. After the migration, the schema snapshot and the generated types are rebuilt on a throwaway database, never edited by hand.
- **Where:**
  - JOB_INVENTORY (src/lib/job-inventory.ts) ↔ private.scheduled_job_inventory
  - PHOTO_POSITIONS (src/lib/photo-urls.ts:188-196) ↔ private.photo_signable_positions
  - PUBLIC_READ_FUNCTIONS (public-cache.ts:87-113) ↔ database.generated.ts
  - DB_WRITE_QUOTAS (db-write-quotas.ts:23-24) ↔ supabase/schema/triggers
  - CAPABILITIES ↔ public.agent_audit_vocabulary
  - src/lib/database-schema.test.ts: every .rpc("name") must exist in the generated types
  - ci.yml:333-339 schema-snapshot --check; npm run db:schema, npm run db:types
  - step 6 adds: account export sections, account-deletion-hold-order.test.ts:113

#### H12 · Breaks — Tests and database checks that follow a car

- **What happens:** Two database checks, two end-to-end journeys and two unit tests follow a car as part of what they prove. One journey is named for it: "following the seller and the car gives one card, not two". They fail when the database refuses a car.
- **Fix:** Rewrite each to follow a member, in the pull request that changes what it tests. The journey about one card for two follows is deleted with the rule it proved.
- **Where:**
  - supabase/tests/social_mutation_consistency_guard.sql:25-43; social_retrieval_guard.sql:303, :321, :347, :368
  - e2e/direction-journeys.spec.ts:141, :189; tests/operations/social-consistency.test.ts:30-41
  - src/features/social/actions.test.ts:54; src/lib/feed-merge.test.ts

## Step 6 — Drop the empty post tables

**Done looks like:** Nothing in the database or the app knows what a post was.

Thirty-three functions you keep name the post tables: photo signing, photo cleanup, account deletion, account export and copyright takedown. This step is two pull requests. First the app stops touching the post tables and is deployed, with running jobs allowed to finish. Then the migration re-creates each function without posts and removes the tables and the two post-photo buckets. The order is the reverse of the repo's usual rule, and it is proved on a throwaway database first.

**Database:** Migration 4: the delicate one. App first, then the migration. **PRD:** W-8, PRD §5. **Findings:** 6.

**Checks before it merges:**

- The app that no longer names a post table is live, and no export or deletion job is mid-run, before the migration is applied.
- Photo signing works on every kind of photo after the migration (`photo_signing_ready` is true).
- An account deletion and an account export run to the end on a throwaway database built from the migrations.
- The five tables and the two buckets are gone; the schema snapshot and generated types are regenerated.

### Findings closed in step 6

#### B8 · Breaks · corrected by Codex — The photo system checks the post tables before it signs anything

- **What happens:** Photo signing checks, before it signs a single photo, that every table in a fixed list still has its ownership guard. The two post tables are in that list. Drop them without first taking them off the list and the check fails, and no car or listing photo loads anywhere on the site.
- **Fix:** The list changes twice. Step 5 takes off the entries for the two functions it drops, or the database check that every listed function still reads its source fails. Step 6 takes off the two tables before dropping them, in the same transaction. The app's copy of the list changes in the same pull request each time; a test compares the two.
- **Where:**
  - public.photo_signing_ready; private.photo_signable_positions lines 15, 17-26
  - src/lib/supabase/photo-signing.ts:464 "signing nothing"
  - src/lib/photo-urls.ts:20, :185-196; photo-urls.test.ts:86
  - supabase/tests/photo_signing_rules_guard.sql
  - supabase/tests/photo_signing_rules_guard.sql:117-126 FAIL 3b when a listed RPC is missing (feed_hydration, car_update_page)

#### B9 · Breaks — Dropping the tables breaks Garage, Home and Saved unless three functions change with it

- **What happens:** Three functions that kept pages call read the post tables: the one behind Garage and Home's car figures, and the two behind the Saved page. While the tables are empty they simply find nothing. The moment the tables are dropped, each fails and its page errors.
- **Fix:** Rewrite all three without posts in step 6's migration, before the drop. The Garage one changes shape, so it is dropped, recreated and has its access set again.
- **Where:**
  - garage_car_stats.sql:21, :35, :39 (invoker) ← garage-data.ts:119, home/page.tsx:195
  - saved_counts.sql:21, saved_page.sql:24 ← saved/page.tsx:85, :136
  - functions are closed by default here: revoke all, then explicit grants, pinned search_path

#### B11 · Breaks · corrected by Codex — Photo cleanup, account deletion, account export and copyright takedown all know about posts

- **What happens:** Thirty-three database functions you are keeping name the post tables or the post-photo folder, and so do six app files. The account export lists five post sections. Account deletion deletes the member's posts and empties their post-photo folder. The photo cleanup job counts post photos as still in use. Copyright takedown removes post photos. Drop the tables without changing these and each one fails.
- **Fix:** Step 6 does this and nothing else. Each function is re-created without posts; the export and deletion code lose their post sections; three table rules and five storage rules stop naming the folder; then the tables and the two buckets go. Two things need care on the way. The export resumes by position in its list of sections, so removing five from the middle would make an export in progress skip or repeat data: the export's version is bumped so unfinished ones restart, and finished packages that contain posts are expired. And old rows that name the post folder have to be settled before the rules that allow that name are narrowed, or the migration stops.
- **Where:**
  - private: copyright_blocked_media_purge, enqueue_deleted_media, foreign_photo_ref_counts, guard_member_media_ref, guard_staged_upload, member_media_ref_ok, photo_in_owner_folder, photo_names_member_object, photo_ref_candidates, photo_row_owner, photo_signable_positions, public_photo_refs, quarantine_foreign_photo_refs, refuse_blocked_contact, restore_quarantined_photo_ref, storage_reference_rows
  - public: advance_search_rebuild, copyright_takedown, garage_car_stats, has_embedded_media_reference, media_object_referenced, notify_on_save, photo_signatures_offer, public_photo_copy_orphans, queue_search_change, queue_search_profile_change, remap_public_media, saved_counts, saved_page, scrub_deleted_account, social_target_must_exist, storage_object_rows, storage_reference_report
  - bucket checks: photo_signatures, deletion_storage_tasks, public_photo_copies
  - storage.objects policies: users_upload_to_own_folder, users_update_own_media, members_never_delete_media_or_evidence, public_photos_require_server_normalization_insert/_update
  - app: account-export-contract.ts:48-52, account-export-worker.ts:102-103, account-deletion-worker.ts:15, :192, photo-urls.ts, media-url.ts:55, :64, media-public-copies.ts:40, json-columns.ts:12
  - account-deletion-hold-order.test.ts:113 expects activity_posts.delete
  - account-export-worker.ts:348-352 resumes by ACCOUNT_EXPORT_SECTIONS index; ACCOUNT_EXPORT_CONTRACT_VERSION "2026-10-25.v12" also in request_account_export.sql:25 and account_export_requests_contract_version_check
  - src/app/api/account/export/[id]/download/route.ts:35-46 serves stored parts
  - rows naming activity-images in deletion_storage_tasks (kept after the job finishes), public_photo_copies, photo_signatures

#### B12 · Move first — The order inside the table-drop migration

- **What happens:** The pieces hold each other up. Functions you keep read the tables, so they are rewritten first. The photo signing list names the tables, so it is rewritten before the drop (B8). Nothing outside the five tables points at them, so the drop itself needs no force.
- **Fix:** Kept functions, then the signing list, then the rules and constraints that name the folder, then the tables. No "cascade". The migration settings need a named allowance for a file that drops a table.
- **Where:**
  - foreign keys to activity_posts come only from the other four post tables (ON DELETE CASCADE)
  - scripts/lib/migration-runner.mjs:104-109; supabase/migration-targets.json dynamicSqlAllowed
  - narrow in the same file: saves_target_type_check, reports_subject_type_check, search_rebuilds_entity_check
  - supabase/MIGRATIONS.md: row per file, 'not applied' until applied; at most three migration PRs in review

#### B15 · Breaks · found by Codex — The repo's rule applies a migration before its code merges; a removal needs the reverse

- **What happens:** The standing rule for a migration pull request is: reviewed, applied to shared dev and staging, then merged. For a migration that adds things that is the safe order. For one that drops the post tables it is the dangerous one. The account deletion job that is live at that moment still deletes the member's posts as one of its steps, and it does so after it has already scrubbed their personal data. With the table gone that step fails and the deletion is left half done.
- **Fix:** Step 6 is two pull requests. The first makes the app stop touching the post tables and is merged and deployed, and running jobs are allowed to finish. The second is the migration. Its notes in `supabase/MIGRATIONS.md` state the order for each database, as the car-name removal did.
- **Where:**
  - supabase/MIGRATIONS.md:40 "review approves, apply with the runner to shared dev, then staging, fill both cells, then merge"
  - src/lib/account-deletion-worker.ts:188-201: scrub, then admin.from("activity_posts").delete(), else "Owned content cleanup failed"
  - the same applies in step 5 to any function the deployed app still calls

#### F5 · Leftover — A copyright claim can no longer point at a post page

- **What happens:** Taking a photo down by its address still works for post photos. But a claimant has no post page to cite, and a photo named only inside a post's text is reported back as "remove by hand" with no admin tool for it.
- **Fix:** Nothing to build: post photos are deleted. The takedown function loses its post branch in step 6.
- **Where:**
  - src/lib/copyright/notice.ts:113-151; admin/actions.ts:1867-1869, :1914
  - copyright_takedown.sql:88

## Step 7 — Words and leftovers

**Done looks like:** The product describes itself correctly.

Terms, privacy, copyright and the counsel packet; the site title; notification and sign-in wording; unused packages, events, styles, docs and test baselines.

**Database:** No migration. **PRD:** F-2, PRD §8 "Words that describe removed features", the region field. **Findings:** 16.

**Checks before it merges:**

- No page, email, legal text or page title speaks of posts, updates, comments, Explore or a feed.
- The reworded Terms, Privacy and Copyright pages and the counsel packet have gone to counsel.
- No unused package, analytics event, style rule or test baseline from the removed features is left.

### Findings closed in step 7

#### D2 · Wrong words — The like prompt promises a notice that has never been sent

- **What happens:** The sign-in prompt for a like says "They see who liked their build, update or part". Nothing in the database notifies anyone of a like. This is wrong today, not only after the change.
- **Fix:** Either reword, or add the notice for likes on parts since you are keeping likes there. Rewording is the smaller job.
- **Where:**
  - src/lib/auth-intent.ts:105-106
  - triggers on likes: target_must_exist, write_quota, deletion_write_guard only

#### D4 · Breaks — Removing the "Comments & reactions" switch too early brings muted notices back

- **What happens:** A notification kind with no switch is always shown. So deleting the Comments & reactions switch from Settings means a member who had muted them sees their old ones reappear and the bell badge counts them.
- **Fix:** Leave the switch until step 7. By then step 5 has deleted the notices it governed, so removing it un-mutes nothing.
- **Where:**
  - src/lib/notification-prefs.ts:24-29, :104, :120-123, :130
  - src/lib/shell-counts.ts:84; garage/actions.ts:1229-1232
  - notification-prefs.test.ts:47, :55; shell-counts.test.ts:52-54

#### D5 · Wrong words — Notification wording talks about comments and posts

- **What happens:** The notifications page and the list of kinds say things like "an offer never buries a comment on your car" and "Your builds — people and posts".
- **Fix:** Reword. All five kinds that belong to posts go: comment, reaction, post removed, reply removed, and "post" in the saved notice.
- **Where:**
  - src/lib/notifications/kinds.ts:26-28, :56-58
  - src/lib/notification-prefs.ts:27-28
  - src/app/(product)/notifications/page.tsx:214-215, :242, :291, :296

#### D9 · Wrong words — The landing page tells sellers that people follow their car

- **What happens:** Three sentences on the landing page promise it: "People who follow your car see the part first", "Your listing reaches the people who follow your car" and "follow the cars whose parts you want". After your ruling none is true. You said to leave the landing page alone until its redesign; these are promises, which you said to keep true, so I have listed them.
- **Fix:** Three sentences reworded to say "follow you" and "follow the sellers". No design work.
- **Where:**
  - src/app/page.tsx:374, :456, :474

#### E3 · Wrong words — The site still introduces itself as a home for builds

- **What happens:** The default title on every page without its own is "DRVN — The home for your car and its build". The default share description says "Document what you've done, follow what others are building". The mark in the bar reads "Builds and parts", and a test asserts it.
- **Fix:** Rewrite all three to the marketplace line the landing page already uses.
- **Where:**
  - src/app/layout.tsx:38
  - src/lib/share-copy.ts:19-20, :38-66
  - livesheet-bar.tsx:192; src/lib/front-door-wording.test.tsx:18-23

#### F3 · Wrong words — The privacy page promises a member can delete an update

- **What happens:** The only delete button for a post is on pages that go in step 2, and the privacy page promises that a photo of an update you delete is removed from storage shortly after. From step 2 until step 5 a member has posts and no way to delete one.
- **Fix:** Your ruling settles it: every post is deleted in step 5, so the promise is kept for everyone at once and the sentence then comes out of the privacy page. It is one more reason for steps 2 to 5 to follow each other closely.
- **Where:**
  - deleteActivityPost at garage/actions.ts:1158
  - src/app/(legal)/privacy/page.tsx:275
  - the delete path already queues photos: trigger enqueue_deleted_media

#### F4 · Wrong words — Terms, privacy, copyright and the counsel packet describe a product with posts

- **What happens:** Twenty-odd sentences across the four documents talk about posting, build posts, comments, reactions, a YouTube video in a post, and an unsent post draft kept in the browser. With the posts deleted, the documents can simply stop mentioning them; there is nothing held back that still needs describing.
- **Fix:** Your ruling: update them. All four are reworded in step 7, timed to go live once step 5 has run. The counsel packet changes with them, so this is one to show the lawyer and not only to edit.
- **Where:**
  - src/app/(legal)/terms/page.tsx:103, :307-309, :313, :318, :329-331
  - src/app/(legal)/privacy/page.tsx:59-61, :109-110, :141-143, :180-181, :206-209, :258, :275, :282-283, :300-303
  - src/app/(legal)/copyright/page.tsx:10, :34, :43, :63, :69; copyright-form.tsx:95
  - docs/owner/counsel-packet.md:21-22, :205, :242, :255, :307-308

#### F6 · Wrong words — Suspension notices say "you can't post, reply"

- **What happens:** The message a suspended member sees, and the two the admin sends, list posting and replying.
- **Fix:** Reword to selling, messaging, questions and offers.
- **Where:**
  - src/lib/suspension.ts:13; src/lib/admin/actions.ts:173-174
  - src/lib/notifications/kinds.ts:58

#### F7 · Leftover — The region field in Settings only ever fed Home's Local tab

- **What happens:** Settings asks for country and region, with the hint "Shows the Local tab on Home". Country is also used to work out order deadlines, so it stays. Region is read by nothing else, yet it is public on the profile and named in the privacy page.
- **Fix:** Ruled by you on 7 December: the field and its hint are removed from Settings, and what members already entered is kept. The profile stops showing it and the privacy page stops naming it.
- **Where:**
  - src/app/(product)/settings/settings-panel.tsx:355-392, :383
  - private.order_deadlines:14 reads country
  - profiles.sql:73 anon-selectable; privacy/page.tsx:55, :141-142

#### H9 · Leftover — About 640 lines of styling for removed features, and two that only look removable

- **What happens:** Twelve blocks of styles serve only the composer, the feed, Explore's bar and quick post. No rule mixes a removed thing with a kept one, so they lift out cleanly. Two traps: the even photo grid looks like Explore's but profiles use it and a test guards it, and the plain feed list style is used by the notifications page.
- **Fix:** Remove the twelve blocks. Keep the even grid and the feed list, and reword the comments that call them Explore's.
- **Where:**
  - 08-forms.css 58-397: .bsc, .cblock, .cgal, .modline, .perfcard
  - 06-cards-feeds.css 96-104 .mosaic--breaker; 1974-2068 .composerlite, .explorebar
  - 12-overrides.css 522-766 .feedrows, .feedcards, .peoplerows; 978-1007 .reactrow; 1046-1125 .quickpost, .deck--main
  - 03-page.css 108-119 .pagehead--home
  - keep: .mosaic--uniform (uniform-wall.test.ts; profile-body.tsx:36), .feed (notifications/page.tsx:69), .milestone, .cardeng

#### H10 · Wrong words — The repo's own instructions still describe two front doors

- **What happens:** `CLAUDE.md`, the README, the product overview and about a dozen docs pages tell every future session that DRVN has two front doors and that every post is about a car or a part. One in-app docs page makes a live call to the search endpoint that is moving. Until these change, the next session builds toward the old product.
- **Fix:** Changes when you approve the PRD: `CLAUDE.md` and the docs index point at the December document, September is marked superseded, the changelog gets an entry.
- **Where:**
  - CLAUDE.md product direction section; README.md:4-6; docs/product-overview.md
  - docs/site/{patterns,search,activity-schema,notifications,index,brand,rules,components}.md; docs/DESIGN.md:80, :111, :117
  - src/lib/docs/site.ts:108, :121-125, :187
  - src/app/(docs)/docs/components/page.tsx:404-412, :854-990, :1060-1076

#### I1 · Leftover — The rich text editor packages

- **What happens:** Four editor packages are installed only for the composer.
- **Fix:** Remove them with the composer in step 2. A smaller download for every visitor.
- **Where:**
  - package.json:44-47 @tiptap/*; only src/features/composer imports them

#### I2 · Leftover · corrected by Codex — Analytics events, limits and quotas for posting

- **What happens:** Four analytics events, a rate limit for comments, a title length limit and two database write quotas exist only for removed features. The record of where a buyer came from still writes "post" and "explore" as sources, and counts all of Home as one source, so it cannot tell the new Home's sections apart.
- **Fix:** Remove them. The two quota rows must go in the same pull request as the triggers they mirror, or a test fails. The "react" rate limit is shared with likes: keep it.
- **Where:**
  - src/lib/analytics.ts:36, :37, :41, :48
  - src/lib/rate-limit.ts:45 addComment (keep :46 react); src/lib/limits.ts:8
  - src/lib/db-write-quotas.ts:23-24; db-write-quotas.test.ts:33-53
  - src/lib/marketplace/arrival.ts:61-78; record_listing_view.sql:12; arrival.test.ts:45-51: stop writing the retired values in step 4, keep the history

#### I3 · Leftover — Cache lists and page refreshes that name removed pages

- **What happens:** The lists that decide what to refresh after a change still name Explore, Home's feed, post pages and ten removed functions. Four kept actions refresh pages that will not exist.
- **Fix:** Trim the lists and the calls. A test compares the function list with the database.
- **Where:**
  - src/lib/supabase/public-cache.ts:30-31, :58-62, :86-113; public-cache.test.ts:32-35
  - src/lib/http/page-cache.ts:26; page-cache.test.ts:8
  - admin/actions.ts:838-839, :926; garage/actions.ts:591, :1348; social/actions.ts:23, :25

#### I4 · Leftover — Components and helpers with no user left

- **What happens:** A handful of components and helpers are used only by removed pages.
- **Fix:** Delete them with the pages that used them.
- **Where:**
  - components/commerce/account-row-list.tsx; VehicleCard stats prop
  - src/lib/photo-wall.ts; features/activity/mod-actions.ts; features/garage/build-evolution.tsx
  - MasonryFeed, FeedList, SkeletonMasonry

#### I5 · Leftover — Seed, performance and preview scripts that still make or read posts

- **What happens:** The seed scripts still insert posts, so they fail outright once the tables are dropped. The scripts that time slow queries call removed functions. The interface preview build patches two files that will not exist and stops with "file not found".
- **Fix:** Edit them to seed and time Marketplace and the new Home. None of them runs in CI, so nothing goes red; they just stop being useful.
- **Where:**
  - .seed-community.mjs:322, :339; .seed-stories.mjs:134, :266, :289; .seed-supercars.mjs:335, :346
  - scripts/perf/seed-volume.sql, query-plans.sql, api-timings.sh
  - scripts/build-interface-preview.mjs:54, :66, :75; preview/adapters/data.ts.template:14
  - scripts/local-load-drill.mjs:8; scripts/local-rollback-rehearsal.mjs:55

## Neil's rulings this plan is built on

| | Topic | Neil said | So | Findings |
|---|---|---|---|---|
| 1 | Search | "That sounds fine." | Step 1 as written: search moves out of Explore and finds parts, then sellers, then cars. | A1 A2 A3 A4 |
| 2 | Posting straight to the database | "That needs to not exist... that migration should be done." | Step 2's migration closes every way a member can write a post, comment or reaction. | B1 B5 B6 |
| 3 | Old posts and photos | "Can be simply deleted", with a copy saved "in some kind of folder" in case the images are wanted. | A copy outside the repo, then every post deleted (step 5), then the empty tables dropped (step 6). This replaces "the data is kept" for posts. | B2 B3 B11 B13 |
| 4 | Order of closing the database | "Something you would have to keep in mind." | The app stops using a thing before the database stops offering it. Steps 5 and 6 are applied only after 3 and 4 are live. | B8 B9 B12 |
| 5 | Landing page car tiles | "I really don't care about the landing pages... would have to be redesigned anyway." | No new ranking. Step 4 removes the one call and the page shows its existing fallback until the redesign. | E1 |
| 6 | Dead buttons | "All dead buttons should be removed." | Every one in area C goes, including Garage's "Post update", with no replacement. | C5 C7 C8 C9 C10 C11 |
| 7 | Written promises | "Should be updated to accommodate whatever needs to be accommodated." | Terms, privacy, copyright and the counsel packet are reworded in step 7. | F3 F4 F6 |
| 8 | Being followed | "If someone follows you, you should receive a notification that you have been followed, but if you follow someone, you should not receive a notification just because you clicked the follow button." | That is how it works today, so nothing is built. The separate notice for a followed car goes with car follows. | D8 |
| 9 | New parts from a seller you follow | "Yes, a new part from a seller you follow should also send you a notification." | New work, on the path saved-search alerts use: one in-app notice per seller per half hour, with its own switch. This reverses September's "no push or email for new listings" for in-app notices; there is still no email. | D10 |
| 10 | Following a car | "You can only follow a member, so cars will not be an item that you can directly follow." | The car page's Follow button, Saved's followed cars and the Garage's Followers figure go in step 3. Step 5's migration deletes existing car follows and makes the database refuse new ones. | D6 D7 D8 D9 H12 |
| 11 | One-tap "Alert me to new parts" | "Your assumption is incorrect and I do not need to have that button." | Nothing is built. A search is saved from Marketplace as today and its alert is switched on from Saved. | A9 |
| 12 | The region field in Settings | You agreed with the assumption: the field goes and the values stay. | Removed from Settings in step 7. What members entered is kept. | F7 |
| 13 | Home's "See all" links | "Only where a filter exists." | "For your cars" and "Newly listed" link to Marketplace. The followed and makes sections show more in place. No new Marketplace filters. | C16 |

## What the plan assumes

Not ruled; each is the audit's default and changes if Neil says otherwise.

- `/explore` redirects to Marketplace and carries the search with it.
- Old addresses of posts stop existing and are not redirected, as the PRD's W-7 already says.
- Old links to a car's Activity tab or a profile's Updates tab open the default tab.
- The bar's search appears at one width (980 pixels), and shows the current search while you are on Marketplace.
- A member who sells nothing is not in search; their profile still opens from a link.
- The copy of the posts goes in a dated folder beside the earlier database backups, never in the repo, which is public.
- Reports already filed on posts and replies are deleted with the posts.
- The admin record of posts an admin removed in the past stays as it is.

## Not determined

No database was opened and nothing was run. These are settled during the build, most of them on a throwaway database.

- How many posts, saved posts, reports on posts and old notices exist. No database was opened.
- Whether deleting a post queues every one of its photos for cleanup, including photos named only inside its text. The code reads that way; step 5 proves it on a throwaway database.
- Whether a migration may remove a storage bucket on the hosted project, or whether that is done through the storage service.
- Whether comment and reaction notices carry the post's id, which decides whether the existing rule removes them or the migration has to.
- Whether shared dev, staging and production match the schema snapshot's access settings exactly.
- Which of the database checks pass after each migration. That needs a run on a throwaway database, which belongs to the build.
- How the bar reading the current search behaves in this version of Next.
- Whether member search is fast enough at volume. It is not in the speed check today.
- Which kept rows (listing photos, records of sales, profile pictures) point into the post-photo folder in each database. Step 5 counts them before anything is deleted.
- Whether the search engine (Typesense) is switched on anywhere and holds post text, and how long a deleted public photo stays in the delivery network's cache.

## Checked and clean

Looked at and found not to depend on posts, Explore or the feed.

- **Marketplace search, filters and saved searches** Self-contained. Nothing in them depends on Explore.
- **Checkout, orders, offers, messages, reviews** No reference to posts in code, and no kept table points at a post table.
- **Car photos** They have their own table and are added in Garage. They never came from posts.
- **Sign-in and sign-up** Every path lands on Home or Garage, both kept.
- **Recommended parts and fitment** They read saves and listings only.
- **Likes and follows** Neither has ever taken a post as its target.
- **Emails and their templates** No mention of posts, comments or updates.
- **Fees, buyer protection, age confirmation, robots** Clean.
- **Account export and deletion code** They import nothing from the folders being removed.
- **The photo cleanup job** It will not delete a photo that a kept row still names.
- **Live updates** Only messages are broadcast; no post table is.
- **Agent tables and chat cards** None exist for posting, the draft job in G1 aside.
