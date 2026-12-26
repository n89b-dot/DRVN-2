import Link from "next/link";

import {
  Alert,
  Block,
  ButtonLink,
  Deck,
  EmptyState,
  FieldHint,
  Foot,
  MobileActionBar,
  Note,
  ObjectRow,
  PageFrame,
  PageHead,
  PaymentModeNotice,
  Readout,
  RowList,
  RowMeta,
  RowTitle,
  SectionLabel,
  SplitView,
  Statement,
  SummaryLine,
  TileHead,
} from "@/components/ui";
import { StatusChip, type StatusTone } from "@/components/commerce";
import { getCartIds } from "@/lib/cart";
import { loadOwnCheckoutHolds, type CheckoutHold } from "@/lib/checkout-data";
import { reservationHoldEndsAt, statusNow } from "@/lib/checkout-hold";
import { FINISH_CHECKOUT } from "@/lib/finish-checkout";
import { dayTimeIn } from "@/lib/format";
import { readerTimeZone } from "@/lib/viewer-timezone-server";
import { deliveryLabel } from "@/lib/marketplace/delivery";
import { formatPrice, platformFeeCents } from "@/lib/payments/fee";
import { sellersNotTakingPayment } from "@/lib/payments/connect";
import { paymentsAreLive } from "@/lib/payments/provider";
import { createClient } from "@/lib/supabase/server";

import { CartRemoveButton } from "@/features/commerce/cart-remove-button";
import { reportError } from "@/lib/monitoring";

import { cartErrorMessage } from "./cart-errors";

export const metadata = { title: "Cart - DRVN" };

/** Why a cart line other than "active" can't be bought right now. */
const UNAVAILABLE_REASONS: Record<string, string> = {
  reserved: "Someone else has this reserved",
  sold: "Already sold",
  paused: "Paused by the seller",
  archived: "No longer listed",
  removed: "Taken down",
  draft: "Not published yet",
};

/** The dot beside a reason: red for gone for good, amber for the buyer's
 *  own hold; the rest grey. The words stay in ink. */
const REASON_TONES: Record<string, StatusTone> = { sold: "danger" };

type InvalidLine = {
  id: string;
  title: string;
  reason: string;
  tone?: StatusTone;
};

/** OS-W17: a part the buyer's own unfinished checkout holds, and where that
 *  checkout is finished. Review finding 12: an accepted offer is its own
 *  agreement — finished on its own page, and only taken out of the cart here,
 *  never let go. */
type HeldLine = { id: string; title: string; hold: CheckoutHold; endsAt: Date | null };

