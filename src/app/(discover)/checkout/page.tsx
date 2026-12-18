import { randomUUID } from "node:crypto";

import Link from "next/link";
import { redirect } from "next/navigation";

import { Rv } from "@/components/livesheet";
import {
  Alert,
  Block,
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
  loadCartSummary,
  loadCheckoutResume,
  loadCheckoutResumeForOrder,
  loadInFlightCheckout,
  loadOwnCheckoutHolds,
} from "@/lib/checkout-data";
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

  // OS-W17: "Finish checkout" on an order carries the order, so a signed-in
  // buyer can finish on a device that has neither this checkout's key nor
  // its cart. The order must be theirs and its cart checkout still live;
  // anything else falls back to this device's own checkout.
  const byOrder = await loadCheckoutResumeForOrder(user?.id ?? null, typeof order === "string" ? order : null);

  // Submitting the shipping step reserves every listing in the basket, and a
  // server action re-renders the route it ran on — so by the time this runs
  // again mid-payment the cart legitimately holds nothing `active`. Falling
  // back to the in-flight orders keeps the buyer on the Payment Element
  // instead of bouncing them to /cart with the charge already started.
  const cartSummary = byOrder
    ? null
    : await loadCartSummary().then((summary) => (summary.lines.length ? summary : null));

  // OS-W17 (N85): one key per checkout, not per render. A checkout that has
  // reserved the basket left its key in a cookie; rendering it back means a
  // reload resumes that attempt (and its payment) instead of starting a
  // second one that finds the buyer's own parts reserved. A member also gets
  // the details it was started with, so resuming is one press.
  const rememberedKey = await readCheckoutKey();
  const keyedResume = byOrder ? null : await loadCheckoutResume(user?.id ?? null, rememberedKey);

  // Walk-through issue 2: a member who went back from the payment step has
  // nothing new to buy, and their own checkout holds the parts. Unless this
  // browser can resume it by its key, it is opened by its order, so
  // Continue carries on with that checkout (and its payment) instead of a
  // fresh one their own hold refuses.
  if (user && !byOrder && !cartSummary && !keyedResume) {
    const held = [...(await loadOwnCheckoutHolds(user.id)).values()].find((href) => href.startsWith("/checkout?order="));
    if (held) redirect(held);
  }

  const cart = byOrder
    ? await loadInFlightCheckout(user?.id ?? null, byOrder.orderIds)
    : (cartSummary ?? (await loadInFlightCheckout(user?.id ?? null)));
  if (!cart?.lines.length) redirect("/cart");

  // Guest checkout remains available outside the controlled-beta rollout.
  const savedCards = user ? await listSavedCards(user.id).catch(() => []) : [];

  const idempotencyKey = rememberedKey ?? randomUUID();
  const resume = byOrder?.resume ?? keyedResume;

  return (
    <PageFrame width="wide" className="pb-10">
      <PageHead reveal task>
        <SectionLabel>
          Secure checkout · {cart.lines.length} part{cart.lines.length === 1 ? "" : "s"}
        </SectionLabel>
        <Statement>Nearly yours.</Statement>
      </PageHead>

      {/* A restarted checkout reserved its parts but stopped before payment
          (e.g. its delivery plan couldn't be finished): this is that
          checkout, and continuing retries it. A fixed code, never query text. */}
      {byOrder && resumeNote === "incomplete" && (
        <Rv className="mb-4">
          <Alert ico="!" role="alert" title="Your checkout restarted, but didn't reach payment">
            Its parts are held for you. Continue with these details to try again. Nothing was charged.
          </Alert>
        </Rv>
      )}

      <CheckoutTotalsProvider
        base={{ goodsCents: cart.goodsCents, flatShippingCents: cart.shippingCents, quotedLines: cart.drvnLines.length }}
      >
      <SplitView
        aside={
            <aside className="max-lg:hidden" aria-label="Order summary">
              <Block reveal className="lg:sticky lg:top-20">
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
          <Block reveal className="mb-4 lg:hidden">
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
            orderId={byOrder && typeof order === "string" ? order : undefined}
            needsEmail={!user}
            allowsCollection={cart.allowsCollection || Boolean(resume?.shipping.isCollection)}
            mixedFulfilment={cart.mixedFulfilment}
            items={cart.lines.map((line) => ({
              id: line.id,
              title: line.title,
              priceLabel: formatPrice(line.priceCents),
            }))}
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
