import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { StatusChip } from "@/components/commerce";
import {
  Alert,
  Block,
  ButtonLink,
  EmptyState,
  FilterGroup,
  FilterLink,
  Foot,
  Menu,
  Narrowing,
  ObjectRow,
  PageFrame,
  PageHead,
  Pagination,
  RowList,
  ScrollActiveIntoView,
  SectionLabel,
  SellingNav,
  Statement,
  TextLink,
} from "@/components/ui";
import type { SellerListingStat, SellerRegisterTally } from "@/lib/database.types";
import { formatPrice } from "@/lib/payments/fee";
import { offersForListings } from "@/lib/seller-page-reads";
import { getPageClient, getViewer } from "@/lib/supabase/page-context";
import { VIEWER_TZ_COOKIE, validTimeZone } from "@/lib/viewer-timezone";
import { reportError } from "@/lib/monitoring";

import { ListingMore } from "./listing-more";
import { listingFacts, listingOffersLink, listingState, questionAlert, sourceCarOf, topLiveOffer, type Asked, type ListingRowData } from "./listing-view";

export const metadata = { title: "My listings - DRVN" };

type Register = "all" | "live" | "offer" | "draft" | "paused" | "reserved" | "archived" | "sold";

/** One row of chips, no counts (counts on controls are out). Reserved and
 *  Withdrawn join it only while a listing is in them (or it is the filter in
 *  use). A removed listing shows under All with its own state. */
const REGISTERS: { key: Register; label: string; always: boolean }[] = [
  { key: "all", label: "All", always: true },
  { key: "live", label: "Live", always: true },
  { key: "offer", label: "Under offer", always: true },
  { key: "draft", label: "Draft", always: true },
  { key: "paused", label: "Paused", always: true },
  { key: "reserved", label: "Reserved", always: false },
  { key: "sold", label: "Sold", always: true },
  { key: "archived", label: "Withdrawn", always: false },
];

type SortKey = "top_offer" | "views" | "watch" | "asking";

const SORTS: { key: SortKey; label: string }[] = [
  { key: "top_offer", label: "Top offer" },
  { key: "views", label: "Views" },
  { key: "watch", label: "Watching" },
  { key: "asking", label: "Asking" },
];

const PAGE_SIZE = 50;

/** "Nothing ___" when a filter is empty. */
const EMPTY_PHRASE: Record<Register, string> = {
  all: "listed yet",
  live: "live",
  offer: "under offer",
  draft: "in draft",
  paused: "paused",
  reserved: "reserved",
  archived: "withdrawn",
  sold: "sold",
};

const TALLY_FIELD: Record<Register, keyof SellerRegisterTally> = {
  all: "all_count",
  live: "live_count",
  offer: "offer_count",
  draft: "draft_count",
  paused: "paused_count",
  reserved: "reserved_count",
  archived: "archived_count",
  sold: "sold_count",
};

/** An order that bought the part: not one that never paid. */
const BOUGHT = ["paid", "shipped", "delivered", "completed", "disputed", "refunded"];

/**
 * My listings (7.2b): every part the seller has listed, one row each. A row
 * says its state in a word, one line of facts (the top offer and who made
 * it, when it ends, views and watchers), then Edit and the round More.
 * Filtering, sorting and paging happen in the `seller_listing_stats` and
 * `seller_register_tally` RPCs (0030); the page holds one page of rows and
 * the offers behind them.
 */
