
import { QueueRow, StatusChip } from "@/components/commerce";
import {
  FilterGroup,
  FilterLink,
  HiddenField,
  Narrowing,
  PageHead,
  PageSub,
  RowList,
  RowMeta,
  SearchField,
  SheetTabs,
  Statement,
  TextLink,
} from "@/components/ui";
import { getDisputeHeadline, getDisputeQueue, DISPUTE_SLA_DAYS, DISPUTES_PAGE_SIZE, type DisputeQueueRow, type PartyRef } from "@/lib/admin/queries";
import type { DisputeCategory } from "@/lib/database.types";
import { gradeLabel } from "@/lib/marketplace/grading";
import { formatPrice } from "@/lib/marketplace/taxonomy";
import { personLabel } from "@/lib/format";

import { ConsoleEmpty } from "../_components/console-empty";
import { Pager } from "../_components/pager";

export const dynamic = "force-dynamic";

/** A party's name, linked to their admin page when the account is known. */
function Person({ party }: { party: PartyRef | null }) {
  return party?.id ? <TextLink href={`/admin/users/${party.id}`}>{personLabel(party)}</TextLink> : <>{personLabel(party)}</>;
}

const CATEGORY_LABEL: Record<string, string> = {
  item_not_received: "Not received",
  item_not_as_described: "Not as described",
  damaged_in_transit: "Damaged",
  wrong_item: "Wrong item",
  counterfeit: "Counterfeit",
  does_not_fit: "Doesn't fit",
  other: "Other",
};

/** Where a dispute stands: the row's one dot. */
function DisputeState({ row }: { row: DisputeQueueRow }) {
  if (row.overSla) return <StatusChip tone="danger">Over SLA</StatusChip>;
  // The buyer pressed "ask DRVN to step in" (or the day-4 cron flagged it) —
  // support owes this row a decision.
  if (row.escalated) return <StatusChip tone="warn">{row.buyerEscalated ? "Buyer escalated" : "Escalated"}</StatusChip>;
  // Money already left for the seller — a refund here means a clawback.
  if (row.transferred && !row.refundOfferCents) return <StatusChip tone="warn">Paid out</StatusChip>;
  if (row.refundOfferCents) return <StatusChip tone="info">Offer out</StatusChip>;
  return <StatusChip tone="warn">Funds held</StatusChip>;
}

function DisputeTable({
  rows,
  total,
  empty,
  page,
  hasMore,
  pagerHref,
}: {
  rows: DisputeQueueRow[];
  total: number;
  empty: string;
  page: number;
  hasMore: boolean;
  pagerHref: (page: number) => string;
}) {
  if (!rows.length) {
    return (
      <ConsoleEmpty
        className="mt-4"
        title={total > 0 ? "Nothing matches" : "Queue clear"}
        body={total > 0 ? `${total} in the queue without filters.` : empty}
        actionHref={total > 0 ? "/admin/disputes" : undefined}
        actionLabel="Clear the filters"
      />
    );
  }
  return (
    <>
      <RowMeta className="mt-3">
        Showing {page * DISPUTES_PAGE_SIZE + 1}–{page * DISPUTES_PAGE_SIZE + rows.length} of {total}
      </RowMeta>
      <Narrowing keep="admin-disputes">
        <RowList className="mt-2">
          {rows.map((r) => {
            const grade = r.purchasedGrade ? ` · bought as ${gradeLabel(r.purchasedGrade)}` : "";
            return (
              <QueueRow
                key={r.orderId}
                href={`/admin/orders/${r.orderId}`}
                title={r.title}
                // Id-fallback titles already carry the prefix — repeating it says nothing.
                reference={r.title !== `Order ${r.orderId.slice(0, 8)}` ? r.orderId.slice(0, 8) : undefined}
                // Each person opens their admin page; the title opens the order.
                who={
                  <>
                    <Person party={r.buyer} /> against <Person party={r.seller} /> · {CATEGORY_LABEL[r.category ?? "other"]}
                    {grade}
                  </>
                }
                titleOpens
                quote={r.reason}
                money={formatPrice(r.totalCents)}
                age={`${r.ageDays} ${r.ageDays === 1 ? "day" : "days"}`}
                state={<DisputeState row={r} />}
              />
            );
          })}
        </RowList>
      </Narrowing>
    <Pager page={page} hasMore={hasMore} href={pagerHref} prevLabel="← Back" nextLabel="More →" />
    </>
  );
}

/**
 * The dispute queue — oldest first, because the oldest one is the one
 * stranding someone's money. "Over SLA" marks silence past the escalation
 * window; those are the rows this console exists for.
 */
