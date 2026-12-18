import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { OrderNext, StatusChip } from "@/components/commerce";
import {
  Alert,
  Block,
  ButtonLink,
  Deck,
  EmptyState,
  FactGrid,
  Foot,
  Note,
  ObjectRow,
  PageFrame,
  PageHead,
  RowList,
  SectionLabel,
  SellingNav,
  Statement,
  TextLink,
  TileHead,
} from "@/components/ui";
import { dateSaid } from "@/lib/format";
import { getConnectAccountId, getConnectStatus } from "@/lib/payments/connect";
import { formatPrice } from "@/lib/payments/fee";
import { LEDGER_FETCH_CAP, getSellerLedger, type LedgerLine, type SellerLedger } from "@/lib/payments/ledger";
import { payoutClearsRule, payoutHoldPhrase } from "@/lib/payments/payout-hold";
import { PAYOUT_SETUP_DEADLINE_DAYS } from "@/lib/payments/payout-readiness";
import { getPaymentProvider, paymentsAreLive } from "@/lib/payments/provider";
import { reportError } from "@/lib/monitoring";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPageClient, getViewer } from "@/lib/supabase/page-context";
import { VIEWER_TZ_COOKIE, validTimeZone } from "@/lib/viewer-timezone";

import { clearedWord, comingNext, fromSaid, transferStatus, transferWord, type TransferWord } from "./payout-view";
import { SetupButton } from "./setup-button";

export const metadata = { title: "Payouts - DRVN" };

/** The lines shown; the totals cover every sale, not only these. */
const SHOWN = 25;

/** Where the payout account stands, read once for the page. */
type Account =
  | { kind: "test" }
  | { kind: "unknown" }
  | { kind: "on"; requirementsDue: boolean | null }
  | { kind: "setup" }
  | { kind: "finish" }
  | { kind: "paused" }
  | { kind: "checking"; requirementsDue: boolean | null };

/**
 * Payouts (7.2b): where a seller's money stands. The money coming next
 * leads, with its date (or, until payouts are on, the money waiting and the
 * one thing to do); then every sale, and beside it what it all adds up to
 * and the payout account. Everything is derived from orders at request
 * time (src/lib/payments/ledger.ts).
 */