export default async function SellerListingsPage({
  searchParams,
}: {
  searchParams: Promise<{ register?: string; sort?: string; deleted?: string; page?: string }>;
}) {
  const { register: registerParam, sort: sortParam, deleted, page: pageParam } = await searchParams;
  const register: Register = REGISTERS.find((r) => r.key === registerParam)?.key ?? "all";
  const sort: SortKey = SORTS.find((s) => s.key === sortParam)?.key ?? "top_offer";
  const page = Math.max(1, Number(pageParam) || 1);

  const supabase = await getPageClient();
  const user = await getViewer();
  if (!user) redirect("/login");
  const timeZone = validTimeZone((await cookies()).get(VIEWER_TZ_COOKIE)?.value) ?? "UTC";

  const fetchStats = (forPage: number) =>
    supabase.rpc("seller_listing_stats", {
      p_seller: user.id,
      p_register: register,
      p_sort: sort,
      p_limit: PAGE_SIZE,
      p_offset: (forPage - 1) * PAGE_SIZE,
    });

  const [statsRes, tallyRes, questionsRes] = await Promise.all([
    fetchStats(page),
    supabase.rpc("seller_register_tally", { p_seller: user.id }),
    supabase.rpc("seller_open_questions", { p_seller: user.id }),
  ]);
  if (statsRes.error) reportError("[listings] seller_listing_stats failed", statsRes.error);
  if (tallyRes.error) reportError("[listings] seller_register_tally failed", tallyRes.error);
  if (questionsRes.error) reportError("[listings] seller_open_questions failed", questionsRes.error);
  const openQuestions = questionsRes.error ? 0 : (questionsRes.data ?? 0);

  const tallyRow: SellerRegisterTally | null = tallyRes.data?.[0] ?? null;
  const tally = (key: Register) => tallyRow?.[TALLY_FIELD[key]] ?? 0;

  let stats: SellerListingStat[] = statsRes.data ?? [];
  let failed = Boolean(statsRes.error);
  let total = stats[0]?.total_count ?? tally(register);
  let clampedPage = Math.min(page, Math.max(1, Math.ceil(total / PAGE_SIZE)));
  if (clampedPage !== page && total > 0 && !failed) {
    // A stale page number past the end of the filtered set: the real last page.
    const retry = await fetchStats(clampedPage);
    if (retry.error) reportError("[listings] seller_listing_stats failed", retry.error);
    failed = Boolean(retry.error);
    stats = retry.data ?? [];
    total = stats[0]?.total_count ?? total;
  }
  if (!stats.length && clampedPage > 1 && !failed) {
    // Still nothing past page one: the tally and the rows were read apart, and
    // an offer can end between the two (review finding 16). Page one, once.
    const first = await fetchStats(1);
    if (first.error) reportError("[listings] seller_listing_stats failed", first.error);
    failed = Boolean(first.error);
    stats = first.data ?? [];
    total = stats[0]?.total_count ?? 0;
    clampedPage = 1;
  }

  const listingIds = stats.map((s) => s.id);
  const soldIds = stats.filter((s) => s.status === "sold").map((s) => s.id);
  // The member's own cars these parts came off: named to them, as theirs.
  const carIds = [...new Set(stats.map((s) => s.source_car_id).filter((id): id is string => Boolean(id)))];
  const [offersRes, salesRes, carsRes] = await Promise.all([
    // Every offer on these listings, not the first 1,000 (N718).
    offersForListings(supabase, listingIds),
    soldIds.length
      ? supabase
          // rows-bounded: the orders of the sold listings on this page (50 at most), one or two each
          .from("order_items")
          .select("listing_id, price_cents, orders!inner(id, created_at, status)").in("listing_id", soldIds)
      : Promise.resolve({ data: [], error: null }),
    carIds.length
      ? supabase.from("cars").select("id, year, make, model, slug").in("id", carIds).eq("owner_id", user.id).limit(carIds.length)
      : Promise.resolve({ data: [] as { id: string; year: number | null; make: string | null; model: string | null; slug: string }[], error: null }),
  ]);
  if (offersRes.error) reportError("[listings] offers failed to load", offersRes.error);
  if (salesRes.error) reportError("[listings] sales failed to load", salesRes.error);
  if (carsRes.error) reportError("[listings] source cars failed to load", carsRes.error);
  const carById = new Map((carsRes.data ?? []).map((car) => [car.id, car]));
  const offers = offersRes.rows ?? [];

  const buyerIds = [...new Set(offers.map((o) => o.buyer_id))];
  const { data: buyers } = buyerIds.length
    ? await supabase.from("profiles").select("id, display_name, username").in("id", buyerIds)
    : { data: [] };
  const buyerById = new Map((buyers ?? []).map((b) => [b.id, b]));
  const buyerName = (id: string) => {
    const b = buyerById.get(id);
    return b?.display_name ?? (b?.username ? `@${b.username}` : "a buyer");
  };

  // The newest order that bought each sold listing.
  const saleByListing = new Map<string, ListingRowData["sale"]>();
  for (const item of salesRes.data ?? []) {
    const order = Array.isArray(item.orders) ? item.orders[0] : item.orders;
    if (!item.listing_id || !order || !BOUGHT.includes(order.status)) continue;
    const known = saleByListing.get(item.listing_id);
    if (!known || known.at < order.created_at) saleByListing.set(item.listing_id, { orderId: order.id, at: order.created_at, cents: item.price_cents });
  }

  const nowMs = new Date().getTime();
  const rows: ListingRowData[] = stats.map((s) => {
    const mine = offers.filter((o) => o.listing_id === s.id);
    // The amount, the buyer and the end all from one offer. When the offers
    // couldn't be read, the database's top amount is said without a buyer
    // or a deadline it can't vouch for.
    const top = offersRes.error ? null : topLiveOffer(mine, nowMs);
    return {
      id: s.id,
      title: s.title,
      cover: s.cover_url,
      status: s.status,
      priceCents: s.price_cents,
      views: s.view_count ?? 0,
      watchers: s.watch_count ?? 0,
      topOffer: top
        ? { cents: top.counter_amount_cents ?? top.amount_cents, buyer: buyerName(top.buyer_id) }
        : offersRes.error && s.top_offer_cents !== null
          ? { cents: s.top_offer_cents, buyer: "a buyer" }
          : null,
      expiresAt: top?.expires_at ?? null,
      hasOffers: offersRes.error ? null : mine.length > 0,
      // From the same read as the title, price and status the row shows:
      // Publish and Relist make live that version or nothing (round 9).
      version: s.updated_at ?? null,
      unansweredQuestions: s.unanswered_questions ?? 0,
      sale: salesRes.error ? "unread" : (saleByListing.get(s.id) ?? null),
      sourceCar: sourceCarOf(s.source_car_id ? carById.get(s.source_car_id) : null),
    };
  });

  const chips = REGISTERS.filter((r) => r.always || tally(r.key) > 0 || r.key === register);
  const pageFrom = (clampedPage - 1) * PAGE_SIZE;
  const hasMore = pageFrom + rows.length < total;

  const href = (next: Partial<{ register: Register; sort: SortKey; page: number }>) => {
    const params = new URLSearchParams();
    const r = next.register ?? register;
    const s = next.sort ?? sort;
    // A new filter or sort starts again at page 1.
    const p = "register" in next || "sort" in next ? undefined : next.page;
    if (r !== "all") params.set("register", r);
    if (s !== "top_offer") params.set("sort", s);
    if (p && p > 1) params.set("page", String(p));
    const q = params.toString();
    return q ? `/listings?${q}` : "/listings";
  };

  // The listings with questions waiting: this page's, and when some wait
  // elsewhere (another filter or page), the newest the seller was asked.
  let asked: Asked[] = rows.filter((r) => r.unansweredQuestions > 0).map((r) => ({ id: r.id, title: r.title, count: r.unansweredQuestions }));
  if (openQuestions > asked.reduce((n, a) => n + a.count, 0)) asked = await questionsWaiting(supabase, user.id, asked);
  const alert = questionAlert(openQuestions, asked);
  const nothingYet = !failed && register === "all" && rows.length === 0;

  return (
    <PageFrame>
      <SellingNav current="listings" />
      <PageHead task>
        <SectionLabel>My listings</SectionLabel>
        <Statement>
          <strong>Every part</strong> you&apos;ve listed.
        </Statement>
      </PageHead>

      {alert && (
        <Alert ico="?" title={`${openQuestions} question${openQuestions === 1 ? "" : "s"} to answer`} className="mb-4" after={<ButtonLink href={alert.href}>{alert.button}</ButtonLink>}>
          {alert.words}
        </Alert>
      )}

      {deleted && (
        <Alert tone="ok" ico="✓" title="Listing deleted" className="mb-4">
          Any past orders for it keep their record.
        </Alert>
      )}

      {failed ? (
        <Block quiet as="section" aria-label="Your listings">
          <EmptyState title="We couldn't load your listings just now" action={<ButtonLink href={href({})}>Try again</ButtonLink>}>
            Nothing has changed with them. This page reads them again when you try.
          </EmptyState>
        </Block>
      ) : nothingYet ? (
        <Block quiet as="section" aria-label="Your listings">
          <EmptyState
            icon="sell"
            title="Nothing listed yet"
            action={
              <span className="flex flex-wrap justify-center gap-2">
                <ButtonLink variant="live" href="/sell">
                  List a part
                </ButtonLink>
                <ButtonLink href="/sell/import">Import a listing</ButtonLink>
              </span>
            }
          >
            List your first part and it appears here with its views, watchers and offers. Already selling it somewhere else? Import that listing.
          </EmptyState>
        </Block>
      ) : (
        <Block as="section" aria-label="Your listings">
          {/* The chips take the row; on a phone Sort drops to its own line under them. */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <FilterGroup ariaLabel="Filter listings by state" scroll className="min-w-0 flex-1 max-md:basis-full">
              {/* On a phone the chosen filter can be off the edge: bring it into view. */}
              <ScrollActiveIntoView />
              {chips.map((r) => (
                <FilterLink selected={r.key === register} aria-current={r.key === register ? "page" : undefined} key={r.key} href={href({ register: r.key })} scroll={false}>
                  {r.label}
                </FilterLink>
              ))}
            </FilterGroup>
            <span className="flex items-center gap-2 text-ink-3">
              Sort
              <Menu
                label={`Sorted by ${SORTS.find((s) => s.key === sort)!.label}. Change the order`}
                opener={SORTS.find((s) => s.key === sort)!.label}
                chevron
                pill
                form="choice"
                chosen={sort}
                items={SORTS.map((s) => ({ key: s.key, label: s.label, href: href({ sort: s.key }) }))}
              />
            </span>
          </div>

          <Narrowing keep="my-listings">
            {rows.length === 0 ? (
              <EmptyState icon="sell" title={`Nothing ${EMPTY_PHRASE[register]}`} action={<ButtonLink variant="quiet" href="/listings">Show all listings</ButtonLink>}>
                No listings match this filter right now.
              </EmptyState>
            ) : (
              <RowList as="ul">
                {rows.map((row) => (
                  <ListingRow key={row.id} row={row} now={nowMs} timeZone={timeZone} />
                ))}
              </RowList>
            )}
          </Narrowing>

          <Pagination page={clampedPage} hasMore={hasMore} hrefFor={(p) => href({ page: p })} />
        </Block>
      )}

      <Foot left="DRVN — your listings" right={<Link href="/sell/import">Import a listing →</Link>} />
    </PageFrame>
  );
}

/** The seller's listings with questions waiting, from their newest 50
 *  questions, added to those already on the page. A failed read keeps what
 *  the page knows. */
async function questionsWaiting(supabase: Awaited<ReturnType<typeof getPageClient>>, seller: string, known: Asked[]): Promise<Asked[]> {
  const { data: roots, error } = await supabase
    .from("listing_questions")
    .select("id, listing_id, listings!inner(seller_id, title)")
    .eq("listings.seller_id", seller)
    .is("parent_id", null)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) reportError("[listings] questions failed to load", error);
  if (error || !roots?.length) return known;
  const { data: replies, error: repliesError } = await supabase
    .from("listing_questions")
    .select("parent_id")
    .in("parent_id", roots.map((q) => q.id))
    .limit(500);
  if (repliesError) {
    reportError("[listings] answers failed to load", repliesError);
    return known;
  }
  const answered = new Set((replies ?? []).map((r) => r.parent_id));
  const byListing = new Map(known.map((a) => [a.id, { ...a }]));
  const seen = new Set(known.map((a) => a.id));
  for (const q of roots) {
    if (answered.has(q.id) || seen.has(q.listing_id)) continue;
    const listing = Array.isArray(q.listings) ? q.listings[0] : q.listings;
    const entry = byListing.get(q.listing_id) ?? { id: q.listing_id, title: listing?.title ?? "", count: 0 };
    entry.count += 1;
    byListing.set(q.listing_id, entry);
  }
  return [...byListing.values()];
}

