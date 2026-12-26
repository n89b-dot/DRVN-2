import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Fragment } from "react";

import {
  Alert,
  ButtonLink,
  Deck,
  Foot,
  PageFrame,
  PageSub,
  SectionLabel,
  SellingNav,
  Statement,
  StatementBlock,
  TextLink,
  TileHead,
} from "@/components/ui";
import { CarPill, ListingRow } from "@/components/commerce";
import { carFocal } from "@/lib/cars/focal";
import { orderCars, withMainCar } from "@/lib/cars/order";
import { deliveryLabel } from "@/lib/marketplace/delivery";
import { timeLeftSaid } from "@/lib/format";
import { getSellerLedger } from "@/lib/payments/ledger";
import { getPayoutSetupState } from "@/lib/payments/connect";
import { PAYOUT_SETUP_DEADLINE_DAYS } from "@/lib/payments/payout-readiness";
import { liveViewTotal } from "@/lib/seller-page-reads";
import { loadAgentNeedsCount, readOfferAttentionByRole } from "@/lib/shell-counts";
import { getPageClient, getViewer } from "@/lib/supabase/page-context";
import { reportError } from "@/lib/monitoring";
import { statusNow } from "@/lib/checkout-hold";
import { agentTabOpen } from "@/lib/agent/beta";
import { OpenAgentButton } from "@/features/agent/open-agent-button";
import { ListingMore } from "@/features/listings/listing-more";
import { sellerListingRows, unansweredCount } from "@/features/listings/seller-rows";
import { VIEWER_TZ_COOKIE, validTimeZone } from "@/lib/viewer-timezone";

import { liveLine, needsYou, stockSaid } from "./statements";

export const metadata = { title: "Selling - DRVN" };