export default async function PayoutsPage({
  searchParams,
}: {
  /** `?onboarding=` — set by the Stripe return route (settings/payouts/return). */
  searchParams: Promise<{ onboarding?: string }>;
}) {
  const { onboarding: onboardingParam } = await searchParams;
  const onboarding = onboardingParam === "returned" || onboardingParam === "expired" ? onboardingParam : null;
  const supabase = await getPageClient();
  const user = await getViewer();
  if (!user) redirect("/login");
  const timeZone = validTimeZone((await cookies()).get(VIEWER_TZ_COOKIE)?.value) ?? "UTC";

  const [ledgerRead, connectAccount, profileRead, setupRead, { count: draftCount }] = await Promise.all([
    getSellerLedger(supabase, user.id),
    // No client select grant on the Connect pointer — read server-side. A
    // failed read is "unavailable", never "no account" (R2-05): that would
    // offer to set up payouts a second time.
    getConnectAccountId(user.id).then(
      (id) => ({ ok: true as const, id }),
      (error) => {
        reportError("[payouts] connect lookup failed", { error });
        return { ok: false as const };
      },
    ),
    supabase.from("profiles").select("payouts_enabled").eq("id", user.id).maybeSingle(),
    // Setup started, the day-14 restriction and whether Stripe needs more
    // are server-only columns; a failed read is "not known".
    getConnectStatus(user.id).catch(() => null),
    // Back from Stripe: the drafts that setup was blocking are the way on.
    onboarding
      ? supabase.from("listings").select("id", { count: "exact", head: true }).eq("seller_id", user.id).eq("status", "draft")
      : Promise.resolve({ count: null }),
  ]);
  if (profileRead.error) reportError("[payouts] payout status read failed", { error: profileRead.error });
  const connectKnown = connectAccount.ok && !profileRead.error && Boolean(profileRead.data) && setupRead !== null;
  const ledger = ledgerRead.status === "ok" ? ledgerRead.ledger : null;

  const account: Account =
    getPaymentProvider().name !== "stripe"
      ? { kind: "test" }
      : !connectKnown
        ? { kind: "unknown" }
        : profileRead.data?.payouts_enabled
          ? { kind: "on", requirementsDue: setupRead!.requirementsDue }
          : setupRead!.restricted
            ? { kind: "paused" }
            : !(connectAccount.ok && connectAccount.id)
              ? { kind: "setup" }
              : setupRead!.detailsSubmitted && setupRead!.requirementsDue !== true
                ? { kind: "checking", requirementsDue: setupRead!.requirementsDue }
                : { kind: "finish" };
  // Money moves (or, in test mode, would): the next money leads and the
  // totals and the account sit beside the sales.
  const flowing = account.kind === "on" || account.kind === "test" || account.kind === "unknown";
  // Payouts on but Stripe needs more: the seller's one thing to do, so the
  // account comes right under what's coming next, above the sales.
  const accountFirst = account.kind === "on" && account.requirementsDue === true;

  const draftsLink =
    (draftCount ?? 0) > 0 ? (
      <TextLink href="/listings?register=draft">{draftCount === 1 ? "Back to your draft →" : `Back to your ${draftCount} drafts →`}</TextLink>
    ) : (
      <TextLink href="/listings">Back to your listings →</TextLink>
    );

  const lines = ledger?.lines ?? [];
  // Walk-through issue 6: with nothing to pay out, a seller whose sales were
  // refunded is told that, not that no one has paid yet. A failed read says
  // the plain empty state.
  const refundedSales =
    ledger && lines.length === 0
      ? ((
          await supabase
            .from("orders")
            .select("id", { count: "exact", head: true })
            .eq("seller_id", user.id)
            .eq("status", "refunded")
        ).count ?? 0)
      : 0;
  // The part's photo as it was bought (0049's frozen gallery), for the
  // lines shown. Only a label: without it a line draws the no-photo mark.
  const covers = new Map<string, string>();
  const shownIds = lines.slice(0, SHOWN).map((line) => line.orderId);
  if (shownIds.length) {
    const { data, error } = await supabase
      // rows-bounded: the lines of the 25 orders shown, a few each
      .from("order_items")
      .select("order_id, order_item_snapshot_images(url, position)")
      .in("order_id", shownIds)
      .order("position", { referencedTable: "order_item_snapshot_images" });
    if (error) reportError("[payouts] failed to load the sales' photos", { error });
    for (const item of data ?? []) {
      const first = item.order_item_snapshot_images?.[0]?.url;
      if (first && !covers.has(item.order_id)) covers.set(item.order_id, first);
    }
  }
  // Cleared money says it's on its way only when its transfer is: a
  // transfer that failed for good or needs DRVN says it's held up, and a
  // failed read claims nothing. Sellers can't read transfer intents, so the
  // server reads the statuses of these orders, all the seller's own (the
  // ledger read them under the seller's own rules).
  const clearedIds = lines.filter((line) => line.state === "available").map((line) => line.orderId);
  const transfers = clearedIds.length ? await readTransferStatuses(clearedIds) : new Map<string, string>();
  const waitingCents = ledger ? ledger.heldCents + ledger.clearingCents + ledger.availableCents : 0;

  return (
    <PageFrame>
      <SellingNav current="payouts" />

      <PageHead task>
        <SectionLabel>Payouts</SectionLabel>
        <Statement>
          <strong>Where the money</strong> stands.
        </Statement>
      </PageHead>

      {onboarding === "expired" ? (
        <Alert tone="live" ico="!" title="Your Stripe setup link expired" role="alert" className="mb-4">
          We couldn&apos;t open a fresh one just now. Use Finish payout setup below to pick up where you left off — nothing
          you entered is lost. {draftsLink}
        </Alert>
      ) : onboarding === "returned" && account.kind === "on" ? (
        <Alert tone="ok" ico="✓" title="Payouts are set up" role="status" className="mb-4">
          Your listings can go live now. {draftsLink}
        </Alert>
      ) : onboarding === "returned" && account.kind === "checking" ? (
        <Alert tone="ok" ico="✓" title="Stripe has your details" role="status" className="mb-4">
          Your listings can go live now. Stripe is still checking your details, and your sale money is paid out once it
          switches payouts on. {draftsLink}
        </Alert>
      ) : onboarding === "returned" && account.kind !== "unknown" && account.kind !== "test" ? (
        <Alert tone="live" ico="!" title="Payout setup isn't finished yet" role="status" className="mb-4">
          Stripe hasn&apos;t switched payouts on yet. If it still needs details, Finish payout setup below picks up where you
          left off; if it&apos;s checking them, this updates once it&apos;s done. {draftsLink}
        </Alert>
      ) : null}

      <Deck as="div">
        {!flowing ? (
          <SetupNext account={account} waitingCents={ledger ? waitingCents : null} count={lines.filter((l) => l.state !== "paid_out").length} />
        ) : ledger ? (
          <MoneyNext ledger={ledger} account={account} timeZone={timeZone} transfers={transfers} />
        ) : null}
        {accountFirst && <AccountBlock account={account} />}

        {!ledger ? (
          <>
            <Block quiet as="section" aria-label="Your earnings">
              <EmptyState title="We couldn't load your earnings just now" action={<ButtonLink href="/payouts">Try again</ButtonLink>}>
                Your sales and payouts are unaffected. This page reads them again when you try.
              </EmptyState>
            </Block>
            {/* The account is its own read: Update payout details stays
                when the earnings don't load. */}
            {flowing && !accountFirst && <AccountBlock account={account} />}
          </>
        ) : lines.length === 0 ? (
          <>
            <Block quiet as="section" aria-label="Your earnings">
              {refundedSales > 0 ? (
                <EmptyState
                  icon="card"
                  title="Nothing to pay out"
                  action={<ButtonLink href="/orders?view=sales&status=refunded">See refunded sales</ButtonLink>}
                >
                  A refunded sale doesn&apos;t pay out, so it isn&apos;t listed here. Its order shows what was refunded.
                </EmptyState>
              ) : (
                <EmptyState icon="card" title="Nothing to pay out yet" action={<ButtonLink href="/sell" variant="live">List a part</ButtonLink>}>
                  Once a buyer pays for one of your parts, it lands here with the fee already worked out.
                </EmptyState>
              )}
            </Block>
            {flowing && !accountFirst && <AccountBlock account={account} />}
          </>
        ) : flowing && (lines.length > 1 || !accountFirst) ? (
          <Deck layout="split">
            <Lines ledger={ledger} account={account} timeZone={timeZone} covers={covers} transfers={transfers} />
            <Deck as="div">
              {lines.length > 1 && <Totals ledger={ledger} />}
              {!accountFirst && <AccountBlock account={account} />}
            </Deck>
          </Deck>
        ) : (
          <Lines ledger={ledger} account={account} timeZone={timeZone} covers={covers} transfers={transfers} />
        )}
      </Deck>

      <Foot left="DRVN — payouts" right={<Link href="/fees">Fee schedule →</Link>} />
    </PageFrame>
  );
}

