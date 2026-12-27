import Link from "next/link";
import { redirect } from "next/navigation";
import { Fragment } from "react";

import {
  Alert,
  AttentionText,
  Block,
  ButtonLink,
  CurrentFilter,
  EmptyState,
  FactText,
  FilterGroup,
  FilterLink,
  Foot,
  Narrowing,
  ObjectRow,
  PageFrame,
  PageHead,
  PageSub,
  Pagination,
  RowList,
  RowMeta,
  RowTitle,
  Said,
  SellingNav,
  Statement,
  TextLink,
  TileHead,
} from "@/components/ui";
import { finishCheckoutHref } from "@/lib/finish-checkout";
import { formatPrice } from "@/lib/marketplace/taxonomy";
import { getPageClient, getViewer } from "@/lib/supabase/page-context";

import { StatusChip, statusWord } from "@/components/commerce";
import { cx, dayIn } from "@/lib/format";
import { readerTimeZone } from "@/lib/viewer-timezone-server";
import {
  GROUP_LABELS,
  isLate,
  isRawStatus,
  isStateGroup,
  nextAction,
  nextActionIsYours,
  STATE_GROUPS,
} from "./next-action";
import { ReceivedButton } from "./[id]/fulfilment";
import { orderHref } from "./list-link";
import { reportError } from "@/lib/monitoring";
import { adjustmentsByOrder } from "@/lib/payments/adjustments";
import { orderCarry, readSellerCarry } from "@/lib/payments/carry";
import { sellerProceeds } from "@/lib/payments/proceeds";
import { ORDER_PARTY_SELECT } from "@/lib/order-columns";
import { lateCaptureState } from "@/lib/payments/order-refund-state";

export const metadata = { title: "Orders - DRVN" };

const PAGE_SIZE = 25;

function withParams(
  base: string,
  params: Record<string, string | undefined>,
  overrides: Record<string, string | undefined>,
) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...params, ...overrides })) {
    if (value) search.set(key, value);
  }
  const query = search.toString();
  return query ? `${base}?${query}` : base;
}

type StatusFilterable<Q> = { not(column: "status", operator: "in", value: string): Q; or(filters: string): Q };

/** A checkout that ended before anyone paid: payment_failed (walked away
 *  from, or ended before payment), or cancelled because checkout ran out of
 *  time (0012's sweep). */
const ENDED_UNPAID_CANCEL = 'status.neq.cancelled,cancel_reason.is.null,cancel_reason.neq."checkout not completed in time"';

/** Drops checkouts that were never paid for: still at the payment step, or
 *  ended unpaid. */
function hideUnpaidCheckouts<Q extends StatusFilterable<Q>>(query: Q): Q {
  return query.not("status", "in", "(pending,requires_action,payment_failed)").or(ENDED_UNPAID_CANCEL);
}

/** Walk-through issue 3: a buyer's checkout that ended unpaid isn't a
 *  purchase. One still waiting for payment stays, to finish. Review finding
 *  3: one whose payment arrived after it ended is kept, so the buyer can see
 *  that payment being returned (orders.refund_cause, recorded by DRVN). */
function hideEndedCheckouts<Q extends StatusFilterable<Q>>(query: Q): Q {
  return query
    .or("status.neq.payment_failed,refund_cause.eq.late_capture")
    .or(`${ENDED_UNPAID_CANCEL},refund_cause.eq.late_capture`);
}

/** Milestone dates shown per row — every one that's actually set. There is
 *  no separate "paid at" column on orders (only the status transition), so
 *  "Placed" doubles as the paid milestone once the order is past pending. */
