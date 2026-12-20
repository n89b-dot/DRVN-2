import { randomUUID } from "node:crypto";

import Link from "next/link";
import { redirect } from "next/navigation";

import {
  Alert,
  Block,
  ButtonLink,
  FieldHint,
  Foot,
  PageFrame,
  PageHead,
  PaymentModeNotice,
  SectionLabel,
  SplitView,
  Statement,
  TextLink,
} from "@/components/ui";
import {
  isOrderId,
  loadCartSummary,
  loadCheckoutResume,
  loadCheckoutResumeForOrder,
  loadGuestCheckoutForOrder,
  loadInFlightCheckout,
  loadOwnCheckoutHolds,
  type CartSummary,
  type CheckoutResume,
} from "@/lib/checkout-data";
import { readGuestReceipts } from "@/lib/guest-checkout";
import { reportError } from "@/lib/monitoring";
import { readCheckoutKey } from "@/lib/checkout-key";
import { listSavedCards } from "@/lib/payments/customers";
import { formatPrice } from "@/lib/payments/fee";
import { paymentsAreLive } from "@/lib/payments/provider";
import { createClient } from "@/lib/supabase/server";

import { CheckoutSteps } from "./checkout-steps";
import {
  CheckoutHeadline,
  CheckoutHeadlineLabel,
  CheckoutHeadlineTotal,
  CheckoutLines,
  CheckoutPartCount,
  CheckoutSellersNote,
  CheckoutTotalRows,
  CheckoutTotalsProvider,
} from "./checkout-totals-context";

export const metadata = { title: "Checkout - DRVN" };

/**
 * P21 — secure checkout, separate from the cart. Left: shipping → payment
 * steps. Right: the persistent order summary rail. Reference pass: lululemon
 * (stepper, collapsing steps) + Etsy (secure chrome, review-at-right).
 */
export default async function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{
    order?: string | string[];
    guestOrder?: string | string[];
    resume?: string | string[];
  }>;
}) {
  const { order, guestOrder, resume: resumeNote } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Review findings 10 and 11: one checkout is chosen, and everything on the
  // page — its parts, totals, delivery details and key — is that checkout's.
  const selection = await selectCheckout(user?.id ?? null, order, guestOrder);
  if (selection.kind === "empty") redirect("/cart");
  if (selection.kind === "recovery-error") {
    return <RecoveryError retryHref={selection.retry ? checkoutHref(order, guestOrder) : null} guest={!user} />;
  }
  const { cart, key: idempotencyKey } = selection;
  const held = selection.kind === "resume" ? selection : null;
  const resume = held?.resume ?? null;

  // Guest checkout remains available outside the controlled-beta rollout.
  const savedCards = user ? await listSavedCards(user.id).catch(() => []) : [];

  return (
    <PageFrame width="wide" className="pb-10">
      <CheckoutTotalsProvider cart={cart} orderIds={held?.orderIds}>
      <PageHead task>
        <SectionLabel>
          Secure checkout · <CheckoutPartCount />
        </SectionLabel>
        <Statement>Nearly yours.</Statement>
      </PageHead>

      {/* A checkout that reserved its parts but stopped before payment (e.g.
          its delivery plan couldn't be finished, or what it holds couldn't be
          read back): this is that checkout, and continuing retries it. A
          fixed code, never query text. */}
      {held?.linked && resumeNote === "incomplete" && (
        <div className="mb-4">
          <Alert ico="!" role="alert" title="Your checkout didn't reach payment">
            Its parts are held for you. Continue with these details to try again. Nothing was charged.
          </Alert>
        </div>
      )}

      <SplitView
        aside={
            <aside className="max-lg:hidden" aria-label="Order summary">
              <Block className="lg:sticky lg:top-20">
                {/* The total once, with its parts under it, then the lines. */}
                <CheckoutHeadline />
                <div className="mt-4">
                  <CheckoutTotalRows />
                </div>
                <CheckoutSellersNote />
                <CheckoutLines photos />
                <PaymentModeNotice live={paymentsAreLive()} />
                <FieldHint className="mt-3">
                  By placing this order you agree to DRVN&apos;s{" "}
                  <TextLink href="/terms">
                    Terms
                  </TextLink>{" "}
                  and{" "}
                  <TextLink href="/fees">
                    Fees
                  </TextLink>
                  .
                </FieldHint>
              </Block>
            </aside>
        }
      >
        <div>
          {/* Phone/tablet only. The desktop aside is a persistent companion to
              a form beside it; stacked, it becomes a second full order recital
              directly under CheckoutSteps' own "Review your order" block — the
              customer reads the same items and the same totals twice. So below
              `lg` the aside is dropped entirely and this takes its place: the
              total stays permanently on screen while shipping is entered, the
              full contents stay one tap away, and the authoritative final
              review remains the one inside CheckoutSteps at the payment step. */}
          <Block className="mb-4 lg:hidden">
            <details className="ordersum">
              <summary className="ordersum__line">
                <span className="min-w-0">
                  <SectionLabel className="block">
                    <CheckoutHeadlineLabel />
                  </SectionLabel>
                  <CheckoutHeadlineTotal className="ordersum__total" />
                </span>
                <span className="ordersum__meta">
                  <span className="ordersum__toggle">
                    <span className="ordersum__more">View order details</span>
                    <span className="ordersum__less">Hide order details</span>
                  </span>
                </span>
              </summary>
              <div className="ordersum__body">
                <CheckoutLines />
                <div className="mt-3">
                  <CheckoutTotalRows />
                </div>
                <CheckoutSellersNote />
              </div>
            </details>
          </Block>

          <CheckoutSteps
            idempotencyKey={idempotencyKey}
            resume={resume}
            orderId={held?.orderId}
            guestOrderId={held?.guestOrderId}
            orderIds={held?.orderIds}
            linked={held?.linked}
            needsEmail={!user}
            // A resumed checkout keeps the delivery it was started with; a
            // fresh one offers what its own parts allow (finding 10).
            allowsCollection={resume ? resume.shipping.isCollection : cart.allowsCollection}
            mixedFulfilment={cart.mixedFulfilment}
            items={cart.lines.map((line) => ({
              id: line.id,
              title: line.title,
              priceLabel: formatPrice(line.priceCents),
            }))}
            // The parts shown are the parts bought (finding 10).
            bindBasket
            subtotalLabel={formatPrice(cart.goodsCents)}
            total={formatPrice(cart.totalCents)}
            savedCards={savedCards}
            drvnListings={cart.drvnLines}
            totalsBase={{ goodsCents: cart.goodsCents, flatShippingCents: cart.shippingCents }}
          />

          {/* The payment-mode notice and the terms/fees line live in the aside
              on desktop. Dropping the aside on a phone must not drop them —
              they belong beside the act of paying, so on mobile they follow
              the journey instead of preceding it. */}
          <div className="mt-4 lg:hidden">
            <PaymentModeNotice live={paymentsAreLive()} />
            <FieldHint className="mt-3">
              By placing this order you agree to DRVN&apos;s{" "}
              <TextLink href="/terms">
                Terms
              </TextLink>{" "}
              and{" "}
              <TextLink href="/fees">
                Fees
              </TextLink>
              .
            </FieldHint>
          </div>
        </div>

      </SplitView>
      </CheckoutTotalsProvider>

      <Foot left="DRVN — nothing is charged until you confirm" right={<Link href="/cart">← Back to cart</Link>} />
    </PageFrame>
  );
}