/** List from your garage shows this many cars as shortcuts. */
const GARAGE_SHORTCUTS = 6;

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

  const [offersRead, tallyRes, questionsRes, toShipRes, ledgerRead, payoutSetup, soonestRes, viewTotal, recentRes, agentNeeds, carsRes, mainCarRes] = await Promise.all([
    readOfferAttentionByRole(supabase, user.id),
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
      // The soonest still ahead: one already past it waits on no one (review finding 16).
      .gt("expires_at", new Date().toISOString())
      .order("expires_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
    // Every live listing, not the first 1,000 (N718).
    liveViewTotal(supabase, user.id),
    // The parts themselves, so the hub isn't four numbers about stock the
    // seller never sees: the most recent working listings, cover first.
    supabase
      .from("listings")
      .select(
        // A part's car, and its questions and their answers, ride along
        // (six parts), so a row can name the car and say how many questions
        // wait, as My listings does, without a read of their own.
        "id, title, price_cents, status, reserved_until, view_count, updated_at, shipping_cents, shipping_mode, allows_collection, listing_images(url, position), listing_questions(id, parent_id), source_car:cars!listings_source_car_id_fkey(slug, owner_id, year, make, model)",
      )
      .eq("seller_id", user.id)
      .in("status", ["active", "draft", "paused", "reserved"])
      .order("created_at", { ascending: false })
      .limit(6),
    // The agent is opened from here and nowhere else in the navigation (PRD
    // 2026-12 AG-8). null while it is off for this member: no entry at all.
    agentTabOpen().then((open) => (open ? loadAgentNeedsCount(supabase, user.id) : null)),
    // The member's cars, for List from your garage: each one a way to its
    // mods. The main car, then the newest (P-5); review finding 19.
    supabase
      .from("cars")
      .select("id, owner_id, year, make, model, cover_image_url, cover_focal_x, cover_focal_y, created_at")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(GARAGE_SHORTCUTS),
    // The main car rides along on its own, so it leads even when it is
    // older than the newest few read above (RR-12).
    supabase
      .from("profiles")
      .select(
        "main_car_id, main_car:cars!profiles_main_car_id_fkey(id, owner_id, year, make, model, cover_image_url, cover_focal_x, cover_focal_y, created_at)",
      )
      .eq("id", user.id)
      .maybeSingle(),
  ]);

  // A read that failed is reported and said as couldn't load, never as an
  // empty shop (R2-05, as Payouts does): null below means "not read".
  // "Three offers waiting" is a number; "the oldest lapses in four hours" is
  // the reason to act on it.
  const soonestOffer = offersRead.received ? soonestRes.data : null;
  // In words, drawn on the server: no ticking clock with seconds in a
  // sentence, and nothing to fill in once the page has loaded.
  const lapsesIn = soonestOffer?.expires_at ? timeLeftSaid(soonestOffer.expires_at) : null;
  // Eyes on your parts: how many times the parts you have live were opened.
  if (viewTotal === null) reportError("[selling] live view total failed to load", {});
  if (tallyRes.error) reportError("[selling] seller_register_tally failed", tallyRes.error);
  const tallyFailed = Boolean(tallyRes.error);
  const tally = tallyFailed ? null : Array.isArray(tallyRes.data) ? tallyRes.data[0] : tallyRes.data;
  if (questionsRes.error) reportError("[selling] seller_open_questions failed", questionsRes.error);
  const openQuestions = questionsRes.error ? null : (questionsRes.data ?? 0);
  if (toShipRes.error) reportError("[selling] orders to dispatch failed", toShipRes.error);
  const toShip = toShipRes.error ? null : (toShipRes.count ?? 0);
  // For sale: live parts and live parts under offer (the register counts
  // those apart, as "under offer"; they are still for sale).
  const live = (tally?.live_count ?? 0) + (tally?.offer_count ?? 0);
  const drafts = tally?.draft_count ?? 0;
  const stock = stockSaid(tallyFailed ? null : { live, sold: tally?.sold_count ?? 0 });
  if (recentRes.error) reportError("[selling] recent listings failed", recentRes.error);
  // Your parts are My listings' rows: the same offers, facts and actions
  // behind each, read the one way (sellerListingRows).
  const nowMs = new Date().getTime();
  const timeZone = validTimeZone((await cookies()).get(VIEWER_TZ_COOKIE)?.value) ?? "UTC";
  const recent = await sellerListingRows(
    supabase,
    user.id,
    (recentRes.data ?? []).map((l) => {
      const car = Array.isArray(l.source_car) ? l.source_car[0] : l.source_car;
      return {
        id: l.id,
        title: l.title,
        cover_url: [...(l.listing_images ?? [])].sort((a, b) => a.position - b.position)[0]?.url ?? null,
        status: statusNow(l),
        price_cents: l.price_cents,
        view_count: l.view_count,
        top_offer_cents: null,
        unanswered_questions: unansweredCount(l.listing_questions ?? []),
        updated_at: l.updated_at,
        source_car_id: null,
        // Named as "your" car only when it is: the member's own.
        source_car: car && car.owner_id === user.id ? car : null,
        delivery: deliveryLabel(l),
      };
    }),
    nowMs,
    "selling",
  );

  // A failed read leaves the block its words and its link, with no pills.
  if (carsRes.error) reportError("[selling] cars failed to load", carsRes.error);
  if (mainCarRes.error) reportError("[selling] main car failed to load", mainCarRes.error);
  const mainCar = mainCarRes.data
    ? Array.isArray(mainCarRes.data.main_car)
      ? mainCarRes.data.main_car[0]
      : mainCarRes.data.main_car
    : null;
  const cars = carsRes.error
    ? []
    : orderCars(withMainCar(carsRes.data ?? [], mainCar, user.id), mainCarRes.data?.main_car_id).slice(0, GARAGE_SHORTCUTS);

  // R2-05: an unreadable ledger is unavailable, not $0.
  const ledger = ledgerRead.status === "ok" ? ledgerRead.ledger : null;
  const waitingCents = ledger ? ledger.heldCents + ledger.clearingCents + ledger.availableCents : 0;

  const needs = needsYou({ offers: offersRead.received, counters: offersRead.made, questions: openQuestions, toDispatch: toShip });

  return (
    <PageFrame>
      <SellingNav current="selling" />

      {/* The buttons sit under the sentence on a phone; from 901px at the
          right, level with the line under it, as drawn. */}
      <header className="mb-6 grid gap-x-6 gap-y-3 pt-4 md:mb-8 min-[901px]:grid-cols-[minmax(0,1fr)_auto] min-[901px]:items-end">
        <div className="grid min-w-0 gap-3">
          <SectionLabel as="p">Selling — your shop</SectionLabel>
          <Statement size="m">
            Run <strong>the stall.</strong>
          </Statement>
          <PageSub keep className="max-w-[640px]">
            What needs you first, how the stock stands, and where the money is.
          </PageSub>
        </div>
        {/* New listing is not here: List a part is in the menu on every
            screen, and a second button to the same place repeats it. */}
        <div className="mt-1 flex flex-wrap items-center gap-3 min-[901px]:mt-0">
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
            needs.state === "nothing" ? (
              "Offers, questions and orders to dispatch show up here."
            ) : needs.state === "unchecked" ? (
              (needs.clear ?? "Try again in a moment.")
            ) : needs.unchecked ? (
              `Couldn't check ${needs.unchecked}: try again in a moment.`
            ) : lapsesIn ? (
              `Answer these first: the oldest offer lapses in ${lapsesIn}.`
            ) : (
              `Answer these first: ${offersRead.made ? "people" : "buyers"} are waiting on them.`
            )
          }
        >
          {needs.state === "nothing" ? (
            <>
              <strong>Nothing</strong> is waiting on you.
            </>
          ) : needs.state === "unchecked" ? (
            <>
              Couldn&apos;t check <strong>{needs.unchecked}.</strong>
            </>
          ) : (
            // Review finding 20: each thing waiting is its own way in — the
            // whole phrase, count included, links to where it is answered.
            <>
              {needs.items.map((item, index) => (
                <Fragment key={item.href}>
                  {index > 0 && ", "}
                  <TextLink tone="inline" href={item.href}>
                    <strong>{item.count}</strong> {item.rest}
                  </TextLink>
                </Fragment>
              ))}
              .
            </>
          )}
        </StatementBlock>
        <StatementBlock
          label="Live listings"
          line={tallyFailed ? "Try again in a moment." : liveLine(live, viewTotal, drafts)}
          link={{ href: "/listings", label: "Manage stock" }}
        >
          {stock.live.kind === "failed" ? (
            <>
              Listings <strong>couldn&apos;t load.</strong>
            </>
          ) : stock.live.kind === "some" ? (
            <>
              <strong>{stock.live.said}</strong> for sale.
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
          {stock.sold.kind === "failed" ? (
            <>
              Sales <strong>couldn&apos;t load.</strong>
            </>
          ) : stock.sold.kind === "some" ? (
            <>
              <strong>{stock.sold.said}</strong> sold.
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

      {/* Your parts, the full width of the page: the title on the page
          itself, then each part a white row of its own. The row is the one
          My listings draws (ListingRow): the same words, the same tap and
          the same actions for a state. */}
      {recent.length > 0 && (
        <section className="mb-3 mt-10">
          <TileHead
            as="h2"
            label="Your parts"
            end={<TextLink href="/listings">All listings →</TextLink>}
          />
          <ul className="grid gap-2">
            {recent.map((row) => (
              <ListingRow
                key={row.id}
                as="li"
                row={row}
                now={nowMs}
                timeZone={timeZone}
                more={<ListingMore id={row.id} title={row.title} status={row.status} hasOffers={row.hasOffers} version={row.version} />}
              />
            ))}
          </ul>
        </section>
      )}

      {/* The one other way to list: List it on a car's mod line (A-4). One
          short row under the parts. */}
      <StatementBlock
        row
        line="Parts off a car in your garage carry the car with them: open the car's mods and use List it on the line."
        more={
          cars.length > 0
            ? cars.map((car) => (
                <CarPill
                  key={car.id}
                  href={`/garage?car=${encodeURIComponent(car.id)}&view=mods`}
                  car={{ year: car.year, make: car.make, model: car.model, cover: car.cover_image_url, focal: carFocal(car) }}
                />
              ))
            : undefined
        }
        link={{ href: "/garage", label: "Open the Garage" }}
      >
        List <strong>from your garage.</strong>
      </StatementBlock>

      <Foot left="DRVN — Selling" right={<Link href="/marketplace">Browse the marketplace →</Link>} />
    </PageFrame>
  );
}
