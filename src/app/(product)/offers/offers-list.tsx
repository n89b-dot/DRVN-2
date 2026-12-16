import { OfferList, OfferRow, StatusChip } from "@/components/commerce";
import { AskAgentButton } from "@/features/agent/ask-agent-button";
import { Alert, ButtonLink, EmptyState, FilterGroup, FilterLink, Note, Pagination, RowMeta, TextLink } from "@/components/ui";
import { timeLeftSaid } from "@/lib/format";
import { reportError } from "@/lib/monitoring";
import { liveAmountCents } from "@/lib/offer-amount";
import { readOffersNeedingAttention } from "@/lib/shell-counts";
import { offersWithUnread } from "@/lib/seller-page-reads";
import type { createClient } from "@/lib/supabase/server";
import { withParams } from "@/lib/url-params";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export const OFFERS_PAGE_SIZE = 25;

const STATUSES = ["open", "countered", "accepted", "declined", "withdrawn", "expired"] as const;
type StatusFilter = (typeof STATUSES)[number];
export type OfferRole = "received" | "made";

/** A UUID, and nothing else — the listing filter goes straight into a query. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The list's state, all of it in the URL: which side (`role`), the status,
 * a listing it is narrowed to and the page. The same on /offers and beside
 * an open offer, so choosing an offer never resets the list, and the way
 * back on a phone lands on the same filtered list.
 */
export type OffersParams = {
  /** Only when the URL names it: without one, the page picks the side. */
  role: OfferRole | null;
  status: StatusFilter | null;
  listing: string | null;
  page: number;
};

export function parseOffersParams(raw: { role?: string; status?: string; listing?: string; page?: string }): OffersParams {
  return {
    role: raw.role === "made" || raw.role === "received" ? raw.role : null,
    status: raw.status && (STATUSES as readonly string[]).includes(raw.status) ? (raw.status as StatusFilter) : null,
    listing: raw.listing && UUID_RE.test(raw.listing) ? raw.listing : null,
    page: Math.max(1, Number(raw.page) || 1),
  };
}

/** The list's state as a query string, with any of it changed. */
export function offersQuery(params: OffersParams, overrides: Record<string, string | undefined> = {}) {
  return withParams(
    "",
    {
      role: params.role ?? undefined,
      status: params.status ?? undefined,
      listing: params.listing ?? undefined,
      page: params.page > 1 ? String(params.page) : undefined,
    },
    overrides,
  );
}

type Item = {
  id: string;
  title: string;
  cover: string | null;
  askingCents: number | null;
  name: string;
  amountCents: number;
  counterCents: number | null;
  status: string;
  createdAt: string;
  expiresAt: string | null;
  unread: boolean;
  needsYou: boolean;
};

export type OffersListData = {
  role: OfferRole;
  failed: boolean;
  items: Item[];
  total: number;
  /** Everything this side has ever held, unfiltered. */
  roleTotal: number;
  /** Offers waiting on the reader (readOffersNeedingAttention): null when
   *  it couldn't be read, never said as nothing waiting. */
  attention: number | null;
  scopedTitle: string | null;
};

/**
 * The list's reads: the page of offers and the counts in one round, then
 * covers, names and unread flags (and the scoped listing's title when no row
 * names it) in a second.
 * What waits on the reader is the shell's own count
 * (`readOffersNeedingAttention`), read in the first round.
 */
