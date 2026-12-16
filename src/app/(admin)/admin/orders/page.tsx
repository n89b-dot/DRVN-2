
import { getOrderStatusCounts, ORDERS_PAGE_SIZE, searchOrders } from "@/lib/admin/queries";
import type { OrderStatus } from "@/lib/database.types";
import { formatPrice } from "@/lib/marketplace/taxonomy";
import { personLabel } from "@/lib/format";
import { StatusChip } from "@/components/commerce";

import { ConsoleEmpty } from "../_components/console-empty";
import { Pager } from "../_components/pager";
import {
  Button,
  DataTable,
  FilterCount,
  FilterGroup,
  FilterLink,
  HiddenField,
  PageHead,
  PlainInput,
  RowMeta,
  RowTitle,
  SearchField,
  TextLink,
} from "@/components/ui";

export const dynamic = "force-dynamic";

const STATUSES: OrderStatus[] = [
  "paid",
  "shipped",
  "delivered",
  "completed",
  "disputed",
  "refunded",
  "cancelled",
  "pending",
  "payment_failed",
];

/**
 * Order search: id or payment-intent prefix, or a party's username. GET form —
 * a filtered view should survive being a link.
 */
export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    status?: string;
    page?: string;
    from?: string;
    to?: string;
    min?: string;
    max?: string;
  }>;
}) {
  const { q, status, page: pageParam, from, to, min, max } = await searchParams;
  const activeStatus = STATUSES.includes(status as OrderStatus) ? (status as OrderStatus) : undefined;
  const page = Math.max(0, Number.parseInt(pageParam ?? "0", 10) || 0);
  const fromIso = from ? `${from}T00:00:00Z` : undefined;
  const toIso = to
    ? new Date(Date.parse(`${to}T00:00:00Z`) + 86_400_000).toISOString()
    : undefined;
  // Dollar inputs; blank or junk = unbounded.
  const parseAmount = (v?: string) => {
    const n = Number(v);
    return v && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : undefined;
  };
  const minCents = parseAmount(min);
  const maxCents = parseAmount(max);
  const [{ rows, hasMore }, counts] = await Promise.all([
    searchOrders({ query: q, status: activeStatus, page, from: fromIso, to: toIso, minCents, maxCents }),
    getOrderStatusCounts({ statuses: STATUSES, from: fromIso, to: toIso }),
  ]);
  const allCount = STATUSES.reduce((s, key) => s + (counts[key] ?? 0), 0);

  const dateParams = {
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    ...(minCents != null && min ? { min } : {}),
    ...(maxCents != null && max ? { max } : {}),
  };
  const pageLink = (target: number) =>
    `/admin/orders?${new URLSearchParams({
      ...(q ? { q } : {}),
      ...(activeStatus ? { status: activeStatus } : {}),
      ...dateParams,
      ...(target > 0 ? { page: String(target) } : {}),
    })}`;

  return (
    <>
      <PageHead
        reveal
        title="Orders"
        sub={<>Search by order id, payment reference (pi_…), or either party&apos;s username.</>}
      />

      <div className="mb-4 grid gap-3">
      {/* Keeps its submit: the date fields block implicit Enter submission. */}
      <form method="get" className="grid gap-2" role="search">
        <SearchField label="Search orders" defaultValue={q ?? ""} placeholder="Order id, pi_…, or username…" />
        {activeStatus && <HiddenField name="status" value={activeStatus} />}
        <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="admin-order-from" className="sr-only">
          From date
        </label>
        <PlainInput id="admin-order-from" type="date" name="from" defaultValue={from ?? ""} />
        <label htmlFor="admin-order-to" className="sr-only">
          To date
        </label>
        <PlainInput id="admin-order-to" type="date" name="to" defaultValue={to ?? ""} />
        <label htmlFor="admin-order-min" className="sr-only">
          Minimum total ($)
        </label>
        <PlainInput id="admin-order-min" type="number" inputMode="decimal" min={0} step="0.01" name="min" defaultValue={min ?? ""} placeholder="Min $" className="max-w-[10ch]" />
        <label htmlFor="admin-order-max" className="sr-only">
          Maximum total ($)
        </label>
        <PlainInput id="admin-order-max" type="number" inputMode="decimal" min={0} step="0.01" name="max" defaultValue={max ?? ""} placeholder="Max $" className="max-w-[10ch]" />
        <Button type="submit">
          Search
        </Button>
        </div>
      </form>

      <FilterGroup label="Status" ariaLabel="Filter by status">
        <FilterLink selected={!activeStatus} href={`/admin/orders?${new URLSearchParams({ ...(q ? { q } : {}), ...dateParams })}`}>
          All <FilterCount className="ml-1">{allCount}</FilterCount>
        </FilterLink>
        {STATUSES.map((s) => (
          <FilterLink selected={activeStatus === s} key={s} href={`/admin/orders?${new URLSearchParams({ ...(q ? { q } : {}), ...dateParams, status: s })}`}>
            {s.replace("_", " ")}
            {(counts[s] ?? 0) > 0 && <FilterCount className="ml-1">{counts[s]}</FilterCount>}
          </FilterLink>
        ))}
      </FilterGroup>
      </div>

      {rows.length ? (
        <>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <RowMeta className="!mb-0">
            Showing {page * ORDERS_PAGE_SIZE + 1}–{page * ORDERS_PAGE_SIZE + rows.length} · newest
            first
          </RowMeta>
          <TextLink href={`/admin/export?${new URLSearchParams({
              view: "orders",
              ...(q ? { q } : {}),
              ...(activeStatus ? { status: activeStatus } : {}),
              ...(fromIso ? { from: fromIso } : {}),
              ...(toIso ? { to: toIso } : {}),
              ...(minCents != null && min ? { min } : {}),
              ...(maxCents != null && max ? { max } : {}),
            })}`}>
            Export CSV ↓
          </TextLink>
        </div>
        <DataTable
          caption="Orders"
          captionHidden
          rows={rows}
          rowKey={(r) => r.id}
          columns={[
            {
              key: "order",
              head: "Order",
              cell: (r) => (
                <>
                  <RowTitle href={`/admin/orders/${r.id}`} className="block">
                    {r.title}
                  </RowTitle>
                  <RowMeta as="span">
                    {/* When the title is already the id fallback, repeating the
                        id below it says nothing — the date carries the line. */}
                    {r.title === `Order ${r.id.slice(0, 8)}`
                      ? new Date(r.createdAt).toLocaleDateString()
                      : `${r.id.slice(0, 8)} · ${new Date(r.createdAt).toLocaleDateString()}`}
                  </RowMeta>
                </>
              ),
            },
            { key: "buyer", head: "Buyer", cell: (r) => personLabel(r.buyer) },
            { key: "seller", head: "Seller", cell: (r) => personLabel(r.seller) },
            { key: "total", head: "Total", numeric: true, cell: (r) => formatPrice(r.totalCents) },
            {
              key: "money",
              head: "Money",
              // Plain words: where the money is is a fact, not a state to colour.
              cell: (r) =>
                r.refundedCents > 0
                  ? `Refunded ${formatPrice(r.refundedCents)}`
                  : r.transferred
                    ? "Paid out"
                    : // Only a paid order has money in DRVN's hands.
                      ["paid", "shipped", "delivered", "disputed"].includes(r.status)
                      ? "Held"
                      : "Not paid",
            },
            { key: "status", head: "Status", cell: (r) => <StatusChip status={r.status} /> },
          ]}
        />
        <Pager page={page} hasMore={hasMore} href={pageLink} />
        </>
      ) : (
        <ConsoleEmpty
          title="Nothing matches"
          body="Try a shorter prefix or a username."
          actionHref="/admin/orders"
          actionLabel="Clear the search"
        />
      )}
    </>
  );
}
