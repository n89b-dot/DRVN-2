import Link from "next/link";
import { redirect } from "next/navigation";
import { Fragment } from "react";

import {
  Alert,
  Block,
  ButtonLink,
  Deck,
  Foot,
  PageFrame,
  PageSub,
  RowList,
  SectionLabel,
  SellingNav,
  Statement,
  StatementBlock,
  TextLink,
  TileHead,
} from "@/components/ui";
import { ListingRow } from "@/components/commerce";
import { formatPrice } from "@/lib/payments/fee";
import { getSellerLedger } from "@/lib/payments/ledger";
import { getPayoutSetupState } from "@/lib/payments/connect";
import { PAYOUT_SETUP_DEADLINE_DAYS } from "@/lib/payments/payout-readiness";
import { liveViewTotal } from "@/lib/seller-page-reads";
import { loadAgentNeedsCount, loadOffersNeedingAttention } from "@/lib/shell-counts";
import { getPageClient, getViewer } from "@/lib/supabase/page-context";
import { reportError } from "@/lib/monitoring";
import { Countdown } from "@/components/livesheet";
import { agentTabOpen } from "@/lib/agent/beta";
import { OpenAgentButton } from "@/features/agent/open-agent-button";

import { liveLine, partsSaid, waitingOnYou } from "./statements";

export const metadata = { title: "Selling - DRVN" };

