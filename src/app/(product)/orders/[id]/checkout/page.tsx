import { randomUUID } from "node:crypto";

import { dayTimeIn } from "@/lib/format";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { CheckoutSteps } from "@/app/(discover)/checkout/checkout-steps";
import { listSavedCards } from "@/lib/payments/customers";
import { Rv } from "@/components/livesheet";
import { OrderNext } from "@/components/commerce";
import {
  Block,
  ButtonLink,
  Foot,
  Note,
  ObjectRow,
  PageFrame,
  PageHead,
  RowList,
  RowMeta,
  RowTitle,
  SectionLabel,
  SplitView,
  Statement,
  SummaryLine,
  TileHead,
} from "@/components/ui";
import { completeReservedOrder } from "@/features/commerce/actions";
import { PRICE_ROUND_COLUMNS, agentPriceLine, type PriceRound } from "@/features/commerce/agent-price";
import { requiredRead } from "@/lib/supabase/required-read";
import { formatPrice } from "@/lib/payments/fee";
import { ORDER_PARTY_SELECT } from "@/lib/order-columns";
import { createClient } from "@/lib/supabase/server";
import { reportError } from "@/lib/monitoring";

import { readerTimeZone } from "@/lib/viewer-timezone-server";
import { holdLeft, reservationHoldEndsAt } from "./hold";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: `Complete order ${id.slice(0, 8)} - DRVN` };
}

/**
 * Checkout for an order that is already reserved.
 *
 * Accepting an offer used to charge the buyer on the seller's click, which
 * produced a paid order with no delivery address — unfulfillable, and billed
 * to someone who had never seen a total. Acceptance now holds the part
 * (listings.reserved_until) and sends the buyer here to supply an address
 * and confirm.
 */
