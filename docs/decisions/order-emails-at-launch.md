# Decision: order emails are on at launch

**Status: decided 18 December 2026 (Neil).** DRVN sends its order emails from
the first live sale. Setting up the email provider is a launch step, not a
choice to turn on later.

## What was ruled

The order emails (#116) go out at launch: a sold part, the buyer's receipt,
dispatch and delivery, a dispute opened and decided, refunds and
cancellations, DRVN support's updates, and the payout-setup reminders on
days 3, 7 and 12. Which emails exist and what they say does not change.
Saved-search digests and the followed-seller notice (PRD B-2: no email) stay
as they are.

## Why

Without a provider these emails are not delayed, they are dropped. Each one
is queued in `order_email_outbox` with the in-app notice; with
`EMAIL_PROVIDER` unset the money pass settles the row as skipped
(`email_off`) and never sends it later. A seller who is not emailed about a
sale can miss the three-business-day dispatch deadline, and a seller with
payouts off can miss the day-14 refund; a guest buyer has no notices at all.
Turning a provider on after launch would not recover the emails already
skipped.

## How it is held

- **Boot.** With a live Stripe key (`sk_live_` or `rk_live_`), the app
  refuses to start without `EMAIL_PROVIDER` (a provider the build has),
  `EMAIL_FROM` (an address) and that provider's key (`RESEND_API_KEY`)
  (`orderEmailProblems` in `src/lib/env.ts`). Staging, CI and local work run
  Stripe test keys and may leave email off.
- **The launch record.** `docs/release-evidence/launch-configuration.json`
  has the three variables present and email resolving to `resend`, so
  `/api/health/workers` judges the email job and families at launch. The
  launch browser lane runs with a throwaway key and a sender on a `.invalid`
  domain, and calls nothing that sends.

## Still open

Resend is the provider the build supports. Whether it is Neil's choice is
asked and not yet answered (OS id R-email); another provider is one small
transport file behind `src/lib/email/send.ts`. Creating the account, the
sending domain's DNS and the keys are the owner's (`docs/owner/README.md`
row 4b, `docs/owner/email-provider.md`).