export default async function CartPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const { error: errorCode } = await searchParams;
  // OS-W17 (N482): a checkout that sends the buyer back here says why.
  const checkoutError = cartErrorMessage(errorCode);
  const cartIds = await getCartIds();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // OS-W17 (N85): parts the buyer's own checkout is holding are theirs to
  // finish paying for, not "someone else's reservation".
  const ownHolds = await loadOwnCheckoutHolds(user?.id ?? null);
  // Walk-through issue 2: and they show here whether or not this cart still
  // lists them (back from the payment step, or another device), so the
  // buyer can finish or remove them. An accepted offer's order is finished
  // on its own page and was never in the cart.
  const heldByCartCheckout = [...ownHolds].filter(([, hold]) => hold.kind === "cart").map(([id]) => id);
  // Review finding 13: each order's own hold end (its earliest part's), as
  // the database keeps it. No readable end, no time promised.
  const holdEnds = new Map<string, Date | null>();
  for (const hold of ownHolds.values()) {
    if (holdEnds.has(hold.orderId)) continue;
    const parts = [...ownHolds.values()].filter((other) => other.orderId === hold.orderId);
    holdEnds.set(hold.orderId, reservationHoldEndsAt(parts.map((part) => ({ reserved_until: part.reservedUntil }))));
  }
  const zone = await readerTimeZone();
  const ids = [...new Set([...cartIds, ...heldByCartCheckout])];
  // OS-W31: checkout is open to everyone, guests included (their holds are
  // capped in the database, N89).
  const checkoutHref = "/checkout";
  const checkoutLabel = "Proceed to checkout";

  const { data: listings, error } = ids.length
    ? await supabase
        .from("listings")
        .select(
          "id, title, price_cents, shipping_cents, shipping_mode, allows_collection, currency, status, reserved_until, seller_id"
        )
        .in("id", ids)
    : { data: [], error: null };

  if (error) {
    reportError("[cart] failed to load listings", error);
  }

  const byId = new Map((listings ?? []).map((l) => [l.id, l]));

  // A listing removed from the cookie's ids never silently disappears —
  // every id is accounted for as either buyable, invalid-with-a-reason, or
  // (below) hard-deleted and no longer in the table at all.
  const invalid: InvalidLine[] = [];
  const held: HeldLine[] = [];
  const activeIds = new Set<string>();
  // Walk-through issue 1: a live part whose seller can't be paid yet can't
  // be bought, so it says so here rather than at the checkout form.
  const unpaidSellers = await sellersNotTakingPayment(
    (listings ?? [])
      .filter((l) => statusNow(l) === "active" && l.seller_id !== user?.id)
      .map((l) => l.seller_id)
  );

  for (const id of ids) {
    const listing = byId.get(id);
    const heldFor = ownHolds.get(id);
    // Checked first: a guest can't read a reserved listing at all, so their
    // own held part would otherwise read as deleted.
    if (heldFor && (!listing || listing.status === "reserved")) {
      held.push({
        id,
        title: heldFor.title ?? listing?.title ?? "A part in your checkout",
        hold: heldFor,
        endsAt: holdEnds.get(heldFor.orderId) ?? null,
      });
      continue;
    }
    if (!listing) {
      invalid.push({ id, title: "A listing that's since been deleted", reason: "Deleted" });
      continue;
    }
    if (user && listing.seller_id === user.id) {
      invalid.push({ id, title: listing.title, reason: "This is your own listing" });
      continue;
    }
    // Held by someone else's checkout past its time: for sale again.
    const status = statusNow(listing);
    if (status !== "active") {
      invalid.push({
        id,
        title: listing.title,
        reason: UNAVAILABLE_REASONS[status] ?? "No longer available",
        tone: REASON_TONES[status],
      });
      continue;
    }
    if (unpaidSellers.has(listing.seller_id)) {
      invalid.push({ id, title: listing.title, reason: "Can't be bought yet: the seller hasn't set up payouts" });
      continue;
    }
    activeIds.add(id);
  }

  const active = (listings ?? []).filter((l) => activeIds.has(l.id));
  // With nothing new to buy, where the summary's one "Finish checkout" goes:
  // a held cart checkout. Each held line also has its own.
  const finishCartHref = held.find((line) => line.hold.kind === "cart")?.hold.href ?? null;
  // `new Date()`, the purity lint's house pattern.
  const now = new Date().getTime();

  // Sellers are separate orders, so show the split *before* paying rather than
  // surprising the buyer with N orders afterwards.
  const sellerIds = [...new Set(active.map((l) => l.seller_id))];
  const { data: sellers } = sellerIds.length
    ? await supabase.from("profiles").select("id, display_name, username").in("id", sellerIds)
    : { data: [] };
  const sellerName = (id: string) => {
    const seller = sellers?.find((s) => s.id === id);
    return seller?.display_name ?? (seller?.username ? `@${seller.username}` : "Seller");
  };

  const goods = active.reduce((sum, l) => sum + l.price_cents, 0);
  const shipping = active.reduce((sum, l) => sum + (l.shipping_cents ?? 0), 0);
  // Fee basis is goods + buyer-paid shipping (0050) — the estimate must match
  // what purchase_begin will charge.
  const fee = platformFeeCents(goods + shipping);
  const total = goods + shipping;
  // DRVN Shipping is a carrier rate worked out at checkout from the address:
  // until then the figure is the parts and flat shipping, never the total.
  const quoted = active.some((l) => l.shipping_mode === "drvn");
  // With flat shipping in it as well, the figure includes that and only that
  // (round 9, finding 21).
  const totalLabel = quoted ? (shipping > 0 ? "Subtotal including known shipping" : "Before shipping") : "You pay";
  const shippingSaid = quoted
    ? shipping > 0
      ? `${formatPrice(shipping)} + calculated at checkout`
      : "Calculated at checkout"
    : shipping > 0
      ? formatPrice(shipping)
      : "Free";

  // Lines that can't be bought keep their photo too (faded), so a sold
  // part is still recognisable at a glance.
  const listingIds = [...active.map((l) => l.id), ...[...held, ...invalid].filter((l) => byId.has(l.id)).map((l) => l.id)];
  const { data: images } = listingIds.length
    ? await supabase
        .from("listing_images")
        .select("listing_id, url, position")
        .in("listing_id", listingIds)
        .order("position")
    : { data: [] };
  const cover = new Map<string, string>();
  for (const img of images ?? []) {
    if (!cover.has(img.listing_id)) cover.set(img.listing_id, img.url);
  }

  // Collection only shows as an option once you're actually checking out
  // (one is_collection flag covers the whole basket) — flag here so a mixed
  // basket doesn't lose the option without an explanation.
  const collectionCapable = active.filter((l) => l.allows_collection).length;
  const mixedFulfilment = collectionCapable > 0 && collectionCapable < active.length;

  return (
    <PageFrame width="wide" className="pb-10">
      <PageHead task>
        {/* No count with nothing to buy: "0 parts" over "Your cart is empty." said it twice. */}
        <SectionLabel>{active.length ? <>Cart · {active.length} part{active.length === 1 ? "" : "s"}</> : "Cart"}</SectionLabel>
        {ids.length === 0 ? (
          <Statement>Your cart is empty.</Statement>
        ) : (
          <Statement>
            <strong>Check it over</strong> before you pay.
          </Statement>
        )}
      </PageHead>

      {checkoutError && (
        <div className="mb-4">
          <Alert ico="!" role="alert" title={checkoutError.title}>
            {checkoutError.body}
          </Alert>
        </div>
      )}

      {ids.length === 0 ? (
        <div>
          <EmptyState
            plain
            action={
              <ButtonLink href="/marketplace" variant="live">
                Browse the marketplace
              </ButtonLink>
            }
          >
            Parts you add from the marketplace collect here until you check out.
          </EmptyState>
        </div>
      ) : (
        <SplitView
          as="section"
          // Stacked on a phone, the summary follows the last seller's block
          // at the same 16px as the blocks before it.
          className="items-start max-lg:gap-4"
          aside={
              <aside aria-label="Order summary">
              <Block className="lg:sticky lg:top-20">
                {/* The total, said once with its parts under it. Below
                    1024px the bar at the foot of the screen says it, beside
                    the page's one black button, so here it stands down. */}
                {active.length > 0 && (
                  <div className="mb-4 max-lg:hidden">
                    <SectionLabel className="block">{totalLabel}</SectionLabel>
                    <Readout cents={total} size="m" />
                  </div>
                )}
                <div>
                  <SummaryLine label="Parts" value={formatPrice(goods)} />
                  <SummaryLine label="Shipping" value={shippingSaid} />
                </div>
                <Note>
                  {quoted ? (
                    // The carrier rate isn't known yet, and the fee is on it too.
                    <>
                      DRVN&apos;s fee — 10% of the parts plus shipping, {formatPrice(fee)} so far, an estimate until the
                      carrier rate is known — comes out of the seller&apos;s payout, not your total.
                    </>
                  ) : (
                    <>
                      DRVN&apos;s fee — 10% of the parts plus shipping ({formatPrice(fee)}) — comes out of the
                      seller&apos;s payout, not your total.
                    </>
                  )}
                  {sellerIds.length > 1 && (
                    <>
                      {" "}
                      This basket covers {sellerIds.length} sellers, so it becomes{" "}
                      {sellerIds.length} separate orders.
                    </>
                  )}
                </Note>

                {active.length > 0 ? (
                  <ButtonLink href={checkoutHref} variant="live" className="mt-4 max-lg:hidden">
                    {checkoutLabel}
                  </ButtonLink>
                ) : finishCartHref ? (
                  <ButtonLink href={finishCartHref} variant="live" className="mt-4">
                    {FINISH_CHECKOUT}
                  </ButtonLink>
                ) : (
                  <FieldHint className="mt-4">Remove the unavailable lines above to check out.</FieldHint>
                )}
                <PaymentModeNotice live={paymentsAreLive()} />
              </Block>
              </aside>
          }
        >
          <Deck className="max-lg:pb-0">
          {/* Walk-through issue 2: a checkout the buyer started is its own
              thing, not part of this cart. Each held part is finished in its
              own checkout or let go; the cart's button checks out only the
              parts below. */}
          {held.length > 0 && (
            <Block>
              <TileHead label={held.some((line) => line.hold.kind === "offer") ? "Held for you" : "In your checkout"} />
              <RowList>
                {held.map((line) => (
                  <ObjectRow
                    key={line.id}
                    className="cartline"
                    media={{ src: cover.get(line.id) ?? undefined, alt: line.title }}
                  >
                    <span className="min-w-0">
                      <RowTitle as="span" className="cartline__name">{line.title}</RowTitle>
                      <span className="block">
                        <StatusChip tone="warn">
                          {line.hold.kind === "offer" ? "Your offer was accepted" : "Your checkout is holding this"}
                        </StatusChip>
                      </span>
                      {line.endsAt && (
                        <RowMeta as="span" className="block">
                          {line.endsAt.getTime() > now ? (
                            <>
                              Held until{" "}
                              <time dateTime={line.endsAt.toISOString()}>{dayTimeIn(line.endsAt, zone)}</time>
                            </>
                          ) : (
                            "We're checking this payment."
                          )}
                        </RowMeta>
                      )}
                      {line.hold.kind === "offer" && (
                        <RowMeta as="span" className="block">
                          Removing it from your cart keeps your accepted offer.
                        </RowMeta>
                      )}
                      <span className="cartline__remove">
                        <ButtonLink href={line.hold.href}>{FINISH_CHECKOUT}</ButtonLink>
                        {line.hold.kind === "offer" ? (
                          // Takes it out of this cart only: the accepted
                          // offer and its hold stay as they are.
                          <CartRemoveButton listingId={line.id} label="Remove from cart" />
                        ) : (
                          // Lets the whole checkout go (its payment cancelled
                          // first), so its parts are back on sale.
                          <CartRemoveButton listingId={line.id} label="Let it go" pendingLabel="Letting it go…" />
                        )}
                      </span>
                    </span>
                  </ObjectRow>
                ))}
              </RowList>
            </Block>
          )}

          {invalid.length > 0 && (
            <Block>
              <TileHead label={<>{invalid.length} part{invalid.length === 1 ? "" : "s"} can&apos;t be bought right now</>} />
              <RowList>
                {invalid.map((line) => (
                  <ObjectRow
                    key={line.id}
                    state="invalid"
                    className="cartline"
                    media={{ src: cover.get(line.id) ?? undefined, alt: line.title }}
                  >
                    {/* Laid out as a buyable line: the name on two lines, why
                        it can't be bought under it, then what to do. */}
                    <span className="min-w-0">
                      <RowTitle as="span" className="cartline__name">{line.title}</RowTitle>
                      <span className="block">
                        <StatusChip tone={line.tone ?? "quiet"}>{line.reason}</StatusChip>
                      </span>
                      <span className="cartline__remove">
                        <CartRemoveButton listingId={line.id} />
                      </span>
                    </span>
                  </ObjectRow>
                ))}
              </RowList>
            </Block>
          )}

          {mixedFulfilment && (
            <div>
              <Alert ico="⚠" title={<>Collection isn&apos;t offered for this basket</>}>
                Some parts here support collection and some don&apos;t — a basket can only check
                out one way. Buy the collection-only parts separately if you&apos;d rather pick
                them up.
              </Alert>
            </div>
          )}

          {/* This plate deliberately has no dashed mark. */}
          {active.length === 0 && invalid.length > 0 && held.length === 0 && (
            <EmptyState
              title="Nothing left to buy"
              action={
                <ButtonLink href="/marketplace" variant="ghost">
                  Browse the marketplace
                </ButtonLink>
              }
            >
              Remove the lines above, or add something else from the marketplace.
            </EmptyState>
          )}

          {sellerIds.map((sellerId) => {
            const lines = active.filter((l) => l.seller_id === sellerId);
            const sellerGoods = lines.reduce((sum, l) => sum + l.price_cents, 0);
            const sellerShipping = lines.reduce((sum, l) => sum + (l.shipping_cents ?? 0), 0);

            return (
              <Block key={sellerId}>
                <TileHead label={<>From {sellerName(sellerId)} · one order</>} />
                <RowList>
                  {lines.map((listing) => (
                    <ObjectRow
                      key={listing.id}
                      className="cartline"
                      media={{ src: cover.get(listing.id) ?? undefined, alt: listing.title }}
                      actions={<b>{formatPrice(listing.price_cents)}</b>}
                    >
                      {/* The name is what you're buying, so it gets two lines
                          rather than an ellipsis. The price stands at the
                          right, the shipping under the name, and Remove under
                          that rather than beside the title, where it cost the
                          name half the row on a phone. */}
                      <span className="min-w-0">
                        <RowTitle
                          href={`/listings/${listing.id}`}
                          className="cartline__name transition-colors"
                        >
                          {listing.title}
                        </RowTitle>
                        <RowMeta as="span" className="block">
                          {/* As the part page says it: DRVN Shipping is
                              worked out at checkout, never "Free". */}
                          {deliveryLabel({ shipping_mode: listing.shipping_mode, shipping_cents: listing.shipping_cents })}
                        </RowMeta>
                        <span className="cartline__remove">
                          <CartRemoveButton listingId={listing.id} />
                        </span>
                      </span>
                    </ObjectRow>
                  ))}
                </RowList>
                {/* A seller's own subtotal only adds anything with two parts or more. */}
                {lines.length > 1 && (
                  <Note>
                    Subtotal {formatPrice(sellerGoods)}
                    {lines.some((l) => l.shipping_mode === "drvn")
                      ? ` · shipping ${sellerShipping > 0 ? `${formatPrice(sellerShipping)} + ` : ""}calculated at checkout`
                      : sellerShipping > 0
                        ? ` · shipping ${formatPrice(sellerShipping)}`
                        : ""}
                  </Note>
                )}
              </Block>
            );
          })}

          </Deck>

        </SplitView>
      )}

      {/* Persistent phone/tablet checkout action. The summary above is the
          authoritative one and stays exactly as it is — but it lives at the
          bottom of a column that grows with every seller, unavailable line and
          fulfilment notice, so on a stacked layout the highest-value action on
          the page can sit several screens down. This is the PDP's own buybar
          recipe (fixed, safe-area padded, with matching body clearance so the
          last content stays reachable), widened to the 1024px breakpoint where
          the cart actually regains its side column. Rendered only when there
          is something buyable — an all-unavailable cart has no action to
          offer, and the in-page summary says so instead. */}
      {active.length > 0 && (
        <MobileActionBar label="Checkout" totalLabel={totalLabel} total={formatPrice(total)} wide>
          <ButtonLink href={checkoutHref} variant="live" className="min-w-0 flex-1">
            {checkoutLabel}
          </ButtonLink>
        </MobileActionBar>
      )}

      <Foot
        left="DRVN — nothing is charged until you confirm"
        right={<Link href="/orders">Your orders →</Link>}
      />
    </PageFrame>
  );
}