function milestones(zone: string | null, order: {
  status: string;
  created_at: string;
  shipped_at: string | null;
  delivered_at: string | null;
  completed_at: string | null;
}) {
  const fmt = (iso: string) => dayIn(iso, zone);
  const stamps: { label: string; date: string }[] = [
    { label: "Placed", date: fmt(order.created_at) },
  ];
  if (order.shipped_at)
    stamps.push({ label: "Shipped", date: fmt(order.shipped_at) });
  if (order.delivered_at)
    stamps.push({ label: "Delivered", date: fmt(order.delivered_at) });
  if (order.completed_at)
    stamps.push({ label: "Completed", date: fmt(order.completed_at) });
  return stamps;
}

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{
    view?: string;
    page?: string;
    placed?: string;
    processing?: string;
    skipped?: string;
    offer?: string;
    state?: string;
    status?: string;
  }>;
}) {
  const {
    view: viewParam,
    page: pageParam,
    placed,
    processing,
    skipped,
    offer: legacyOfferId,
    state: stateParam,
    status: statusParam,
  } = await searchParams;

  // Legacy deep link — anchors (`#offer-<id>`) can't be read server-side at
  // all, so only a query-param form of the old link can be redirected here.
  // The anchor-emitting link builders had to be fixed at the source instead.
  if (legacyOfferId) redirect(`/offers/${legacyOfferId}`);

  const state = isStateGroup(stateParam) ? stateParam : undefined;
  // A raw status is the operational escape hatch and wins over the group.
  const rawStatus = isRawStatus(statusParam) ? statusParam : undefined;
  const page = Math.max(1, Number(pageParam) || 1);
  const from = (page - 1) * PAGE_SIZE;

  const supabase = await getPageClient();
  const zone = await readerTimeZone();
  const user = await getViewer();
  if (!user) redirect("/login");

  // With no view asked for, Orders opens on the side the member's newest
  // order is on (walk-through issue 4: a member who also sells paid for a
  // part and found only old sales here), and on Purchases straight after a
  // checkout. A checkout that ended unpaid doesn't count. With no orders
  // yet, a member who lists parts opens on Sales (Orders sits in the
  // Selling family) and anyone else on Purchases. An explicit ?view= always
  // wins, and both chips carry one.
  let view: "sales" | "purchases";
  if (viewParam === "sales" || viewParam === "purchases") view = viewParam;
  else if (placed || processing) view = "purchases";
  else {
    const newest = (column: "buyer_id" | "seller_id") => {
      const mine = supabase.from("orders").select("created_at").eq(column, user.id).order("created_at", { ascending: false }).limit(1);
      // The same purchases the list shows; a sale is any order not ended unpaid.
      return (column === "buyer_id" ? hideEndedCheckouts(mine) : mine.not("status", "in", "(payment_failed)"))
        .then(({ data }) => (data?.[0]?.created_at as string | undefined) ?? null);
    };
    const [bought, sold] = await Promise.all([newest("buyer_id"), newest("seller_id")]);
    if (bought || sold) view = bought && (!sold || bought >= sold) ? "purchases" : "sales";
    else {
      const { count: listingCount } = await supabase
        .from("listings")
        .select("id", { count: "exact", head: true })
        .eq("seller_id", user.id)
        .limit(1);
      view = (listingCount ?? 0) > 0 ? "sales" : "purchases";
    }
  }

  const roleColumn = view === "purchases" ? "buyer_id" : "seller_id";

  // Line items ride along on each order via a join, and the two badge counts
  // don't depend on the page rows at all — so the whole first read is one
  // parallel round instead of orders → items → counts in series.
  let ordersQuery = supabase
    .from("orders")
    // Counterparty names, listing titles and each item's frozen photo ride
    // along as embeds — they were a second, dependent round.
    .select(
      // The parties' columns only: members read a buyer's delivery details
      // through order_delivery_details, never as columns (round 9, finding 7).
      `${ORDER_PARTY_SELECT}, buyer:profiles!orders_buyer_id_fkey(id, display_name, username), seller:profiles!orders_seller_id_fkey(id, display_name, username), order_items(*, listings(id, title), order_item_snapshot_images(url, position))` as const,
      { count: "exact" }
    )
    .eq(roleColumn, user.id);
  if (rawStatus) ordersQuery = ordersQuery.eq("status", rawStatus);
  else if (state)
    ordersQuery = ordersQuery.in("status", [...STATE_GROUPS[state]]);
  // A checkout that was never paid for isn't a sale: anyone who reaches the
  // payment step reserves the part, and walking away used to leave the
  // seller a "Waiting on the buyer to pay" order. Sellers see paid orders;
  // an explicit ?status= still shows everything (the operational escape hatch).
  if (view === "sales" && !rawStatus) ordersQuery = hideUnpaidCheckouts(ordersQuery);
  if (view === "purchases" && !rawStatus) ordersQuery = hideEndedCheckouts(ordersQuery);

  const [
    { data: orders, count, error: ordersError },
    { count: needsDispatchCount },
    { count: viewTotal },
  ] = await Promise.all([
    ordersQuery
      .order("created_at", { ascending: false })
      .order("position", { referencedTable: "order_items.order_item_snapshot_images" })
      .range(from, from + PAGE_SIZE - 1),
    supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("seller_id", user.id)
      .eq("status", "paid"),
    // Everything in this view, unfiltered: with none at all, the state
    // filters have nothing to refine and stay off the page.
    (() => {
      const all = supabase
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq(roleColumn, user.id);
      return view === "sales" ? hideUnpaidCheckouts(all) : hideEndedCheckouts(all);
    })(),
  ]);

  if (ordersError) reportError("[orders] failed to load orders", ordersError);
  // Computed here, not in JSX — `new Date()`, the purity lint's house pattern.
  const nowMs = new Date().getTime();

  const rows = orders ?? [];
  const isSale = view === "sales";
  // R2-04: a sale's payout is the same projection the order page and the
  // Payouts ledger use — refunds take back their share and label costs come
  // off. One batched read for the page; null (unreadable) shows the payout
  // as unavailable rather than higher than it is (R2-05). The same goes for
  // label costs carried to or from another payout (20261005110100).
  const [adjustments, carry] = isSale
    ? await Promise.all([
        adjustmentsByOrder(supabase, rows.map((o) => o.id)),
        readSellerCarry(supabase, user.id),
      ])
    : [new Map<string, number>(), null];
  const items = rows.flatMap((o) => o.order_items ?? []);

  // The embedded rows, keyed the way the row renderer looks them up.
  const people = rows.flatMap((o) => [o.buyer, o.seller]).filter((p): p is NonNullable<typeof p> => Boolean(p));
  const listingTitles = items.flatMap((i) => (i.listings ? [i.listings] : []));
  // The part's photo as it was bought (0049's frozen gallery) — a seller
  // picking the right part off the shelf goes by the picture.
  const coverByItem = new Map<string, string>();
  for (const item of items) {
    const first = item.order_item_snapshot_images?.[0];
    if (first) coverByItem.set(item.id, first.url);
  }

  const name = (pid: string | null, fallback?: string | null) => {
    if (!pid) return fallback ?? "DRVN member";
    if (pid === user.id) return "You";
    const p = (people ?? []).find((x) => x.id === pid);
    return (
      p?.display_name ??
      (p?.username ? `@${p.username}` : (fallback ?? "DRVN member"))
    );
  };
  const listingTitle = (lid: string | null) =>
    (listingTitles ?? []).find((l) => l.id === lid)?.title ?? "Listing";

  const total = count ?? 0;
  const hasMore = from + PAGE_SIZE < total;
  const firstOnPage = total === 0 ? 0 : from + 1;
  const lastOnPage = from + rows.length;
  const params = {
    view,
    page: pageParam,
    state: stateParam,
    status: statusParam,
  };

  const payoutLabel = (order: (typeof rows)[number]) => {
    if (["cancelled", "payment_failed"].includes(order.status)) return "No payout";
    if (!adjustments || !carry) return "Payout unavailable";
    const carried = orderCarry(carry, order.id);
    // What this order's payout pays: never below zero — labels it can't
    // cover are owed separately and come off the next payout.
    const { payoutCents } = sellerProceeds({
      totalCents: order.total_cents,
      feeCents: order.platform_fee_cents,
      refundedCents: order.refunded_cents ?? 0,
      adjustmentsCents: adjustments.get(order.id) ?? 0,
      carriedCents: carried.carriedCents,
      carriedInCents: carried.carriedInCents,
    });
    return `${formatPrice(payoutCents)} payout`;
  };

  const OrderRow = ({ order }: { order: (typeof rows)[number] }) => {
    const action = nextAction(order, isSale, nowMs);
    // The one milestone worth a list row: the latest thing that happened.
    // The full stamp history belongs on the order, not on every line here.
    const stamps = milestones(zone, order);
    const latest = stamps[stamps.length - 1];

    const lines = (items ?? []).filter((i) => i.order_id === order.id);
    const lead = lines[0];
    const leadTitle = lead ? (lead.title ?? listingTitle(lead.listing_id)) : "Order";
    const cover = lines.map((i) => coverByItem.get(i.id)).find(Boolean);

    // The shared dense row: the part's photo leads, then what the order
    // wants next, the part across the full width, who and when, and its
    // state with the amount on a line of their own (on a phone the amount
    // beside the title had squeezed it to two words). Where it is in full
    // is the order's own page; the row says it in a word.
    return (
      <ObjectRow
        // An unpaid purchase has one thing to do — pay — so its row goes
        // straight to checkout (which sends a paid order back here): an
        // accepted offer's own page, or the cart's checkout resumed, as the
        // order's page links it.
        // The order's page gets the list's filters, so its way back keeps them.
        href={!isSale && order.status === "pending" ? finishCheckoutHref(order) : orderHref(order.id, params)}
        itemKey={order.id}
        media={{ src: cover, alt: leadTitle }}
      >
        <span className="min-w-0">
          {/* What this order wants next LEADS the row (SYS — orders triage by
              next action, not by record): the ask, then the item. In ink with
              a dot when it is yours to do, grey with a ring when it is theirs. */}
          {action && (
            <span
              className={cx("ordernext !mt-0", !nextActionIsYours(order, isSale, nowMs) && "ordernext--wait")}
              data-testid="order-next-action"
            >
              <span className="ordernext__mark" aria-hidden="true" />
              {action}
            </span>
          )}
          <RowTitle as="span" className="mt-1 block line-clamp-2">
            {leadTitle}
            {lines.length > 1 && (
              <span className="text-ink-3"> + {lines.length - 1} more</span>
            )}
          </RowTitle>
          <RowMeta as="span" className="block">
            {isSale
              ? `Buyer — ${name(order.buyer_id, order.buyer_label)}`
              : `Seller — ${name(order.seller_id, order.seller_label)}`}
            {/* The stamp moves down whole ("Placed Nov 24"), never split. */}
            {latest && (
              <>
                {" · "}
                <span className="whitespace-nowrap">{`${latest.label} ${latest.date}`}</span>
              </>
            )}
          </RowMeta>
          <span className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            {lateCaptureState(order) ? (
              // A payment that arrived after checkout ended, returned: said
              // by the money, never "Not paid".
              <StatusChip tone={lateCaptureState(order) === "refunded" ? "quiet" : "warn"}>
                {lateCaptureState(order) === "refunded" ? "Refunded" : "Refund pending"}
              </StatusChip>
            ) : (
              <StatusChip status={order.status} late={isLate(order, nowMs)} />
            )}
            <FactText className="font-medium">
              {isSale ? payoutLabel(order) : formatPrice(order.total_cents)}
            </FactText>
          </span>
        </span>
      </ObjectRow>
    );
  };

  return (
    <PageFrame>
      <SellingNav current="orders" />
      <PageHead
        task
        eyebrow={
          <>
            Transactions
            {(needsDispatchCount ?? 0) > 0 && (
              <>
                {" · "}
                <TextLink
                  href={withParams("/orders", params, {
                    view: "sales",
                    status: "paid",
                    state: undefined,
                    page: undefined,
                  })}
                  tone="inline"
                  className="decoration-dotted underline-offset-4"
                >
                  <AttentionText>
                    {/* Said as sales: it shows over Purchases too. */}
                    <Said words={`${needsDispatchCount}`}>
                      {needsDispatchCount} {needsDispatchCount === 1 ? "sale" : "sales"} to dispatch
                    </Said>
                  </AttentionText>
                </TextLink>
              </>
            )}
          </>
        }
      >
        <Statement>
          <strong>Track what&apos;s</strong> in flight.
        </Statement>
        <PageSub>Purchases and sales, with dispatch and delivery dates as they land.</PageSub>
      </PageHead>
      {processing && !placed && (
        <Alert tone="ok" ico="✓" title="Payment received" className="mb-6">
          The bank is confirming it. There&apos;s nothing else to do — your orders update once it
          clears.
        </Alert>
      )}
      {placed && (
        <Alert tone="ok" ico="✓" title="Order placed" className="mb-6">
          {skipped
            ? `Some parts couldn't be included: ${skipped}.`
            : "Open it to follow dispatch and delivery."}
        </Alert>
      )}

      {/* The Offers promo card that used to sit here is gone: the family nav
          above already puts Offers one click away with its own attention
          badge, and duplicating navigation inside page content only made the
          two disagree. */}

      {/* Which side: the toggle Offers uses for Received and Made. */}
      <FilterGroup ariaLabel="Order view" segmented hug>
        {(["sales", "purchases"] as const).map((v) => (
          <FilterLink selected={view === v} key={v} href={withParams("/orders", params, { view: v, page: undefined })}>
            {v === "sales" ? "Sales" : "Purchases"}
          </FilterLink>
        ))}
      </FilterGroup>

      {((viewTotal ?? 0) > 0 || state || rawStatus) && (
      <FilterGroup label="State" ariaLabel="Filter orders by state" sub scroll>
        <FilterLink selected={!state && !rawStatus} href={withParams("/orders", params, {
            state: undefined,
            status: undefined,
            page: undefined,
          })}>
          All
        </FilterLink>
        {GROUP_LABELS.map((g) => (
          <FilterLink selected={state === g.key && !rawStatus} key={g.key} href={withParams("/orders", params, {
              state: g.key,
              status: undefined,
              page: undefined,
            })}>
            {g.label}
          </FilterLink>
        ))}
        {/* The operational escape hatch: once you're in a group, its raw
            states are addressable individually rather than only from a URL
            you had to know to type. */}
        {state &&
          STATE_GROUPS[state].map((s) => (
            <FilterLink selected={rawStatus === s} key={s} href={withParams("/orders", params, {
                status: s,
                page: undefined,
              })}>
              {statusWord(s)}
            </FilterLink>
          ))}
        {rawStatus && !state && (
          <CurrentFilter>{statusWord(rawStatus)}</CurrentFilter>
        )}
      </FilterGroup>
      )}

      <Narrowing keep="orders">
        {ordersError ? (
          // A read that failed is said, not drawn as an empty list: "No sales
          // yet" when there are sales would be wrong about the member's money.
          // The block every member list uses, with its one way to try again.
          <EmptyState title="We couldn't load your orders just now" action={<ButtonLink href={withParams("/orders", params, {})}>Try again</ButtonLink>}>
            Nothing has changed with them. This page reads them again when you try.
          </EmptyState>
        ) : rows.length > 0 ? (
          // A white block: the rows are the page's content, not a summary
          // beside it (they had looked grey beside Offers' white).
          <Block>
            <TileHead
              label={
                <>
                  {total === 1 ? "1 order" : `${total} orders`}
                  {total > PAGE_SIZE && (
                    <>
                      {" · "}
                      showing {firstOnPage}–{lastOnPage}
                    </>
                  )}
                </>
              }
            />
            <RowList>
              {rows.map((o) => (
                <Fragment key={o.id}>
                  <OrderRow order={o} />
                  {view === "purchases" && o.status === "shipped" && (
                    // Known by its order, so it leaves, glides and rises with its row.
                    <div data-key={`${o.id}:arrived`} className="flex items-center justify-between gap-3 border-t border-[color:var(--rule-soft)] px-1 py-2">
                      <RowMeta as="span">Has this arrived?</RowMeta>
                      {/* Grey here: a list can hold several. */}
                      <ReceivedButton orderId={o.id} quiet />
                    </div>
                  )}
                </Fragment>
              ))}
            </RowList>
          </Block>
        ) : (
          <EmptyState
            icon="box"
            title={
              state || rawStatus
                ? "Nothing in this state"
                : view === "purchases"
                  ? "No purchases yet"
                  : "No sales yet"
            }
            action={
              state || rawStatus ? (
                <ButtonLink
                  href={withParams("/orders", params, {
                    state: undefined,
                    status: undefined,
                    page: undefined,
                  })}
                >
                  Show all orders
                </ButtonLink>
              ) : view === "purchases" ? (
                // Nothing here yet: the first step is the page's one black
                // button, on every list (Neil, 26 December 2026).
                <ButtonLink variant="live" href="/marketplace">
                  Browse the marketplace
                </ButtonLink>
              ) : (
                <ButtonLink variant="live" href="/listings">
                  My listings
                </ButtonLink>
              )
            }
          >
            {state || rawStatus
              ? "No orders match this filter right now."
              : view === "purchases"
                ? "Buy a part or have an offer accepted and it'll show up here."
                : "When a buyer checks out one of your parts, the order lands here with what to do next."}
          </EmptyState>
        )}
      </Narrowing>

      <Pagination
        page={page}
        hasMore={hasMore}
        hrefFor={(p) =>
          withParams("/orders", params, {
            page: p === 1 ? undefined : String(p),
          })
        }
        className="!mt-8"
      />

      {/* Order-specific guidance. The old footer explained the 72-hour offer
          expiry, which is a rule about a surface this page no longer holds. */}
      <Foot
        left="DRVN — payouts release once delivery is confirmed"
        right={<Link href="/protection">How buyer protection works →</Link>}
      />
    </PageFrame>
  );
}