type CheckoutSelection =
  /** The cart's own eligible parts, as a new checkout with a new key. */
  | { kind: "fresh"; cart: CartSummary; key: string }
  /** A live checkout: its own orders, all of them, and its own details. */
  | {
      kind: "resume";
      cart: CartSummary;
      key: string;
      resume: CheckoutResume;
      orderIds: string[];
      /** A member's, reopened by this order of it. */
      orderId?: string;
      /** A guest's, reopened by this order of it and this browser's receipt. */
      guestOrderId?: string;
      /** The address names this checkout, so it can't turn into another. */
      linked?: boolean;
    }
  | { kind: "recovery-error"; retry: boolean }
  | { kind: "empty" };

/**
 * Which checkout this page is (review findings 10 and 11), in this order:
 *  1. `?order=` opens that checkout, verified as the member's and still
 *     live, or says it can't be reopened; signed out, it asks to sign in
 *     and comes back here. `?guestOrder=` does the same for a guest, by this
 *     browser's receipt for it. Neither redirects to another checkout.
 *  2. Parts in the cart that can be bought now: a new checkout of exactly
 *     those, with a new key and none of an earlier checkout's details.
 *  3. The member's checkout this browser started (its remembered key).
 *  4. The member's newest held cart checkout, verified before redirecting
 *     to it, so the redirect can't come back here.
 *  5. A guest's newest live checkout that this browser has a receipt for.
 */