function ListingRow({ row, now, timeZone }: { row: ListingRowData; now: number; timeZone: string }) {
  const state = listingState(row);
  const { offer, facts } = listingFacts(row, now, timeZone);
  const editable = row.status === "active" || row.status === "draft" || row.status === "paused";
  const open = row.status === "draft" ? `/listings/${row.id}/edit` : `/listings/${row.id}`;
  const offers = listingOffersLink(row);
  const buttons = [
    offers ? (
      <ButtonLink key="offer" href={offers.href}>
        {offers.label}
      </ButtonLink>
    ) : null,
    editable ? (
      <ButtonLink key="edit" href={`/listings/${row.id}/edit`}>
        Edit
      </ButtonLink>
    ) : null,
    row.status === "sold" && row.sale && row.sale !== "unread" ? (
      <ButtonLink key="order" href={`/orders/${row.sale.orderId}`}>
        See the order
      </ButtonLink>
    ) : null,
    row.status === "removed" ? (
      <ButtonLink key="notice" href="/notifications">
        Read the notice
      </ButtonLink>
    ) : null,
  ].filter(Boolean);
  const more = row.status === "active" || row.status === "paused" || row.status === "archived" || row.status === "draft";
  return (
    <ObjectRow
      as="li"
      itemKey={row.id}
      media={{ src: row.cover ?? undefined, alt: row.title }}
      mediaHref={row.status === "removed" ? undefined : open}
      title={
        <span className="flex items-start justify-between gap-4">
          {row.status === "removed" ? <span className="line-clamp-2">{row.title}</span> : <Link href={open} className="line-clamp-2">{row.title}</Link>}
          <span className="shrink-0 tabular-nums">{formatPrice(row.priceCents)}</span>
        </span>
      }
      meta={
        <>
          <span className="block">
            <StatusChip tone={state.tone}>{state.words}</StatusChip>
          </span>
          <span className="block">
            {offer && (
              <>
                Top offer <b className="font-semibold text-ink">{offer.cents}</b> from {offer.buyer}
                {facts.length ? " · " : ""}
              </>
            )}
            {facts.join(" · ")}
          </span>
          {row.sourceCar && (
            <span className="block">
              From your{" "}
              <TextLink tone="inline" href={`/cars/${row.sourceCar.slug}`}>
                {row.sourceCar.title}
              </TextLink>
            </span>
          )}
        </>
      }
      below={buttons.length > 0 ? buttons : undefined}
      more={more ? <ListingMore id={row.id} title={row.title} status={row.status} hasOffers={row.hasOffers} version={row.version} /> : undefined}
    />
  );
}
