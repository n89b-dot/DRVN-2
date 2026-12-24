# End-to-end tests

The golden path: **sign up → add a car → list a part → buy it → dispatch → confirm receipt → review.**

These are the only tests that exercise the whole system together — RLS, the
purchase RPC, the fulfilment state machine and the UI in one pass. Unit tests
can't reach any of that.

## The acceptance journeys

`direction-journeys.spec.ts` holds five of the six journeys from
`docs/plans/2026-09-direction-build-plan.md` (in git history); the fifth, a quick post, went
with posting (December 2026). Each workstream has its own
tests; these are the ones that only pass if several workstreams agree — the
seams nobody owns, which is where a change lands that is individually correct
and collectively wrong.

1. Replace a part and list the old one — the old part keeps its id.
2. That listing reaches followers once — a followed seller's part is on Home
   once, and says why.
3. A stranger finds it signed out — Marketplace, search, suggestions, item page,
   with a private source car named but never linked.
4. It sells and the store shows it — under Sold and All, never under the
   default For sale view, with no cart button; and `?status=draft` (or the
   owner's own `hidden` tab) on somebody else's store shows nothing.
6. The buyer finishes the loop — a delivered order becomes a build line, once.

They run only against the isolated local stack
(`E2E_TEST_PROJECT_REF=local-drvn-remediation`), serially, and they clean up
their own accounts. Journeys 2, 3, 4 and 6 reach past the UI with the service
role for setup the journey is not testing — an order in a delivered state, a
car flipped private — never for the assertion itself.

## Prerequisites

They talk to a real Supabase project, so they need one that is **not
production**, with migrations `0001`–`0009` applied.

```bash
npx playwright install chromium
```

Then create `.env.test.local`:

```
NEXT_PUBLIC_SUPABASE_URL=https://<test-project>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
SUPABASE_SERVICE_ROLE_KEY=<service role key>
NEXT_PUBLIC_SITE_URL=http://localhost:3000
E2E_BASE_URL=http://localhost:3000
```

Turn **off** email confirmation in the test project's auth settings, otherwise
signup can't complete without a mailbox.

## Running

```bash
npm run test:e2e
```

Playwright starts the dev server itself. Each run creates two throwaway accounts
(a buyer and a seller) with timestamped addresses and deletes them afterwards, so
runs don't collide.

## In CI

The suite runs on every push to `main` and on every pull
request that changes anything other than documents, as **six parts side by
side** (the `e2e-parts` jobs, "e2e part 1" to "e2e part 6"), each against its
own `supabase start` stack (Auth, Storage, Mailpit and Realtime; migrations
applied by `scripts/prepare-ci-supabase.mjs`). A push to `main` runs the whole
suite, first attempt only: the `release-gate` job fails unless it ran and
passed, with zero unexpected or flaky results and only the named exclusions.
A pull request runs most of it and may try a failed test once more ("Two
lanes", below). A pull request whose every
changed file is a document skips the job, and the gate accepts that skip only
(`docs/owner/branch-protection.md`, "Documents-only pull requests"). Live message delivery is proven
by `realtime-delivery.spec.ts`, which waits less than the 20-second fallback
refresh so polling can't pass it. (Until 1 October 2026 this section said E2E
wasn't in CI; it has been since September.)

### Two lanes

By 24 December 2026 the suite was 40 minutes of tests, and a pull request
waited 18 to 26 minutes for it, then the same again when one test in 489
failed once. So the workflow now sets `E2E_LANE` from the event:

- **A pull request** runs the `pull-request` lane: every test in Chrome and
  Safari's engine except the ones that only take pictures for review, and
  nothing in Firefox. That is 21 of the 40 minutes, about nine minutes on the
  clock. A test that fails is tried once more; if it then passes, the pull
  request is green and the run names the test in a warning.
- **Everything else** (a push to `main`, a manual run) runs the `release`
  lane: the whole suite, first attempt only, as before. `deploy.yml` waits for
  that run, so nothing a pull request left out reaches a deploy unproven.

What a pull request leaves out is written once, in `e2e/parts.json` under
`pullRequest`, and `playwright.config.ts` and the judge both read it there.
What this costs: a pull request can merge green and the run on `main` then
fail in Firefox or in a picture test. It shows on `main`, it holds the deploy,
and the next pull request fixes it.

**A picture test says "pictures" in its title or its file's name.** That word
is how a pull request knows to leave it out. A test that asserts something a
member depends on must not say it, and a test that only takes pictures must.

### The six parts

One job took about 20 minutes, twelve of them the suite itself on one worker.
`e2e/parts.json` splits the spec files into six parts of near-equal measured
time. Each part has its own fresh database and its own build, and one worker
inside it, because the tests share database state. The job named `e2e` then
judges the six (every part must have run and passed, on its first attempt
outside a pull request; a part that is missing, skipped, cancelled or failed
fails it) and merges their results into the files one job used to write.

- **Adding a spec file:** add it to exactly one part in `e2e/parts.json`,
  under `chromium`; put it in the lightest part. `npm test` fails until you do
  (`tests/ci/e2e-parts.test.ts` asks Playwright to list the whole suite and
  each part and compares them test by test), because a file in no part would
  never run in CI.
- **Rebalancing:** `npm run e2e:parts -- balance <playwright.xml>…` evens the
  split out by a run's measured times, moving as few spec files as it can, so
  a spec keeps the neighbours it has passed beside. Give it each part's
  `playwright.xml` (the run's `e2e-part-<n>-<sha>` artifacts) or the merged
  one (`test-results-<sha>-e2e`). It prints the proposal; `--write
  --run=<run id>` writes `e2e/parts.json`. `--parts=N` proposes a split into
  more parts, which also needs the workflow's `part: [1, 2, 3, 4, 5, 6]`
  changed. It evens out what a pull request runs first, because that is the
  wait people sit through, then places what a pull request leaves out so the
  whole suite is as even as that allows. Give it the results of a run on
  `main`: a pull request's run has no times for what it left out.
  A part costs about four and a half minutes before its first test (install,
  database, build). On a pull request the six parts are about four minutes of
  tests each; on `main` they are six to ten, the longest being the part that
  holds the profile page's 209-second picture test.
- **The recovery drills** (`npm run test:operations`) run once, in the part
  the manifest names (`operationsPart`). Firefox runs its six specs in one
  part, the only one that installs it. WebKit's are in two parts, because the
  Home sentence file is more than half of its time.
- **The two named exclusions** (two importer tests that need the production
  network guard, and are the only tests allowed to be skipped) live in one
  part. The rule "the suite has exactly those two, skipped" is about the whole
  suite, so one part cannot hold it: each part reports how many it saw, and
  the `e2e` job fails unless the six add up to exactly two. Every other rule
  of `e2e/release-reporter.ts` (no other skip, no flaky test outside a pull
  request, no failure, at least one test) holds inside each part as it does in
  the whole suite.
- **Locally nothing changes:** with `E2E_PART` and `E2E_LANE` unset, `npm run
  test:e2e` runs the whole suite and holds every rule itself. `E2E_PART=2 npm
  run test:e2e` runs one part; `E2E_LANE=pull-request npm run test:e2e` runs
  what a pull request runs.

### The launch-configuration lane

A second, small browser lane runs the settings DRVN launches with, which the
main suite does not: Stripe in test mode, the public data cache on, the agent
off and DRVN Shipping off. Its specs are in `e2e-launch/`, its config is
`playwright.launch.config.ts`, and its environment is built from the recorded
launch configuration (`docs/release-evidence/launch-configuration.json`), so a
variable left over from the main suite cannot leak in. The CI job is
`e2e-launch`; `release-gate` requires it on every change that is not
documents-only.

What it checks:

- the sell form offers no DRVN Shipping, and the agent is nowhere a member can
  see even with every beta step opened in the database;
- a signed-out visitor's second read comes from the shared copy: a row changed
  underneath the app is not shown;
- a seller's edit shows to visitors at once;
- a guest reaches Stripe's own card form, pays with Stripe's test Visa, and the
  order is settled only when the webhook arrives; a second delivery of the same
  event answers `duplicate`;
- after that sale the label, label-refund and cost-carrying tables are empty.

Two things it does that need saying. **The card is presented through Stripe's
API, not typed into Stripe's form.** The lane checks the form has mounted and
offers card payment, then confirms the same payment intent with `pm_card_visa`
and visits the address Stripe sends a buyer back to. Stripe changes what its
form shows from visit to visit (Link, bank and Klarna options come and go) and
asks integrators not to automate it. **Stripe cannot call a loopback server**,
so the lane reads the payment's event from Stripe's API and posts it to the
app's webhook route itself, signed with the secret the app was started with
(`e2e-launch/stripe-forward.ts`). The app verifies the signature as usual.

It needs the Actions secret `STRIPE_TEST_SECRET_KEY` and the Actions variable
`STRIPE_TEST_PUBLISHABLE_KEY` (both from the Stripe sandbox kept for CI: one
sandbox per deployment, `docs/staging-setup.md` §5),
and fails by name if either is missing. It refuses any key that is not a test
key.

To run it locally, start the isolated stack and give it the two test keys:

```bash
STRIPE_SECRET_KEY=sk_test_… NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_… npm run test:e2e:launch
```

It builds into `.next-launch/` and serves on `http://localhost:3000`. Use
`localhost`, not `127.0.0.1`: under `next start` the app's own redirects are
built on `localhost`, so a guest returning from Stripe to `127.0.0.1` would
lose the cookie that holds their order.

Run local Supabase CLI commands as `npx --yes supabase@2.116.0 …` (the
version CI pins). The globally installed CLI (2.98.2 as of October 2026)
cannot parse `supabase/config.toml` — it predates the `local_smtp` section
— so `supabase start` from it fails before anything runs.

## Additions (Aug 2026)

- `SUPABASE_SECRET_KEY` is accepted as well as the legacy
  `SUPABASE_SERVICE_ROLE_KEY` for cleanup, matching `src/lib/env.ts`. If
  neither is set, cleanup is SKIPPED and says so loudly — test users are not
  removed.
- `e2e/a11y.spec.ts` — axe scans of the public pages (serious/critical
  violations fail; advisory ones print) plus a keyboard-only signup smoke.
  Needs no account.
- Golden-path locators track the current UI: structured country select,
  consequence-confirmation dialogs on dispatch / mark-received, and the
  explicit star rating on reviews.
- The suite no longer runs against an already-running dev server:
  `playwright.config.ts` sets `reuseExistingServer: false` (it builds and
  starts its own), and `tests/support/test-target.ts` refuses any Supabase
  target but the isolated loopback stack on port 54321 or a reviewed
  disposable project. The launchd dev server on :3005 uses the shared dev
  project, so point e2e at the isolated stack instead (see
  `docs/remediation-rollout.md` (in git history), "Isolated verification environment").

## Money-completing specs and payments mode (Aug 2026)

`golden-path.spec.ts` completes a purchase, which in Stripe mode stops at the
Payment Element (the card iframe isn't drivable headlessly in this
environment). Run the money-completing specs against a **stub-mode** server,
where the address submit settles inline:

```bash
npm run build
PAYMENTS_MODE=stub PAYMENTS_ALLOW_STUB_IN_PRODUCTION=true npx next start -p 3006
E2E_BASE_URL=http://localhost:3006 npx playwright test e2e/golden-path.spec.ts
```

(`PAYMENTS_ALLOW_STUB_IN_PRODUCTION` is required because `next start` runs
with NODE_ENV=production, and stub payments are refused there by default —
that guard is doing its job.)

Everything else (navigation, gating, guest checkout up to the payment step,
a11y, responsive) runs against the ordinary Stripe-mode dev server on :3005.

## `mobile-remediation.spec.ts`

The regression floor for the mobile remediation pass, sitting beside
`responsive.spec.ts` (does it fit?) and `mobile-layout.spec.ts` (the phone
presentation of the buy funnel). This one asserts the *mechanism* each of
those layouts was rewritten for — a wrapped tab wall, a stranded checkout
action and a caption-less form row all "fit" perfectly well:

- **Car sheet tab strip** — `nowrap` + sideways scroll + one row + 44px tabs
  at 320/375/430, back to `wrap` at 1440.
- **Cart** — `.buybar--wide` visible with a 44px checkout action and matching
  body clearance at 375 (footer clears the bar with the page fully scrolled),
  `display: none` at 1440.
- **Mods editor** — `.modrow` becomes a labelled record (grid, one field per
  row, visible Brand/Product/Part number/Category captions, 44px Remove) at
  320/375 and returns to a ledger line (flex, no captions, shared rows) at
  1024; `.saverow` stacks with a full-width commit button at 375 and is one
  compact line at 1024.
- **Saved / Messages finders** — `.search` and the submit each own the full
  finder column at 375, compact again at 768.
- **Notifications** — the two filter groups each hold one row at phone
  widths, and the read-state/type axes still *combine* in the query
  (`?filter=unread&section=marketplace`) rather than replacing each other.
- **Checkout** — the `max-lg:hidden` aside is gone and `details.ordersum`
  carries the total at 375; the reverse at 1440.

No visual snapshots here on purpose: these are layout-behaviour contracts, and
a baseline would fail on unrelated data churn instead.

Seeding goes through the real UI (`signUp` → `addCar`, and for the cart
tests, browsing the marketplace and clicking **Add to cart**). Where the
needed data may not exist on a given machine — the seeded
`/cars/lancia-delta-hf-integrale`, or a marketplace with nothing buyable —
the test `skip()`s with a reason rather than failing.

```bash
E2E_BASE_URL=http://localhost:3005 npx playwright test e2e/mobile-remediation.spec.ts
```

## Transaction-completion flows (`transaction-completion.spec.ts`)

The §44 golden paths — DRVN Shipping rates→label→webhook delivery (A), local
pickup with the Pickup Pass (C), partial refund (D), and return-for-refund
(E); manual shipping (B) is the original golden path. They need BOTH stub
providers plus the shipping flag, so run them against a stub `next start`
(the dev directory's one-dev-server rule blocks Playwright's own `next dev`
while the launchd server is running):

```bash
NEXT_DIST_DIR=.next-check npm run build
NEXT_DIST_DIR=.next-check PAYMENTS_MODE=stub PAYMENTS_ALLOW_STUB_IN_PRODUCTION=true \
  FLAG_INTEGRATED_SHIPPING_V1=true SHIPPING_MODE=stub SHIPPING_ALLOW_STUB_IN_PRODUCTION=true \
  EASYPOST_WEBHOOK_SECRET=e2e-webhook-secret npx next start -p 3006 &
E2E_BASE_URL=http://localhost:3006 npx playwright test e2e/transaction-completion.spec.ts
```

Flow A drives the order to `delivered` by POSTing a tracker event to
`/api/shipping/easypost` signed with `EASYPOST_WEBHOOK_SECRET` — the same
HMAC door EasyPost uses, so the webhook path is exercised too.

## Admin console and `/docs`: MFA (Sept 2026)

`/admin` and `/docs` need an `admin_users` member at AAL2 with a TOTP check in
the last 15 minutes (`src/lib/admin/guard.ts`); anything less is sent to
`/admin-verify`. The specs that go in (`remediation-security`,
`admin-mutation-recovery`, `beta-invitations`, `admin-agent`,
`admin-operation-reconcile`, `admin-product-identity`) make a throwaway
admin, press **Set up authenticator** on `/admin-verify`, and work out the
code from the secret shown on the page with their own `totp()` helper. A new
member's authenticator then needs the operator's confirmation
(20261107200500, N136): the spec plays the operator with
`confirmAdminAuthenticator()` from `fixtures.ts`, which checks the reference
the page shows and calls `confirm_admin_mfa`. A new admin or docs spec must
do both steps, or it will stop at `/admin-verify`.

This has applied on the shared dev project since the remediation chain went
in on 2026-09-24. Its standing console-admin account has an enrolled factor
whose secret is kept outside the repo (`~/drvn-db-backups/`). Keep it out of
`.env*` files and specs: the specs must keep making their own disposable
admins.

The same goes for that account's password. The local smoke script
`.page-test.mjs` (untracked, gitignored since readiness item 79) reads it from
`E2E_CONSOLE_ADMIN_PASSWORD`; the only built-in default applies when
`E2E_TEST_PROJECT_REF=local-drvn-remediation`, i.e. the isolated loopback
stack. A hosted project needs the variable set, and no spec or fixture may
carry the literal.