export default async function CompleteOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/orders/${id}/checkout`)}`);

  const { data: order, error } = await supabase
    .from("orders")
    .select(ORDER_PARTY_SELECT)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    reportError("[checkout] failed to load order", { id, error });
    throw new Error("Could not load this order");
  }
  if (!order) notFound();

  // Only the buyer completes it; the seller has no checkout to run.
  if (order.buyer_id !== user.id) notFound();

  // Anything already settled belongs on the order page, not here.
  if (order.status !== "pending") redirect(`/orders/${id}`);

  const [{ data: items }, { data: seller }] = await Promise.all([
    supabase.from("order_items").select("*").eq("order_id", id),
    order.seller_id
      ? supabase
          .from("profiles")
          .select("display_name, username")
          .eq("id", order.seller_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const listingIds = (items ?? [])
    .map((i) => i.listing_id)
    .filter((x): x is string => Boolean(x));

  const [{ data: images }, { data: listings, error: listingsError }] = await Promise.all([
    listingIds.length
      ? supabase
          .from("listing_images")
          .select("listing_id, url, position")
          .in("listing_id", listingIds)
          .order("position")
      : Promise.resolve({ data: [] }),
    listingIds.length
      ? supabase.from("listings").select("id, allows_collection, reserved_until").in("id", listingIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const cover = new Map<string, string>();
  for (const img of images ?? []) {
    if (!cover.has(img.listing_id)) cover.set(img.listing_id, img.url);
  }

  // Collection is only offered when every line on the order allows it.
  const allowsCollection =
    (listings ?? []).length > 0 && (listings ?? []).every((l) => l.allows_collection);

  const sellerName =
    seller?.display_name ?? (seller?.username ? `@${seller.username}` : order.seller_label) ?? "the seller";

  // AG-4 (readiness 65): when an agent fixed the price being paid, the money
  // block and the review right before payment both say whose. From the origin offer's rounds — a read the line can't
  // stand in for, so a failed one throws rather than quietly saying nothing.
  const priceLine = order.origin_offer_id
    ? agentPriceLine(
        requiredRead(
          await supabase
            .from("offer_rounds")
            .select(PRICE_ROUND_COLUMNS)
            .eq("offer_id", order.origin_offer_id)
            .order("round_no"),
          "this order's negotiation",
        ) as PriceRound[],
      )
    : null;

  // N97: the hold's real end, as the database keeps it (the listing's
  // reserved_until, set at acceptance) — never guessed from the order's age.
  // A failed read of the listings knows nothing about the hold, so the page
  // claims no end time rather than none at all.
  const expiresSoon = listingsError ? null : reservationHoldEndsAt(listings ?? []);

  // `new Date()`, the purity lint's house pattern.
  const left = holdLeft(expiresSoon, new Date().getTime());
  // Past its end the database refuses the order (freeze_accepted_offer_checkout),
  // and within five minutes release_expired_reservations cancels it and puts
  // the part back on sale: say so, and offer no form.
  const ended = Boolean(expiresSoon && !left);
  const zone = await readerTimeZone();
  const ref = id.slice(0, 8).toUpperCase();
  const firstListing = listingIds[0];

  const partBlock = (
    <Block reveal>
      <TileHead label={(items ?? []).length > 1 ? "The parts" : "The part"} />
      <RowList>
        {(items ?? []).map((item) => (
          <ObjectRow
            key={item.id}
            media={{
              src: item.listing_id ? cover.get(item.listing_id) : undefined,
              alt: item.title ?? "Part",
            }}
            actions={<b>{formatPrice(item.price_cents)}</b>}
          >
            <span className="min-w-0">
              {item.listing_id ? (
                <RowTitle href={`/listings/${item.listing_id}`} className="cartline__name">
                  {item.title ?? "Part"}
                </RowTitle>
              ) : (
                <RowTitle as="span" className="cartline__name">
                  {item.title ?? "Part"}
                </RowTitle>
              )}
              <RowMeta as="span" className="block">From {sellerName}</RowMeta>
            </span>
          </ObjectRow>
        ))}
      </RowList>
    </Block>
  );

  if (ended && expiresSoon) {
    return (
      <PageFrame width="narrow" className="pb-10">
        <PageHead reveal task>
          <SectionLabel>Offer accepted · ref {ref}</SectionLabel>
          <Statement>
            <strong>The hold</strong> has ended.
          </Statement>
        </PageHead>

        <OrderNext
          className="mb-4"
          label={<SectionLabel>Hold ended</SectionLabel>}
          actions={firstListing ? <ButtonLink href={`/listings/${firstListing}`}>See the part</ButtonLink> : undefined}
          note={
            <>
              It ended <time dateTime={expiresSoon.toISOString()}>{dayTimeIn(expiresSoon, zone)}</time>.
            </>
          }
        >
          {/* Only what's known: the expiry worker may still find a payment
              that succeeded or is processing, and then the sale goes ahead. */}
          <strong>We&apos;re checking whether a payment went through.</strong> If none did, this order is cancelled and
          the part goes back on sale, at its price or for a new offer
        </OrderNext>

        {partBlock}

        <Foot left="DRVN — hold ended" right={<Link href="/orders">Your orders →</Link>} />
      </PageFrame>
    );
  }

  const money = (
    <Block stagger={2}>
      <TileHead label="The money" end={<SectionLabel>{order.currency}</SectionLabel>} />
      <div className="mt-2">
        <SummaryLine label="Agreed price" value={formatPrice(order.subtotal_cents)} />
        <SummaryLine
          label="Shipping"
          value={order.shipping_cents > 0 ? formatPrice(order.shipping_cents) : "Included"}
        />
        <SummaryLine total label="Total" value={formatPrice(order.total_cents)} />
      </div>
      {priceLine && <Note>{priceLine.text}</Note>}
    </Block>
  );

  return (
    <PageFrame width="wide" className="pb-10">
      <PageHead reveal task>
        <SectionLabel>Offer accepted · ref {ref}</SectionLabel>
        {/* As on checkout. */}
        <Statement>Nearly yours.</Statement>
      </PageHead>

      {/* What to do now and by when: the hold's time left, and the steps in
          the checkout block below, where they follow the step you are on. */}
      <OrderNext
        className="mb-4"
        label={<SectionLabel>Held for you</SectionLabel>}
        when={left ? { value: left.value, unit: left.unit, label: "left on the hold" } : undefined}
        note={
          <>
            Add a delivery address to complete the order.
            {listingsError && " We couldn't read when the hold ends."}
            {expiresSoon && (
              <>
                {" "}
                The hold releases{" "}
                <time dateTime={expiresSoon.toISOString()}>
                  {dayTimeIn(expiresSoon, zone)}
                </time>
                .
              </>
            )}
          </>
        }
      >
        <strong>{sellerName} accepted your offer,</strong> so the part is held for you
      </OrderNext>

      <SplitView
        as="section"
        className="items-start"
        // On a phone the money comes before the address form, so the total
        // is read before it is paid.
        aside={<aside className="max-lg:order-first" aria-label="The money">{money}</aside>}
      >
        <div className="grid gap-4">
          <Rv>
            <CheckoutSteps
              idempotencyKey={randomUUID()}
              allowsCollection={allowsCollection}
              total={formatPrice(order.total_cents)}
              // Collecting takes the flat shipping off (20261005110000), so
              // the totals come from checkoutTotals like cart checkout's.
              totalsBase={{ goodsCents: order.subtotal_cents, flatShippingCents: order.shipping_cents }}
              savedCards={await listSavedCards(user.id).catch(() => [])}
              action={completeReservedOrder}
              orderId={id}
              priceNote={priceLine?.text}
              fromCart={false}
            />
          </Rv>

          {partBlock}
        </div>
      </SplitView>

      <Foot
        left="DRVN — nothing is charged until you confirm"
        right={<Link href="/orders">Your orders →</Link>}
      />
    </PageFrame>
  );
}