/** The transfer statuses of these orders, or null when they can't be read. */
async function readTransferStatuses(orderIds: string[]): Promise<Map<string, string> | null> {
  const { data, error } = await createAdminClient()
    // rows-bounded: one intent per cleared order shown in the ledger
    .from("transfer_intents")
    .select("order_id, status, attempts")
    .in("order_id", orderIds);
  if (error || !data) {
    reportError("[payouts] failed to read the cleared sales' transfers", { error });
    return null;
  }
  return new Map(data.map((row) => [row.order_id, transferStatus(row)]));
}

/** Money moving: what comes next and when, the rule as the note. */
function MoneyNext({
  ledger,
  account,
  timeZone,
  transfers,
}: {
  ledger: SellerLedger;
  account: Account;
  timeZone: string;
  transfers: ReadonlyMap<string, string> | null;
}) {
  const next = comingNext(ledger.lines, timeZone);
  if (!next) return null;
  const word =
    next.kind === "cleared" ? clearedWord(transfers, ledger.lines.filter((line) => line.state === "available").map((line) => line.orderId)) : null;
  // The account or the transfer unread: where cleared money goes next isn't
  // known. A transfer that can't go through is said plainly.
  const sentence: ReactNode =
    next.kind === "cleared" && word === "stuck" ? (
      <>
        <strong>Cleared,</strong> but the transfer to Stripe is held up. DRVN is looking into it.
      </>
    ) : next.kind === "cleared" && word === "retrying" ? (
      <>
        <strong>Cleared,</strong> but the transfer to Stripe didn&apos;t go through. It will be tried again.
      </>
    ) : next.kind === "cleared" && (account.kind === "unknown" || word !== "moving") ? (
      <strong>Cleared.</strong>
    ) : next.kind === "cleared" ? (
      <>
        <strong>Cleared,</strong> on its way to Stripe.
      </>
    ) : next.kind === "dated" ? (
      <>
        <strong>Clears</strong> {dateSaid(next.at!, timeZone)}.
      </>
    ) : (
      <>
        <strong>Clears after</strong> delivery.
      </>
    );
  return (
    <OrderNext label="Coming next" when={{ cents: next.cents, label: fromSaid(next) }} note={payoutClearsRule(ledger.hold)}>
      {sentence}
    </OrderNext>
  );
}