async function selectCheckout(
  userId: string | null,
  order: string | string[] | undefined,
  guestOrder: string | string[] | undefined
): Promise<CheckoutSelection> {
  const rememberedKey = await readCheckoutKey();

  if (order !== undefined) {
    if (!isOrderId(order)) return { kind: "recovery-error", retry: false };
    // A Finish checkout link from Orders, opened once the session ended:
    // sign in, then come back to this same checkout.
    if (!userId) redirect(`/login?next=${encodeURIComponent(`/checkout?order=${order}`)}`);
    const lookup = await loadCheckoutResumeForOrder(userId, order);
    if (lookup.state !== "live") return { kind: "recovery-error", retry: lookup.state === "error" };
    const { orderIds, listingIds, resume } = lookup.attempt;
    const cart = await loadInFlightCheckout(userId, orderIds, listingIds);
    if (!cart?.lines.length) return { kind: "recovery-error", retry: true };
    return { kind: "resume", cart, key: rememberedKey ?? randomUUID(), resume, orderIds, orderId: order, linked: true };
  }
  if (guestOrder !== undefined) {
    if (userId || !isOrderId(guestOrder)) return { kind: "recovery-error", retry: false };
    const selection = await guestCheckout(guestOrder);
    if (selection.kind === "ended" && selection.paid) redirect(`/order-placed?order=${guestOrder}`);
    if (selection.kind === "resume") return { ...selection, linked: true };
    return selection.kind === "recovery-error" ? selection : { kind: "recovery-error", retry: false };
  }

  let fresh: CartSummary;
  try {
    fresh = await loadCartSummary(userId);
  } catch (error) {
    reportError("[checkout] basket unreadable", { error });
    return { kind: "recovery-error", retry: true };
  }
  if (fresh.lines.length) return { kind: "fresh", cart: fresh, key: randomUUID() };

  if (userId) {
    // Submitting the shipping step reserves the basket, and a server action
    // re-renders the route it ran on: with nothing left to buy afresh, the
    // checkout being paid is drawn back from its own orders, so the buyer
    // stays on the Payment Element.
    const remembered = await loadCheckoutResume(userId, rememberedKey);
    if (remembered.state === "error") return { kind: "recovery-error", retry: true };
    if (remembered.state === "live" && rememberedKey) {
      const { orderIds, listingIds, resume } = remembered.attempt;
      const cart = await loadInFlightCheckout(userId, orderIds, listingIds);
      if (!cart?.lines.length) return { kind: "recovery-error", retry: true };
      return { kind: "resume", cart, key: rememberedKey, resume, orderIds };
    }
    // Walk-through issue 2: back from the payment step, or on another
    // device: carry on with the member's own held cart checkout, by its
    // order. Only one verified as live is redirected to.
    const holds = [...(await loadOwnCheckoutHolds(userId)).values()].filter((hold) => hold.kind === "cart");
    const tried = new Set<string>();
    for (const hold of holds) {
      if (tried.has(hold.orderId)) continue;
      tried.add(hold.orderId);
      const lookup = await loadCheckoutResumeForOrder(userId, hold.orderId);
      if (lookup.state === "live") redirect(hold.href);
      if (lookup.state === "error") return { kind: "recovery-error", retry: true };
    }
    return holds.length ? { kind: "recovery-error", retry: false } : { kind: "empty" };
  }

  // Newest first: the one just started, else an earlier one still held.
  for (const [orderId] of await readGuestReceipts()) {
    const selection = await guestCheckout(orderId);
    if (selection.kind !== "ended") return selection;
  }
  return { kind: "empty" };
}

/** The guest checkout holding `orderId`, whole and still live, or why not. */
async function guestCheckout(
  orderId: string
): Promise<Extract<CheckoutSelection, { kind: "resume" | "recovery-error" }> | { kind: "ended"; paid?: true }> {
  const lookup = await loadGuestCheckoutForOrder(orderId);
  if (lookup.state === "error") return { kind: "recovery-error", retry: true };
  if (lookup.state !== "live") return { kind: "ended", paid: lookup.state === "ended" ? lookup.paid : undefined };
  const { orderIds, listingIds, resume } = lookup.attempt;
  const cart = await loadInFlightCheckout(null, orderIds, listingIds);
  if (!cart?.lines.length) return { kind: "recovery-error", retry: true };
  return { kind: "resume", cart, key: randomUUID(), resume, orderIds, guestOrderId: orderId };
}

function checkoutHref(order: string | string[] | undefined, guestOrder: string | string[] | undefined): string {
  if (typeof order === "string" && isOrderId(order)) return `/checkout?order=${order}`;
  if (typeof guestOrder === "string" && isOrderId(guestOrder)) return `/checkout?guestOrder=${guestOrder}`;
  return "/checkout";
}

/** Review finding 11: said once, never a redirect back to itself. */
function RecoveryError({ retryHref, guest }: { retryHref: string | null; guest: boolean }) {
  return (
    <PageFrame className="pb-10">
      <PageHead task>
        <SectionLabel>Secure checkout</SectionLabel>
        <Statement>We couldn&apos;t reopen this checkout.</Statement>
      </PageHead>
      <Alert
        ico="!"
        role="alert"
        title="Nothing new was charged"
        after={
          <div className="mt-3 flex flex-wrap gap-3">
            {/* A guest has no orders page: their cart shows what is held. */}
            {!guest && (
              <ButtonLink href="/orders?view=purchases" variant="live">
                Your orders
              </ButtonLink>
            )}
            {retryHref && (
              <ButtonLink href={retryHref} variant={guest ? "live" : "ghost"}>
                Try again
              </ButtonLink>
            )}
            <ButtonLink href="/cart" variant={guest && !retryHref ? "live" : "ghost"}>
              Back to cart
            </ButtonLink>
          </div>
        }
      >
        {guest
          ? "Your cart shows any parts still held for you."
          : "Check your orders before trying to pay again."}
      </Alert>
    </PageFrame>
  );
}
