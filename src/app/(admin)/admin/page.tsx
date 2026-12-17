
import { getOverview, DISPUTE_SLA_DAYS } from "@/lib/admin/queries";
import { formatPrice } from "@/lib/marketplace/taxonomy";
import { formatMoneyCompact } from "@/lib/format";
import { waitingAfterFirst, waitingPhrases } from "./waiting";
import { DataTable, Deck, MetricCard, PageHead, PageSub, RowMeta, Statement } from "@/components/ui";

export const dynamic = "force-dynamic";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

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
    return <RowMeta as="span">level with the prior 7d</RowMeta>;
  }
  const up = diff > 0;
  const bad = badWhenUp ? up : !up;
  const magnitude = money ? formatMoneyCompact(Math.abs(diff)) : String(Math.abs(diff));
  return (
    <RowMeta
      as="span"
      tone={bad ? "attention" : undefined}
      title={money ? `${diff > 0 ? "+" : "−"}${formatPrice(Math.abs(diff))} vs prior 7d` : undefined}
    >
      {up ? "↑" : "↓"} {up ? "+" : "−"}
      {magnitude} vs prior 7d
    </RowMeta>
  );
}

type Figure = { name: string; note?: string; now: number; prev: number; money?: boolean; badWhenUp?: boolean };

/**
 * The console's front door: what needs a person, said in one sentence, then
 * a tile for each queue (each a jump into it) and the last seven days beside
 * the seven before.
 */
export default async function AdminOverviewPage() {
  const o = await getOverview();
  // Everything Payments says is stuck, so the two never disagree.
  const money = o.openRecoveries + o.stuckTransfers + o.stuckCarryPayouts + o.failingRefunds;
  // Disputes, reports and the money needing a human, each left out at zero:
  // "Nothing is waiting." only when all three are.
  const waiting = waitingPhrases({ disputes: o.openDisputes, reports: o.openReports, payments: money });
  const figures: Figure[] = [
    { name: "Orders", now: o.orders7d, prev: o.orders7dPrev },
    { name: "GMV", now: o.gmv7dCents, prev: o.gmv7dPrevCents, money: true },
    { name: "Fees earned", note: "net of fee shares refunded", now: o.fees7dCents, prev: o.fees7dPrevCents, money: true },
    { name: "Refunded", now: o.refunds7dCents, prev: o.refunds7dPrevCents, money: true, badWhenUp: true },
  ];
  const said = (f: Figure, n: number) => (f.money ? formatMoneyCompact(n) : String(n));

  return (
    <>
      <PageHead reveal eyebrow="Operations">
        <Statement size="s">
          {waiting.length > 0 ? (
            <>
              <strong>{waiting[0]}</strong>
              {waitingAfterFirst(waiting)}{" "}
              {o.openDisputes + o.openReports + money === 1 ? "is" : "are"} waiting.
            </>
          ) : (
            <>
              <strong>Nothing</strong> is waiting.
            </>
          )}
        </Statement>
        <PageSub keep>What needs intervention, oldest first. Every action taken here lands in the audit log.</PageSub>
      </PageHead>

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
          href="/admin/disputes?sla=over"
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
          value={money}
          live={money > 0}
          href="/admin/payments"
          detail={
            money === 0
              ? "recoveries, stuck payouts and failed refunds"
              : [
                  o.openRecoveries ? plural(o.openRecoveries, "recovery", "recoveries") : null,
                  o.stuckTransfers ? `${plural(o.stuckTransfers, "payout", "payouts")} stuck` : null,
                  o.stuckCarryPayouts ? `${plural(o.stuckCarryPayouts, "credit payout", "credit payouts")} given up on` : null,
                  o.failingRefunds ? `${plural(o.failingRefunds, "refund", "refunds")} failed` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")
          }
        />
      </Deck>

      <DataTable
        caption="Last seven days"
        className="mt-6"
        rowKey={(f) => f.name}
        rows={figures}
        columns={[
          {
            key: "figure",
            head: "Figure",
            cell: (f) => (
              <>
                {f.name}
                {f.note && <span className="text-ink-3"> · {f.note}</span>}
              </>
            ),
          },
          {
            key: "now",
            head: "These 7 days",
            numeric: true,
            cell: (f) => <span title={f.money ? formatPrice(f.now) : undefined}>{said(f, f.now)}</span>,
          },
          {
            key: "prev",
            head: "The 7 before",
            numeric: true,
            cell: (f) => <span title={f.money ? formatPrice(f.prev) : undefined}>{said(f, f.prev)}</span>,
          },
          { key: "change", head: "Change", cell: (f) => <Delta now={f.now} prev={f.prev} money={f.money} badWhenUp={f.badWhenUp} /> },
        ]}
      />
      <RowMeta className="mt-3 mb-8">
        Now: {plural(o.suspendedSellers, "seller", "sellers")} suspended · {plural(o.removedListings, "listing", "listings")} removed.
      </RowMeta>
    </>
  );
}
