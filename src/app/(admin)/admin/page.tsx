
import { Rv } from "@/components/livesheet";
import { getOverview, DISPUTE_SLA_DAYS } from "@/lib/admin/queries";
import { formatPrice } from "@/lib/marketplace/taxonomy";
import { cx, formatMoneyCompact } from "@/lib/format";
import { Block, RowMeta, SectionLabel } from "@/components/ui";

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
    <Block href={href}>
      <SectionLabel>{label}</SectionLabel>
      <span className={cx("num-giant block", live && "text-live", blank && "num-giant--blank")}>
        {value}
      </span>
      {detail && <RowMeta as="span" className="mt-1 block">{detail}</RowMeta>}
      <span className="tile__go" aria-hidden="true">
        →
      </span>
    </Block>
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
      <Rv as="header" className="pagehead">
        <h1>Operations</h1>
        <p className="pagehead__sub">
          What needs intervention, oldest first. Every action taken here lands in the audit log.
        </p>
      </Rv>

      <section aria-label="Needs attention" className="deck deck--kpi mb-2">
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
      </section>

      <section aria-label="Last seven days" className="deck deck--kpi deck--kpi-5 mb-8">
        <Block>
          <SectionLabel>Orders · 7d</SectionLabel>
          <span className="num-giant block">{o.orders7d}</span>
          <Delta now={o.orders7d} prev={o.orders7dPrev} />
        </Block>
        <Block>
          <SectionLabel>GMV · 7d</SectionLabel>
          <span className="num-giant block" title={formatPrice(o.gmv7dCents)}>
            {formatMoneyCompact(o.gmv7dCents)}
          </span>
          <Delta now={o.gmv7dCents} prev={o.gmv7dPrevCents} money />
        </Block>
        <Block>
          <SectionLabel>Fees earned · 7d</SectionLabel>
          <span className="num-giant block" title={formatPrice(o.fees7dCents)}>
            {formatMoneyCompact(o.fees7dCents)}
          </span>
          <RowMeta as="span" className="mt-1 block">net of fee shares refunded</RowMeta>
          <Delta now={o.fees7dCents} prev={o.fees7dPrevCents} money />
        </Block>
        <Block>
          <SectionLabel>Refunded · 7d</SectionLabel>
          <span
            className={cx("num-giant block", o.refunds7dCents > 0 && "text-live")}
            title={formatPrice(o.refunds7dCents)}
          >
            {formatMoneyCompact(o.refunds7dCents)}
          </span>
          <Delta now={o.refunds7dCents} prev={o.refunds7dPrevCents} money badWhenUp />
        </Block>
        <Block>
          <SectionLabel>Moderation state</SectionLabel>
          <span className="num-giant block">{o.suspendedSellers + o.removedListings}</span>
          <RowMeta as="span" className="mt-1 block">
            {o.suspendedSellers} suspended · {o.removedListings} removed listings
          </RowMeta>
        </Block>
      </section>
    </>
  );
}