const money = (cents: number) => `$${(cents / 100).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

/**
 * The Selling overview — a seller's shop at a glance: what needs you first
 * (offers, questions, orders to dispatch), how the stock stands, and where
 * the money is. Tuner 6.3a: each figure is said as a sentence in a
 * StatementBlock ("**4 parts** for sale."), never a large number, and a new
 * seller's empty shop is said in words. Deliberately NOT a browse surface:
 * Marketplace is where people buy; this is where sellers operate.
 */
export default async function SellingPage() {
  const supabase = await getPageClient();
  const user = await getViewer();
  if (!user) redirect("/login");

  const [offersCount, tallyRes, questionsRes, toShipRes, ledgerRead, payoutSetup, soonestRes, viewTotal, recentRes, agentNeeds] = await Promise.all([
    loadOffersNeedingAttention(supabase, user.id),
    supabase.rpc("seller_register_tally", { p_seller: user.id }),
    supabase.rpc("seller_open_questions", { p_seller: user.id }),
    supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("seller_id", user.id)
      .eq("status", "paid"),
    getSellerLedger(supabase, user.id),
    getPayoutSetupState(user.id).catch(() => null),
    // H-6: the two figures that were only on Home. They ride in the same
    // round as everything else rather than waiting behind it.
    supabase
      .from("offers")
      .select("expires_at, listings!inner(seller_id)")
      .eq("listings.seller_id", user.id)
      .eq("status", "open")
      .not("expires_at", "is", null)
      .order("expires_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
    // Every live listing, not the first 1,000 (N718).
    liveViewTotal(supabase, user.id),
    // The parts themselves, so the hub isn't four numbers about stock the
    // seller never sees: the most recent working listings, cover first.
    supabase
      .from("listings")
      .select("id, title, price_cents, status, listing_images(url, position)")
      .eq("seller_id", user.id)
      .in("status", ["active", "draft", "paused", "reserved"])
      .order("created_at", { ascending: false })
      .limit(4),
    // The agent is opened from here and nowhere else in the navigation (PRD
    // 2026-12 AG-8). null while it is off for this member: no entry at all.
    agentTabOpen().then((open) => (open ? loadAgentNeedsCount(supabase, user.id) : null)),
  ]);

  // "Three offers waiting" is a number; "the oldest lapses in four hours" is
  // the reason to act on it.
  const soonestOffer = offersCount > 0 ? soonestRes.data : null;
  // Eyes on your parts: how many times the parts you have live were opened.
  if (viewTotal === null) reportError("[selling] live view total failed to load", {});
  const views = viewTotal ?? 0;
  if (tallyRes.error) reportError("[selling] seller_register_tally failed", tallyRes.error);
  const tally = Array.isArray(tallyRes.data) ? tallyRes.data[0] : tallyRes.data;
  const openQuestions = questionsRes.data ?? 0;
  const toShip = toShipRes.count ?? 0;
  const live = tally?.live_count ?? 0;
  const sold = tally?.sold_count ?? 0;
  const drafts = tally?.draft_count ?? 0;
  if (recentRes.error) reportError("[selling] recent listings failed", recentRes.error);
  const recent = (recentRes.data ?? []).map((l) => ({
    id: l.id,
    title: l.title,
    price: formatPrice(l.price_cents),
    status: l.status,
    cover:
      [...(l.listing_images ?? [])].sort((a, b) => a.position - b.position)[0]?.url ?? null,
  }));

  // R2-05: an unreadable ledger is unavailable, not $0.
  const ledger = ledgerRead.status === "ok" ? ledgerRead.ledger : null;
  const waitingCents = ledger ? ledger.heldCents + ledger.clearingCents + ledger.availableCents : 0;

  const waiting = waitingOnYou({ offers: offersCount, questions: openQuestions, toDispatch: toShip });

  return (
    <PageFrame>
      <SellingNav current="selling" offersCount={offersCount} />

      <header className="mb-6 grid gap-3 pt-4 md:mb-8">
        <SectionLabel as="p">Selling — your shop</SectionLabel>
        <Statement size="m">
          Run <strong>the stall.</strong>
        </Statement>
        <PageSub keep className="max-w-[640px]">
          What needs you first, how the stock stands, and where the money is.
        </PageSub>
        {/* New listing is not here: List a part is in the menu on every
            screen, and a second button to the same place repeats it. */}
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <ButtonLink href="/sell/import">Import a listing</ButtonLink>
          {agentNeeds !== null && <OpenAgentButton needs={agentNeeds} />}
        </div>
      </header>

      {/* Where payout setup stands (N244, 20261108100000): publishing
          needs it started, the money needs it finished, and 14 days after a
          sale an unfinished setup takes the listings down. */}
      {payoutSetup === "not_started" && (
        <Alert tone="live" title="Payouts aren't set up yet" className="mb-6">
          {waitingCents > 0
            ? `You have ${money(waitingCents)} from sales waiting, and new listings can't go live until `
            : "Publishing needs somewhere to send your money — "}
          <TextLink tone="inline" href="/payouts">
            {waitingCents > 0 ? "payouts are set up" : "set up payouts"}
          </TextLink>
          . Drafts still save.
        </Alert>
      )}
      {payoutSetup === "verifying" && (
        <Alert title="Stripe is checking your payout details" className="mb-6">
          You can list and sell meanwhile. Your sale money is paid out once Stripe switches payouts
          on. If it still hasn&apos;t {PAYOUT_SETUP_DEADLINE_DAYS} days after a sale, an order you
          haven&apos;t dispatched is cancelled and the buyer refunded, and your listings come down
          until it has.{" "}
          <TextLink tone="inline" href="/payouts">
            Check payouts
          </TextLink>
        </Alert>
      )}
      {payoutSetup === "restricted" && (
        <Alert tone="live" title="Your listings are off sale" className="mb-6">
          A sale passed {PAYOUT_SETUP_DEADLINE_DAYS} days without your payouts switched on, so your
          live listings were paused and any order you hadn&apos;t dispatched was cancelled and
          refunded.{" "}
          <TextLink tone="inline" href="/payouts">
            Finish payout setup
          </TextLink>{" "}
          and your listings come back on their own.
        </Alert>
      )}

      <Deck as="section" layout="statements" aria-label="Your shop at a glance" className="!pb-0 mb-6">
        <StatementBlock
          label="Needs you"
          panel
          line={
            waiting.length === 0 ? (
              "Offers, questions and orders to dispatch show up here."
            ) : soonestOffer?.expires_at ? (
              <>
                Oldest offer lapses in <Countdown expiresAt={soonestOffer.expires_at} />
              </>
            ) : null
          }
        >
          {waiting.length === 0 ? (
            <>
              <strong>Nothing</strong> is waiting on you.
            </>
          ) : (
            waiting.map((item, index) => (
              <Fragment key={item.href}>
                {index > 0 && ", "}
                <TextLink tone="inline" href={item.href}>
                  <strong>{item.count}</strong> {item.rest}
                </TextLink>
              </Fragment>
            ))
          )}
          {waiting.length > 0 && "."}
        </StatementBlock>
        <StatementBlock
          label="Live listings"
          line={liveLine(live, views, drafts)}
          link={{ href: "/listings", label: "Manage stock" }}
        >
          {live > 0 ? (
            <>
              <strong>{partsSaid(live)}</strong> for sale.
            </>
          ) : (
            <>
              <strong>Nothing</strong> for sale yet.
            </>
          )}
        </StatementBlock>
        {/* The fee is said here, once on the page. */}
        <StatementBlock
          label="Sold"
          line="Free to list, 10% when it sells."
          link={{ href: "/orders?view=sales", label: "See sales" }}
        >
          {sold > 0 ? (
            <>
              <strong>{partsSaid(sold)}</strong> sold.
            </>
          ) : (
            <>
              Your <strong>first sale</strong> shows up here.
            </>
          )}
        </StatementBlock>
        {/* Money is a figure that never grows into a count of parts, so it is
            the statement's black words. R2-05: unreadable is said, not $0. */}
        <StatementBlock
          label="Payouts"
          line={
            !ledger
              ? "Try again in a moment."
              : ledger.clearingCents > 0
                ? `${money(ledger.clearingCents)} clearing`
                : null
          }
          link={{ href: "/payouts", label: "Open Payouts" }}
        >
          {!ledger ? (
            <>
              Payouts <strong>couldn&apos;t load.</strong>
            </>
          ) : ledger.availableCents > 0 ? (
            <>
              <strong>{money(ledger.availableCents)}</strong> ready to pay out.
            </>
          ) : (
            <>
              <strong>Paid</strong> two days after delivery.
            </>
          )}
        </StatementBlock>
      </Deck>

      <Deck as="section" layout={recent.length > 0 ? "split" : "stack"}>
        {recent.length > 0 && (
          <Block>
            <TileHead
              label="Your parts"
              end={
                <TextLink href="/listings">
                  All listings →
                </TextLink>
              }
            />
            <RowList>
              {recent.map((listing) => (
                <ListingRow key={listing.id} listing={listing} />
              ))}
            </RowList>
          </Block>
        )}
        {/* The one other way to list: List it on a car's mod line (A-4). */}
        <StatementBlock
          line="Parts off a car in your garage carry the car with them: open the car's mods and use List it on the line."
          link={{ href: "/garage", label: "Open the Garage" }}
        >
          List <strong>from your garage.</strong>
        </StatementBlock>
      </Deck>

      <Foot left="DRVN — Selling" right={<Link href="/marketplace">Browse the marketplace →</Link>} />
    </PageFrame>
  );
}
