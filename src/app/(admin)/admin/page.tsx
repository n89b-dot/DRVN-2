
import { getOverview, DISPUTE_SLA_DAYS } from "@/lib/admin/queries";
import { formatPrice } from "@/lib/marketplace/taxonomy";
import { formatMoneyCompact } from "@/lib/format";
import { Deck, MetricCard, PageHead, RowMeta } from "@/components/ui";

export const dynamic = "force-dynamic";

function Kpi({
  label,
  value,
  live,
  href,
  detail,
}: {
  label: string;
  value: string | number;
  live?: boolean;
  href: string;
  detail?: string;
}) {
  // A zero queue is good news — let the count recede while keeping its
  // explanatory text at the secondary-text contrast required for body copy.
  const blank = value === 0;
  return (
    <MetricCard href={href} label={label} value={value} valueLive={live} blank={blank}>
      {detail && <RowMeta as="span" className="mt-1 block">{detail}</RowMeta>}
    </MetricCard>
  );
}

function Delta({
  now,
  prev,
  money,
  badWhenUp,
}: {
  now: number;
  prev: number;
  /** Values are cents — format the difference as currency. */
  money?: boolean;
  badWhenUp?: boolean;
}) {
  const diff = now - prev;
  if (diff === 0) {
    return <RowMeta as="span" className="mt-1 block">level with the prior 7d</RowMeta>;
  }
  const up = diff > 0;
  const bad = badWhenUp ? up : !up;
  const magnitude = money ? formatMoneyCompact(Math.abs(diff)) : String(Math.abs(diff));
  return (
    <RowMeta
      as="span"
      tone={bad ? "attention" : undefined}
      className="mt-1 block"
      title={money ? `${diff > 0 ? "+" : "−"}${formatPrice(Math.abs(diff))} vs prior 7d` : undefined}
    >
      {up ? "↑" : "↓"} {up ? "+" : "−"}
      {magnitude} vs prior 7d
    </RowMeta>
  );
}

/**
 * The console's front door: what needs a human, ranked. Every tile is a jump
 * into the queue it counts — nothing here is decorative.
 */
export default async function AdminOverviewPage() {
  const o = await getOverview();

  return (
    <>
      <PageHead
        reveal
        title="Operations"
        sub="What needs intervention, oldest first. Every action taken here lands in the audit log."
      />

      <Deck as="section" layout="figures" aria-label="Needs attention" className="mb-2">
        <Kpi
          label="Open disputes"
          value={o.openDisputes}
          live={o.openDisputes > 0}
          href="/admin/disputes"
          detail={
            o.oldestDisputeDays != null ? `oldest ${o.oldestDisputeDays}d` : "queue is clear"
          }
        />
        <Kpi
          label={`Over SLA (${DISPUTE_SLA_DAYS}d)`}
          value={o.disputesOverSla}
          live={o.disputesOverSla > 0}
          href="/admin/disputes"
          detail="silence past the escalation window"
        />
        <Kpi
          label="Open reports"
          value={o.openReports}
          live={o.openReports > 0}
          href="/admin/reports"
          detail="user-flagged listings & sellers"
        />
        <Kpi
          label="Money needing a human"
          value={o.openRecoveries + o.stuckTransfers}
          live={o.openRecoveries + o.stuckTransfers > 0}
          href="/admin/payments"
          detail={`${o.openRecoveries} recoveries · ${o.stuckTransfers} stuck transfers`}
        />
      </Deck>

      <Deck as="section" layout="figures-five" aria-label="Last seven days" className="mb-8">
        <MetricCard label="Orders · 7d" value={o.orders7d}>
          <Delta now={o.orders7d} prev={o.orders7dPrev} />
        </MetricCard>
        <MetricCard label="GMV · 7d" value={formatMoneyCompact(o.gmv7dCents)} valueTitle={formatPrice(o.gmv7dCents)}>
          <Delta now={o.gmv7dCents} prev={o.gmv7dPrevCents} money />
        </MetricCard>
        <MetricCard label="Fees earned · 7d" value={formatMoneyCompact(o.fees7dCents)} valueTitle={formatPrice(o.fees7dCents)}>
          <RowMeta as="span" className="mt-1 block">net of fee shares refunded</RowMeta>
          <Delta now={o.fees7dCents} prev={o.fees7dPrevCents} money />
        </MetricCard>
        <MetricCard
          label="Refunded · 7d"
          value={formatMoneyCompact(o.refunds7dCents)}
          valueTitle={formatPrice(o.refunds7dCents)}
          valueLive={o.refunds7dCents > 0}
        >
          <Delta now={o.refunds7dCents} prev={o.refunds7dPrevCents} money badWhenUp />
        </MetricCard>
        <MetricCard label="Moderation state" value={o.suspendedSellers + o.removedListings}>
          <RowMeta as="span" className="mt-1 block">
            {o.suspendedSellers} suspended · {o.removedListings} removed listings
          </RowMeta>
        </MetricCard>
      </Deck>
    </>
  );
}
