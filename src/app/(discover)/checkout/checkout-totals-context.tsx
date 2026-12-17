"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { checkoutTotals, type CheckoutTotals } from "@/features/commerce/checkout-totals";
import { formatPrice } from "@/lib/payments/fee";
import { Readout, RowMeta, SectionLabel, SummaryLine } from "@/components/ui";

/**
 * The checkout page's summaries (the desktop aside and the phone's collapsed
 * order total) are rendered beside CheckoutSteps, not inside it, so they
 * couldn't see the address-based rate, the collect choice or the payment the
 * server created — and said "Free" while the form said otherwise (RR-10).
 * CheckoutSteps reports those three facts here; every summary derives its
 * numbers from the same `checkoutTotals` the steps use.
 */
type Base = { goodsCents: number; flatShippingCents: number; quotedLines: number };
export type CheckoutLiveTotals = {
  collection: boolean;
  selectedQuoteCents: number | null;
  admittedCents: number | null;
  /** OS-W17 (N485): the goods in the admitted payment, from the server. */
  admittedGoodsCents: number | null;
};

const INITIAL: CheckoutLiveTotals = {
  collection: false,
  selectedQuoteCents: null,
  admittedCents: null,
  admittedGoodsCents: null,
};

const Ctx = createContext<{
  totals: CheckoutTotals;
  /** The goods figure every "Parts" row shows: the admitted payment's once known. */
  goodsCents: number;
  report: (live: CheckoutLiveTotals) => void;
} | null>(null);

export function CheckoutTotalsProvider({ base, children }: { base: Base; children: ReactNode }) {
  const [live, setLive] = useState<CheckoutLiveTotals>(INITIAL);
  const value = useMemo(
    () => ({
      totals: checkoutTotals({ ...base, ...live }),
      goodsCents: live.admittedGoodsCents ?? base.goodsCents,
      report: (next: CheckoutLiveTotals) =>
        setLive((prev) =>
          prev.collection === next.collection &&
          prev.selectedQuoteCents === next.selectedQuoteCents &&
          prev.admittedCents === next.admittedCents &&
          prev.admittedGoodsCents === next.admittedGoodsCents
            ? prev
            : next
        ),
    }),
    [base, live]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** CheckoutSteps calls this with what it knows; a no-op outside the page's
 *  provider (the single-order checkout has no separate summaries). */
export function useReportCheckoutTotals(live: CheckoutLiveTotals) {
  const report = useContext(Ctx)?.report;
  const { collection, selectedQuoteCents, admittedCents, admittedGoodsCents } = live;
  useEffect(() => {
    report?.({ collection, selectedQuoteCents, admittedCents, admittedGoodsCents });
  }, [report, collection, selectedQuoteCents, admittedCents, admittedGoodsCents]);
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
export function CheckoutTotalRows({ goodsCents }: { goodsCents: number }) {
  const ctx = useContext(Ctx);
  if (!ctx) return null;
  const { totals } = ctx;
  return (
    <>
      <SummaryLine label="Parts" value={formatPrice(ctx.goodsCents ?? goodsCents)} />
      <SummaryLine label="Shipping" value={totals.shipping} />
    </>
  );
}

/** "You pay" or "So far", for the phone's collapsed summary. */
export function CheckoutHeadlineLabel() {
  const totals = useContext(Ctx)?.totals;
  return <>{totals?.complete === false ? "So far" : "You pay"}</>;
}