/** Payouts not on: the one thing to do, the money waiting for it. */
function SetupNext({ account, waitingCents, count }: { account: Account; waitingCents: number | null; count: number }) {
  const forSale = count > 1 ? "to be paid for your sales" : count === 1 ? "to be paid for your sale" : "to be paid when you sell";
  const deadline = `Finish within ${PAYOUT_SETUP_DEADLINE_DAYS} days of a sale, or an order you haven't dispatched is cancelled and the buyer refunded.`;
  const when = waitingCents ? { cents: waitingCents, label: "waiting for you" } : undefined;
  if (account.kind === "paused") {
    return (
      <OrderNext label="Your listings are paused" when={when} actions={<SetupButton live label="Finish payout setup" />} note={`A sale passed ${PAYOUT_SETUP_DEADLINE_DAYS} days without payouts switched on, so your listings are paused and orders you hadn't dispatched were cancelled and refunded. Finish setup with Stripe and your listings come back on their own.`}>
        <strong>Finish payout setup</strong> to bring your listings back
      </OrderNext>
    );
  }
  if (account.kind === "checking") {
    return (
      <OrderNext
        label="Stripe is checking your details"
        when={when}
        // Known to need nothing: no button, there is nothing to do. Not yet
        // read: a way to look again.
        actions={account.requirementsDue === null ? <SetupButton label="Check payout setup" /> : undefined}
        note={`Stripe has your details and is verifying them. Your listings can go live and sell meanwhile; the money is paid out once Stripe switches payouts on. If that hasn't happened ${PAYOUT_SETUP_DEADLINE_DAYS} days after a sale, an order you haven't dispatched is cancelled and the buyer refunded, and your listings come down until it has.`}
      >
        <strong>Paid out</strong> once Stripe switches payouts on.
      </OrderNext>
    );
  }
  if (account.kind === "finish") {
    return (
      <OrderNext label="Payout setup isn't finished" when={when} actions={<SetupButton live label="Finish payout setup" />} note={`Stripe needs more from you before it can pay you. ${deadline}`}>
        <strong>Finish payout setup</strong> {forSale}
      </OrderNext>
    );
  }
  return (
    <OrderNext
      label="Payouts aren't set up"
      when={when}
      actions={<SetupButton live label="Set up payouts" />}
      note={`Selling needs somewhere for the money to go. Stripe verifies your details and holds your bank account — DRVN never sees either. Until you've sent Stripe your details, listings can't be published. ${deadline}`}
    >
      <strong>Set up payouts</strong> {forSale}
    </OrderNext>
  );
}

