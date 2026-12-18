import { randomUUID } from "node:crypto";

import Link from "next/link";
import { redirect } from "next/navigation";

import {
  Alert,
  Block,
  ButtonLink,
  FieldHint,
  Foot,
  Note,
  ObjectRow,
  PageFrame,
  PageHead,
  PaymentModeNotice,
  RowList,
  RowMeta,
  RowTitle,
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
  loadInFlightCheckout,
  loadOwnCheckoutHolds,
  type CartSummary,
  type CheckoutResume,
} from "@/lib/checkout-data";
import { readGuestOrders } from "@/lib/guest-checkout";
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
  searchParams: Promise<{ order?: string | string[]; resume?: string | string[] }>;
}) {
  const { order, resume: resumeNote } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Review findings 10 and 11: one checkout is chosen, and everything on the
  // page — its parts, totals, delivery details and key — is that checkout's.
  const selection = await selectCheckout(user?.id ?? null, order);
  if (selection.kind === "empty") redirect("/cart");
  if (selection.kind === "recovery-error") {
    return <RecoveryError retryHref={selection.retry ? checkoutHref(order) : null} />;
  }
  const { cart, key: idempotencyKey } = selection;
  const resume = selection.kind === "resume" ? selection.resume : null;
  const byOrderId = selection.kind === "resume" ? selection.orderId : undefined;

  // Guest checkout remains available outside the controlled-beta rollout.
  const savedCards = user ? await listSavedCards(user.id).catch(() => []) : [];

  return (
    <PageFrame width="wide" className="pb-10">
      <PageHead task>
        <SectionLabel>
          Secure checkout · {cart.lines.length} part{cart.lines.length === 1 ? "" : "s"}
        </SectionLabel>
        <Statement>Nearly yours.</Statement>
      </PageHead>

      {/* A restarted checkout reserved its parts but stopped before payment
          (e.g. its delivery plan couldn't be finished): this is that
          checkout, and continuing retries it. A fixed code, never query text. */}
      {byOrderId && resumeNote === "incomplete" && (
        <div className="mb-4">
          <Alert ico="!" role="alert" title="Your checkout restarted, but didn't reach payment">
            Its parts are held for you. Continue with these details to try again. Nothing was charged.
          </Alert>
        </div>
      )}

      <CheckoutTotalsProvider
        base={{ goodsCents: cart.goodsCents, flatShippingCents: cart.shippingCents, quotedLines: cart.drvnLines.length }}
      >
      <SplitView
        aside={
            <aside className="max-lg:hidden" aria-label="Order summary">
              <Block className="lg:sticky lg:top-20">
                {/* The total once, with its parts under it, then the lines. */}
                <CheckoutHeadline />
                <div className="mt-4">
                  <CheckoutTotalRows goodsCents={cart.goodsCents} />
                </div>
                {cart.sellerCount > 1 && (
                  <Note>
                    This basket covers {cart.sellerCount} sellers, so it becomes {cart.sellerCount}{" "}
                    separate orders — one payment.
                  </Note>
                )}
                <RowList className="mt-4">
                  {cart.lines.map((line) => (
                    <ObjectRow
                      key={line.id}
                      className="cartline"
                      media={{ src: line.coverUrl ?? undefined, alt: line.title }}
                      actions={<b>{formatPrice(line.priceCents)}</b>}
                    >
                      <span className="min-w-0">
                        <RowTitle as="span" className="cartline__name">{line.title}</RowTitle>
                        <RowMeta as="span" className="block">From {line.sellerName}</RowMeta>
                      </span>
                    </ObjectRow>
                  ))}
                </RowList>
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
                <RowList>
                  {cart.lines.map((line) => (
                    <ObjectRow key={line.id} actions={<b>{formatPrice(line.priceCents)}</b>}>
                      <span className="min-w-0">
                        <RowTitle as="span" className="block truncate">{line.title}</RowTitle>
                        <RowMeta as="span" className="block">From {line.sellerName}</RowMeta>
                      </span>
                    </ObjectRow>
                  ))}
                </RowList>
                <div className="mt-3">
                  <CheckoutTotalRows goodsCents={cart.goodsCents} />
                </div>
                {cart.sellerCount > 1 && (
                  <Note>
                    This basket covers {cart.sellerCount} sellers, so it becomes {cart.sellerCount}{" "}
                    separate orders — one payment.
                  </Note>
                )}
              </div>
            </details>
          </Block>

          <CheckoutSteps
            idempotencyKey={idempotencyKey}
            resume={resume}
            orderId={byOrderId}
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
  /** A member's live checkout: its own orders and its own details. */
  | { kind: "resume"; cart: CartSummary; key: string; resume: CheckoutResume; orderId?: string }
  /** A guest's live checkout, from this browser's signed receipt. */
  | { kind: "guest-resume"; cart: CartSummary; key: string }
  | { kind: "recovery-error"; retry: boolean }
  | { kind: "empty" };

/**
 * Which checkout this page is (review findings 10 and 11), in this order:
 *  1. `?order=` opens that checkout, verified as the member's and still
 *     live, or says it can't be reopened; signed out, it asks to sign in
 *     and comes back here. It never redirects anywhere else.
 *  2. Parts in the cart that can be bought now: a new checkout of exactly
 *     those, with a new key and none of an earlier checkout's details.
 *  3. The member's checkout this browser started (its remembered key).
 *  4. The member's newest held cart checkout, verified before redirecting
 *     to it, so the redirect can't come back here.
 *  5. A guest's checkout named by this browser's signed receipt.
 */
async function selectCheckout(userId: string | null, order: string | string[] | undefined): Promise<CheckoutSelection> {
  const rememberedKey = await readCheckoutKey();

  if (order !== undefined) {
    if (!isOrderId(order)) return { kind: "recovery-error", retry: false };
    // A Finish checkout link from Orders, opened once the session ended:
    // sign in, then come back to this same checkout.
    if (!userId) redirect(`/login?next=${encodeURIComponent(`/checkout?order=${order}`)}`);
    const lookup = await loadCheckoutResumeForOrder(userId, order);
    if (lookup.state !== "live") return { kind: "recovery-error", retry: lookup.state === "error" };
    const cart = await loadInFlightCheckout(userId, lookup.attempt.orderIds);
    if (!cart?.lines.length) return { kind: "recovery-error", retry: true };
    return { kind: "resume", cart, key: rememberedKey ?? randomUUID(), resume: lookup.attempt.resume, orderId: order };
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
      const cart = await loadInFlightCheckout(userId, remembered.attempt.orderIds);
      if (!cart?.lines.length) return { kind: "recovery-error", retry: true };
      return { kind: "resume", cart, key: rememberedKey, resume: remembered.attempt.resume };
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

  const receipt = await readGuestOrders();
  const cart = receipt.length ? await loadInFlightCheckout(null, receipt) : null;
  return cart?.lines.length ? { kind: "guest-resume", cart, key: rememberedKey ?? randomUUID() } : { kind: "empty" };
}

function checkoutHref(order: string | string[] | undefined): string {
  return typeof order === "string" && isOrderId(order) ? `/checkout?order=${order}` : "/checkout";
}

/** Review finding 11: said once, never a redirect back to itself. */
function RecoveryError({ retryHref }: { retryHref: string | null }) {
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
            <ButtonLink href="/orders?view=purchases" variant="live">
              Your orders
            </ButtonLink>
            {retryHref && (
              <ButtonLink href={retryHref} variant="ghost">
                Try again
              </ButtonLink>
            )}
            <ButtonLink href="/cart" variant="ghost">
              Back to cart
            </ButtonLink>
          </div>
        }
      >
        Check your orders before trying to pay again.
      </Alert>
    </PageFrame>
  );
}