export async function loadOffersList(supabase: Supabase, me: string, params: OffersParams, role: OfferRole): Promise<OffersListData> {
  const from = (params.page - 1) * OFFERS_PAGE_SIZE;
  const columns = "*, listings!inner(id, title, seller_id, price_cents)";
  const filtered = (head = false) => {
    let query =
      role === "received"
        ? supabase
            .from("offers")
            // rows-bounded: one page, by .range() where it is read below
            .select(columns, { count: "exact", head })
            .eq("listings.seller_id", me)
        : supabase
            .from("offers")
            // rows-bounded: one page, by .range() where it is read below
            .select(columns, { count: "exact", head })
            .eq("buyer_id", me);
    if (params.status) query = query.eq("status", params.status);
    // Narrowing to a listing composes with role and status, and can't widen
    // access: `received` is still bounded by the seller's own listings.
    if (params.listing) query = query.eq("listing_id", params.listing);
    return query;
  };
  const roleTotalQuery =
    role === "received"
      ? supabase.from("offers").select("id, listings!inner(id)", { count: "exact", head: true }).eq("listings.seller_id", me)
      : supabase.from("offers").select("id", { count: "exact", head: true }).eq("buyer_id", me);

  // What waits on the reader comes first, on every page: the same states the
  // rail counts (an open offer received, a counter on one made). Each group
  // is newest first. The waiting group's count says where the rest starts,
  // so an offer waiting on the reader is never left on a later page.
  const waiting = role === "received" ? "open" : "countered";
  const pageEnd = from + OFFERS_PAGE_SIZE - 1;
  const unsplit = Boolean(params.status);
  const [first, restCount, attention, roleTotal] = await Promise.all([
    (unsplit ? filtered() : filtered().eq("status", waiting)).order("created_at", { ascending: false }).range(from, pageEnd),
    unsplit ? Promise.resolve({ count: 0, error: null }) : filtered(true).neq("status", waiting),
    readOffersNeedingAttention(supabase, me),
    roleTotalQuery,
  ]);
  const waitingTotal = first.count ?? 0;
  const firstRows = first.data ?? [];
  // The rest fill the page once the waiting offers run out.
  const restAt = unsplit || first.error ? null : restRange(from, waitingTotal, firstRows.length);
  const rest = restAt
    ? await filtered().neq("status", waiting).order("created_at", { ascending: false }).range(restAt[0], restAt[1])
    : null;
  const pageError = first.error ?? restCount.error ?? rest?.error ?? null;
  const page = { error: pageError, data: pageError ? null : [...firstRows, ...(rest?.data ?? [])], count: waitingTotal + (restCount.count ?? 0) };
  if (page.error) reportError("[offers] failed to load offers", page.error);

  const rows = page.data ?? [];
  const listingIds = [...new Set(rows.map((o) => o.listing_id))];
  const people = [
    ...new Set(rows.map((o) => (role === "received" ? o.buyer_id : (o.listings?.seller_id ?? null)))),
  ].filter((x): x is string => Boolean(x) && x !== me);
  const scopedOnPage = params.listing ? rows.find((o) => o.listing_id === params.listing)?.listings?.title : null;

  const [images, profiles, unread, scoped] = await Promise.all([
    listingIds.length
      ? supabase
          .from("listing_images")
          // rows-bounded: the photos of one page of listings, at most 25
          .select("listing_id, url, position")
          .in("listing_id", listingIds)
          .order("position")
      : Promise.resolve({ data: [] as { listing_id: string; url: string }[] }),
    people.length
      ? supabase.from("profiles").select("id, display_name, username").in("id", people)
      : Promise.resolve({ data: [] as { id: string; display_name: string | null; username: string | null }[] }),
    // Every unread message on these offers, not the first 1,000 (N718).
    offersWithUnread(
      supabase,
      rows.map((o) => o.id),
      me,
    ),
    params.listing && !scopedOnPage
      ? supabase.from("listings").select("title").eq("id", params.listing).maybeSingle()
      : Promise.resolve({ data: null as { title: string } | null }),
  ]);
  if (unread === null) reportError("[offers] unread flags failed to load", {});

  const cover = new Map<string, string>();
  for (const image of images.data ?? []) if (!cover.has(image.listing_id)) cover.set(image.listing_id, image.url);
  const nameFor = (id: string | null) => {
    const p = (profiles.data ?? []).find((x) => x.id === id);
    return p?.display_name ?? (p?.username ? `@${p.username}` : "DRVN member");
  };

  return {
    role,
    failed: Boolean(page.error),
    total: page.count ?? 0,
    roleTotal: roleTotal.count ?? 0,
    attention,
    scopedTitle: scopedOnPage ?? scoped.data?.title ?? null,
    items: rows.map((o) => ({
      id: o.id,
      title: o.listings?.title ?? "Listing",
      cover: cover.get(o.listing_id) ?? null,
      askingCents: o.listings?.price_cents ?? null,
      name: role === "received" ? nameFor(o.buyer_id) : nameFor(o.listings?.seller_id ?? null),
      amountCents: o.amount_cents,
      counterCents: o.counter_amount_cents,
      status: o.status,
      createdAt: o.created_at,
      expiresAt: o.expires_at,
      unread: (unread ?? new Set<string>()).has(o.id),
      // The same definition the rail badge counts: an open offer you received,
      // or a counter that came back on one you made. Never "an offer exists".
      needsYou: role === "received" ? o.status === "open" : o.status === "countered",
    })),
  };
}

/**
 * Where the offers that don't wait on the reader start and end on a page,
 * after `got` of the `waitingTotal` waiting ones filled its top; null when
 * the waiting ones fill the whole page.
 */
export function restRange(from: number, waitingTotal: number, got: number): [number, number] | null {
  if (got >= OFFERS_PAGE_SIZE) return null;
  const start = Math.max(0, from - waitingTotal);
  return [start, start + OFFERS_PAGE_SIZE - got - 1];
}

function shortDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function timeLeft(iso: string | null) {
  const left = iso ? timeLeftSaid(iso) : null;
  return left ? `${left} left` : null;
}

/**
 * The offers list, on /offers and beside an open offer (`activeId`): the
 * listing it is narrowed to, Received or Made, the status, the rows and
 * the pages. Every link keeps the rest of the list's state; beside an open
 * offer the filters keep that offer open.
 */