/** Every sale, the latest first: its state in a word and what decides it next. */
function Lines({
  ledger,
  account,
  timeZone,
  covers,
  transfers,
}: {
  ledger: SellerLedger;
  account: Account;
  timeZone: string;
  covers: Map<string, string>;
  transfers: ReadonlyMap<string, string> | null;
}) {
  const shown = ledger.lines.slice(0, SHOWN);
  return (
    <Block as="section" aria-labelledby="every-sale">
      <TileHead as="h2" label={<span id="every-sale">Every sale</span>} end={ledger.lines.length > SHOWN ? `latest ${SHOWN}` : undefined} />
      <RowList as="ul">
        {shown.map((line) => (
          <Line
            key={line.orderId}
            line={line}
            ledger={ledger}
            account={account}
            timeZone={timeZone}
            cover={covers.get(line.orderId)}
            transfer={transferWord(transfers, line.orderId)}
          />
        ))}
      </RowList>
    </Block>
  );
}

function Line({
  line,
  ledger,
  account,
  timeZone,
  cover,
  transfer,
}: {
  line: LedgerLine;
  ledger: SellerLedger;
  account: Account;
  timeZone: string;
  cover?: string;
  transfer: TransferWord;
}) {
  const waitingOn =
    account.kind === "checking"
      ? "paid out once Stripe switches payouts on"
      : account.kind === "setup" || account.kind === "finish" || account.kind === "paused"
        ? "paid out once payouts are set up"
        : null;
  const [chip, why]: [ReactNode, string | null] =
    line.state === "held"
      ? [<StatusChip key="c" tone="warn">On hold</StatusChip>, "the buyer opened a problem"]
      : line.state === "paid_out"
        ? [<StatusChip key="c" tone="ok">Paid out</StatusChip>, "sent to Stripe"]
        : line.state === "available"
          ? [
              transfer === "stuck" && !waitingOn ? (
                <StatusChip key="c" tone="warn">Held up</StatusChip>
              ) : (
                <StatusChip key="c" tone="ok">Cleared</StatusChip>
              ),
              waitingOn ??
                (transfer === "stuck"
                  ? "its transfer to Stripe is held up; DRVN is looking into it"
                  : transfer === "retrying"
                    ? "its transfer to Stripe will be tried again"
                    : account.kind === "unknown" || transfer !== "moving"
                      ? null
                      : "on its way to Stripe"),
            ]
          : [
              <StatusChip key="c" tone="info">Clearing</StatusChip>,
              waitingOn ?? (line.availableAt ? `clears ${dateSaid(line.availableAt, timeZone)}` : `clears ${payoutHoldPhrase(ledger.hold)} after it's delivered`),
            ];
  return (
    <ObjectRow
      as="li"
      media={{ src: cover, alt: line.title }}
      mediaHref={`/orders/${line.orderId}`}
      title={<Link href={`/orders/${line.orderId}`}>{line.title}</Link>}
      actions={<span className="font-medium tabular-nums">{formatPrice(line.payoutCents)}</span>}
      meta={
        <>
          <span className="flex flex-wrap items-center gap-x-3">
            {chip}
            {why && <span>{why}</span>}
          </span>
          <span className="block">{line.deliveredAt ? `Delivered ${dateSaid(line.deliveredAt, timeZone)}` : "Awaiting delivery"}</span>
          {line.refundedCents > 0 && (
            <span className="block">
              {formatPrice(line.refundedCents)} refunded to the buyer · −{formatPrice(line.refundShareCents)} from your share,{" "}
              {formatPrice(line.feeRefundShareCents)} from DRVN&apos;s fee
            </span>
          )}
          {line.carriedCents < 0 && (
            <span className="block">
              {formatPrice(-line.carriedCents)} of label costs {line.carrySettled ? "taken from a later payout" : "come off your next payout"}
            </span>
          )}
          {line.carriedInCents > 0 && <span className="block">−{formatPrice(line.carriedInCents)} kept back for earlier orders&apos; label costs</span>}
        </>
      }
    />
  );
}