export default async function AdminDisputesPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; q?: string; category?: string; sla?: string; page?: string }>;
}) {
  const { view, q, category, sla, page: pageParam } = await searchParams;
  const overSlaOnly = sla === "over";
  const page = Math.max(0, Number.parseInt(pageParam ?? "0", 10) || 0);
  const activeCategory = Object.keys(CATEGORY_LABEL).includes(category ?? "")
    ? (category as DisputeCategory)
    : undefined;
  const filters = { query: q, category: activeCategory, overSlaOnly, page };
  const [open, resolved, headline] = await Promise.all([
    getDisputeQueue("open", filters),
    getDisputeQueue("resolved", filters),
    getDisputeHeadline(),
  ]);
  const { openDisputes, disputesOverSla, oldestDisputeDays } = headline;
  const pastSla = disputesOverSla === 0 ? "none" : disputesOverSla === 1 ? "one" : String(disputesOverSla);

  const pagerHref = (tab: "open" | "resolved") => (target: number) =>
    `/admin/disputes?${new URLSearchParams({
      ...(q ? { q } : {}),
      ...(activeCategory ? { category: activeCategory } : {}),
      ...(overSlaOnly ? { sla: "over" } : {}),
      ...(tab === "resolved" ? { view: "resolved" } : {}),
      ...(target > 0 ? { page: String(target) } : {}),
    })}`;

  const linkFor = (cat?: string, slaOverride?: boolean) =>
    `/admin/disputes?${new URLSearchParams({
      ...(q ? { q } : {}),
      ...(cat ? { category: cat } : {}),
      ...((slaOverride ?? overSlaOnly) ? { sla: "over" } : {}),
      ...(view === "resolved" ? { view } : {}),
    })}`;

  return (
    <>
      <PageHead
        reveal
        eyebrow="Disputes"
        figure={
          openDisputes > 0
            ? { value: oldestDisputeDays, unit: oldestDisputeDays === 1 ? "day" : "days", label: "the oldest has waited" }
            : undefined
        }
      >
        <Statement size="s">
          {openDisputes > 0 ? (
            <>
              <strong>{openDisputes} open,</strong> {pastSla} past the {DISPUTE_SLA_DAYS}-day SLA.
            </>
          ) : (
            <>
              <strong>Nothing</strong> is open.
            </>
          )}
        </Statement>
        <PageSub keep>
          Oldest first. Rows past {DISPUTE_SLA_DAYS} days of silence are flagged — open the order to force a refund or resolve for the seller.
        </PageSub>
      </PageHead>

      <div className="mb-4 grid gap-3">
        <form method="get" role="search">
          <SearchField label="Search disputes" defaultValue={q ?? ""} placeholder="Order id, part, buyer or seller…" />
          {activeCategory && <HiddenField name="category" value={activeCategory} />}
          {view === "resolved" && <HiddenField name="view" value="resolved" />}
        </form>

        <FilterGroup label="Category" ariaLabel="Filter by category">
          <FilterLink selected={!activeCategory} href={linkFor()}>
            All
          </FilterLink>
          {Object.entries(CATEGORY_LABEL).map(([key, label]) => (
            <FilterLink selected={activeCategory === key} key={key} href={linkFor(key)}>
              {label}
            </FilterLink>
          ))}
          <FilterLink selected={overSlaOnly} href={linkFor(activeCategory, !overSlaOnly)} title="Only disputes already past the escalation window">
            Over SLA
          </FilterLink>
          <TextLink href={`/admin/export?${new URLSearchParams({
              view: "disputes",
              scope: view === "resolved" ? "resolved" : "open",
              ...(q ? { q } : {}),
              ...(activeCategory ? { category: activeCategory } : {}),
            })}`} className="sm:ml-auto">
            Export CSV ↓
          </TextLink>
        </FilterGroup>
      </div>

      <SheetTabs
        label="Dispute queues"
        // resolveTab lives in a client module and can't be called here (Next 16).
        initialTab={view === "resolved" ? "resolved" : "open"}
        tabs={[
          {
            key: "open",
            label: "Open",
            panel: (
              <DisputeTable
                rows={open.rows}
                total={open.total}
                empty="No open disputes. The queue is clear."
                page={open.page}
                hasMore={open.hasMore}
                pagerHref={pagerHref("open")}
              />
            ),
          },
          {
            key: "resolved",
            label: "Resolved",
            panel: (
              <DisputeTable
                rows={resolved.rows}
                total={resolved.total}
                empty="Nothing resolved yet — history lands here."
                page={resolved.page}
                hasMore={resolved.hasMore}
                pagerHref={pagerHref("resolved")}
              />
            ),
          },
        ]}
      />
    </>
  );
}
