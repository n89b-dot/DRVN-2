"use client";

import { createContext, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from "react";

import type { CheckoutPayment } from "@/features/commerce/action-types";
import { checkoutTotals, type CheckoutTotals } from "@/features/commerce/checkout-totals";
import type { CartSummary } from "@/lib/checkout-data";
import { formatPrice } from "@/lib/payments/fee";
import { sameOrders } from "@/lib/same-orders";
import { Note, ObjectRow, Readout, RowList, RowMeta, RowTitle, SectionLabel, SummaryLine } from "@/components/ui";

/**
 * The checkout page's summaries (the heading's count, the desktop aside and
 * the phone's collapsed order) are rendered beside CheckoutSteps, not inside
 * it, so they couldn't see the address-based rate, the collect choice or the
 * payment the server created — and said "Free" while the form said otherwise
 * (RR-10). CheckoutSteps reports those facts here, and every summary draws
 * its parts and its numbers from the one basket decided below.
 */
export type CheckoutLive = {
  collection: boolean;
  selectedQuoteCents: number | null;
  /** Second review, finding 7: the basket as it can be bought now, once a
   *  part dropped out after the page loaded. */
  basket: CartSummary | null;
  /** The payment the server created for this checkout. */
  payment: CheckoutPayment | null;
};

const INITIAL: CheckoutLive = { collection: false, selectedQuoteCents: null, basket: null, payment: null };

type Shown = Pick<CartSummary, "lines" | "goodsCents" | "shippingCents" | "sellerCount" | "drvnLines">;

/** What a payment is for, from the orders it was made for. */
function paymentBasket({ breakdown, orderIds }: CheckoutPayment): Shown | null {
  if (!breakdown) return null;
  return {
    lines: breakdown.lines.map((line) => ({
      ...line, shippingCents: 0, sellerId: "", sellerName: "", coverUrl: null, allowsCollection: false,
    })),
    goodsCents: breakdown.goodsCents,
    shippingCents: breakdown.shippingCents,
    // One order per seller.
    sellerCount: orderIds.length,
    drvnLines: [],
  };
}

const Ctx = createContext<{ shown: Shown; totals: CheckoutTotals; report: (live: CheckoutLive) => void } | null>(null);

export function CheckoutTotalsProvider({
  cart,
  orderIds,
  children,
}: {
  /** The basket the page was drawn for. */
  cart: CartSummary;
  /** The orders that basket is, when it is already reserved. */
  orderIds?: string[];
  children: ReactNode;
}) {
  const [live, setLive] = useState<CheckoutLive>(INITIAL);
  const value = useMemo(() => {
    const { payment, basket, collection, selectedQuoteCents } = live;
    // Second review, finding 5: a payment is only ever described by its own
    // orders. Until the page is drawn for them, by what they reserved, never
    // by whatever the cart holds now.
    const shown: Shown = payment
      ? sameOrders(payment.orderIds, orderIds) ? cart : (paymentBasket(payment) ?? cart)
      : (basket ?? cart);
    return {
      shown,
      totals: checkoutTotals({
        goodsCents: shown.goodsCents,
        flatShippingCents: shown.shippingCents,
        quotedLines: shown.drvnLines.length,
        collection,
        selectedQuoteCents,
        admittedCents: payment?.amountCents ?? null,
        admittedGoodsCents: payment?.breakdown?.goodsCents ?? null,
      }),
      report: (next: CheckoutLive) =>
        setLive((prev) =>
          (Object.keys(next) as (keyof CheckoutLive)[]).every((key) => prev[key] === next[key]) ? prev : next
        ),
    };
  }, [cart, orderIds, live]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** CheckoutSteps calls this with what it knows; a no-op outside the page's
 *  provider (the single-order checkout has no separate summaries). Before
 *  paint, so a summary never shows another basket beside this one. */
export function useReportCheckoutTotals(live: CheckoutLive) {
  const report = useContext(Ctx)?.report;
  const { collection, selectedQuoteCents, basket, payment } = live;
  useLayoutEffect(() => {
    report?.({ collection, selectedQuoteCents, basket, payment });
  }, [report, collection, selectedQuoteCents, basket, payment]);
}

/** "2 parts", for the page's heading. */
export function CheckoutPartCount() {
  const count = useContext(Ctx)?.shown.lines.length ?? 0;
  return <>{count} part{count === 1 ? "" : "s"}</>;
}

/** The parts of the checkout. The desktop summary shows their photos. */
export function CheckoutLines({ photos = false }: { photos?: boolean }) {
  const lines = useContext(Ctx)?.shown.lines ?? [];
  return (
    <RowList className={photos ? "mt-4" : undefined}>
      {lines.map((line) => (
        <ObjectRow
          key={line.id}
          className={photos ? "cartline" : undefined}
          media={photos ? { src: line.coverUrl ?? undefined, alt: line.title } : undefined}
          actions={<b>{formatPrice(line.priceCents)}</b>}
        >
          <span className="min-w-0">
            <RowTitle as="span" className={photos ? "cartline__name" : "block truncate"}>{line.title}</RowTitle>
            {line.sellerName && <RowMeta as="span" className="block">From {line.sellerName}</RowMeta>}
          </span>
        </ObjectRow>
      ))}
    </RowList>
  );
}

/** Said when the basket becomes more than one order. */
export function CheckoutSellersNote() {
  const sellerCount = useContext(Ctx)?.shown.sellerCount ?? 0;
  if (sellerCount < 2) return null;
  return (
    <Note>
      This basket covers {sellerCount} sellers, so it becomes {sellerCount} separate orders — one payment.
    </Note>
  );
}

/** The headline amount in the phone's collapsed order summary. */
export function CheckoutHeadlineTotal({ className }: { className?: string }) {
  const totals = useContext(Ctx)?.totals;
  return <b className={className}>{totals?.total}</b>;
}

/** The total, said once at the top of the summary: "You pay" over the
 *  figure. Until the address's rates are in it says "So far", with what is
 *  still to come under the figure. */
export function CheckoutHeadline() {
  const totals = useContext(Ctx)?.totals;
  if (!totals) return null;
  return (
    <div>
      <SectionLabel className="block">{totals.complete ? "You pay" : "So far"}</SectionLabel>
      <Readout cents={totals.totalCents} size="m" />
      {!totals.complete && <RowMeta className="block">+ shipping from your address</RowMeta>}
    </div>
  );
}

/** Parts / Shipping: the lines under the total, which every summary shares. */
export function CheckoutTotalRows() {
  const ctx = useContext(Ctx);
  if (!ctx) return null;
  return (
    <>
      <SummaryLine label="Parts" value={formatPrice(ctx.shown.goodsCents)} />
      <SummaryLine label="Shipping" value={ctx.totals.shipping} />
    </>
  );
}

/** "You pay" or "So far", for the phone's collapsed summary. */
export function CheckoutHeadlineLabel() {
  const totals = useContext(Ctx)?.totals;
  return <>{totals?.complete === false ? "So far" : "You pay"}</>;
}