export function OffersListPane({
  data,
  params,
  activeId,
  ask = false,
}: {
  data: OffersListData;
  params: OffersParams;
  activeId?: string;
  /** The list's one "Ask your agent" (AG-10), when `showAskAgent` allows it:
   *  about the listing the list is narrowed to, or about these offers. */
  ask?: boolean;
}) {
  const base = activeId ? `/offers/${activeId}` : "/offers";
  const state: OffersParams = { ...params, role: params.role ?? data.role };
  const link = (overrides: Record<string, string | undefined>) => `${base}${offersQuery(state, { page: undefined, ...overrides })}`;
  const from = (params.page - 1) * OFFERS_PAGE_SIZE;
  const filtered = Boolean(params.listing || params.status);

  return (
    <div className="grid gap-3">
      {/* Arrived from a listing: name the scope and give it a way out, so a
          narrowed list never reads as an empty inbox. */}
      {params.listing && (
        <Note plain>
          Offers on <b>{data.scopedTitle ?? "this listing"}</b> · <TextLink href={`/listings/${params.listing}`}>Open the listing →</TextLink> ·{" "}
          <TextLink href={link({ listing: undefined })}>Clear filter ×</TextLink>
        </Note>
      )}

      {/* No counts on controls: what is open is said in the page's head. */}
      <FilterGroup ariaLabel="Offer role" segmented className="!m-0">
        <FilterLink selected={data.role === "received"} href={link({ role: "received" })}>
          Received
        </FilterLink>
        <FilterLink selected={data.role === "made"} href={link({ role: "made" })}>
          Made
        </FilterLink>
      </FilterGroup>

      {/* Status refines a list; over a side with no offers at all it is chrome
          over nothing. A status already in the URL keeps its row to clear it. */}
      {(data.roleTotal > 0 || params.status) && (
        <FilterGroup ariaLabel="Offer status" sub scroll className="!m-0">
          <FilterLink selected={!params.status} href={link({ status: undefined })}>
            All
          </FilterLink>
          {STATUSES.map((s) => (
            <FilterLink selected={params.status === s} key={s} href={link({ status: s })}>
              {s[0].toUpperCase() + s.slice(1)}
            </FilterLink>
          ))}
        </FilterGroup>
      )}

      {data.failed ? (
        <Alert tone="live" title="Couldn't load offers">
          Refresh the page to try again.
        </Alert>
      ) : data.items.length > 0 ? (
        <div className="grid gap-2">
          <div className="flex items-center justify-between gap-3">
            <RowMeta as="p">
              {data.total === 1 ? "1 offer" : `${data.total} offers`}
              {data.total > OFFERS_PAGE_SIZE && <> · showing {from + 1}–{from + data.items.length}</>}
            </RowMeta>
            {ask && <AskAgentButton about={params.listing ? { kind: "listing", id: params.listing } : null} />}
          </div>
          <OfferList label="Offers">
            {data.items.map((offer) => {
              const live = offer.status === "open" || offer.status === "countered";
              const flag = offer.needsYou ? "Needs you" : offer.unread ? "New message" : null;
              return (
                <OfferRow
                  key={offer.id}
                  href={`/offers/${offer.id}${offersQuery(state)}`}
                  active={offer.id === activeId}
                  photo={offer.cover}
                  title={offer.title}
                  leadCents={liveAmountCents({ amount_cents: offer.amountCents, counter_amount_cents: offer.counterCents })}
                  offeredCents={offer.counterCents != null ? offer.amountCents : null}
                  askingCents={offer.askingCents}
                  flag={flag}
                  meta={
                    <>
                      {data.role === "received" ? `${offer.name} offered` : `To ${offer.name}`} · {shortDate(offer.createdAt)}
                      {live && timeLeft(offer.expiresAt) && <> · {timeLeft(offer.expiresAt)}</>}
                    </>
                  }
                  status={<StatusChip status={offer.status} />}
                />
              );
            })}
          </OfferList>
        </div>
      ) : (
        <EmptyState
          title={filtered ? "No offers here" : data.role === "received" ? "No offers yet" : "You haven't made an offer"}
          action={
            filtered ? (
              <ButtonLink href={link({ listing: undefined, status: undefined })}>
                Show all offers
              </ButtonLink>
            ) : data.role === "received" ? (
              <ButtonLink href="/listings">
                My listings
              </ButtonLink>
            ) : (
              <ButtonLink href="/marketplace">
                Browse the marketplace
              </ButtonLink>
            )
          }
        >
          {filtered
            ? "Nothing matches this filter right now."
            : data.role === "received"
              ? "When someone offers on one of your listings it lands here. A lowest-offer floor on each listing (set it when you edit) declines lowballs for you."
              : "Make an offer from any part's page and it's tracked here until the seller answers."}
        </EmptyState>
      )}

      <Pagination
        page={params.page}
        hasMore={from + OFFERS_PAGE_SIZE < data.total}
        hrefFor={(p) => `${base}${offersQuery(state, { page: p === 1 ? undefined : String(p) })}`}
      />
    </div>
  );
}

/** The head's count of what waits on the reader, in ink and weight (not
 *  a colour: 6.4c); nothing when nothing waits, and said when it couldn't
 *  be read. */
export function OffersAttention({ waiting }: { waiting: number | null }) {
  if (waiting == null) return <> · Couldn&apos;t load what&apos;s waiting on you</>;
  if (waiting === 0) return null;
  return (
    <>
      {" · "}
      <strong className="font-semibold text-ink">{waiting} waiting on you</strong>
    </>
  );
}