/** What it all adds up to: every sale, not the page of lines. */
function Totals({ ledger }: { ledger: SellerLedger }) {
  return (
    <Block as="section" aria-labelledby="all-stands">
      <TileHead as="h2" label={<span id="all-stands">Where it all stands</span>} />
      <FactGrid
        figures
        label="Your totals"
        facts={[
          { label: "Clearing", value: formatPrice(ledger.clearingCents) },
          { label: "Cleared", value: formatPrice(ledger.availableCents) },
          { label: "On hold", value: formatPrice(ledger.heldCents) },
          { label: "Paid out", value: formatPrice(ledger.paidOutCents) },
        ]}
      />
      <Note className="mt-4">
        {ledger.truncated
          ? `Every sale not yet paid out, and your latest ${LEDGER_FETCH_CAP} paid; older ones keep their breakdown on each order.`
          : ledger.lines.length > SHOWN
            ? `Every sale you've made, not only the latest ${SHOWN}.`
            : "Every sale you've made."}{" "}
        On hold is a sale whose buyer opened a problem; it moves on when that is settled.
        {ledger.owedCents > 0 && <> {formatPrice(ledger.owedCents)} of label costs comes off your next payout.</>}
        {ledger.creditCents > 0 && <> A label refund of {formatPrice(ledger.creditCents)} goes to your Stripe balance within a day.</>}
        {!paymentsAreLive() && <> Test mode: no real money has moved.</>}
      </Note>
    </Block>
  );
}

/** The payout account, grey, beside the sales: its state and its one action. */
function AccountBlock({ account }: { account: Account }) {
  const [chip, words, action]: [ReactNode, string, ReactNode] =
    account.kind === "test"
      ? [
          <StatusChip key="c" tone="quiet">Test mode</StatusChip>,
          "Payments run through a test provider, so there's no payout account to connect and no money moves. Live payouts go through Stripe once payments are switched on.",
          null,
        ]
      : account.kind === "unknown"
        ? [
            <StatusChip key="c" tone="quiet">Not checked</StatusChip>,
            "We couldn't check your payout account just now. Nothing has changed with it.",
            <ButtonLink key="a" href="/payouts">Try again</ButtonLink>,
          ]
        : account.kind === "on" && account.requirementsDue
          ? [
              <StatusChip key="c" tone="warn">Stripe needs more</StatusChip>,
              "Payouts are on, and Stripe has asked for something more to keep them on.",
              <SetupButton key="a" live label="Finish payout setup" />,
            ]
          : [<StatusChip key="c" tone="ok">Payouts on</StatusChip>, "Stripe sends your cleared money to your bank on its own schedule.", <SetupButton key="a" label="Update payout details" />];
  return (
    <Block quiet as="section" aria-labelledby="payout-account">
      <TileHead as="h2" label={<span id="payout-account">Payout account</span>} />
      <div className="grid justify-items-start gap-3">
        {chip}
        <p className="text-ink-3">{words}</p>
        {action}
      </div>
    </Block>
  );
}
