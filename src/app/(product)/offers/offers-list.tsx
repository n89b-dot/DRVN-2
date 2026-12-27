import { OfferList, OfferRow, StatusChip } from "@/components/commerce";
import { AskAgentButton } from "@/features/agent/ask-agent-button";
import { ButtonLink, EmptyState, FilterGroup, FilterLink, Note, Narrowing, Pagination, RowMeta, Said, TextLink } from "@/components/ui";
import { dayIn, timeLeftSaid } from "@/lib/format";
import { reportError } from "@/lib/monitoring";
import { liveAmountCents } from "@/lib/offer-amount";
import { offerExpiredFilter, offerNotWaitingFilter, offerStatusNow, offerWaitingFilter } from "@/lib/offer-live";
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
  /** The moment page one was read, carried by the links to the pages after
   *  it, so an offer that ends in between moves nothing (finding 11). */
  at: number | null;
};

/** How long a page link keeps the moment it was made at; after that the list starts from now. */
const AT_KEPT_MS = 24 * 60 * 60_000;

export function parseOffersParams(raw: { role?: string; status?: string; listing?: string; page?: string; at?: string }): OffersParams {
  return {
    role: raw.role === "made" || raw.role === "received" ? raw.role : null,
    status: raw.status && (STATUSES as readonly string[]).includes(raw.status) ? (raw.status as StatusFilter) : null,
    listing: raw.listing && UUID_RE.test(raw.listing) ? raw.listing : null,
    page: Math.max(1, Number(raw.page) || 1),
    at: raw.at && /^\d{13}$/.test(raw.at) ? Number(raw.at) : null,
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
      at: params.page > 1 && params.at ? String(params.at) : undefined,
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
  /** The moment the pages are split at. */
  at: number;
};

/**
 * The list's reads, in three rounds:
 *  1. how many offers wait on the reader and how many don't (heads only),
 *     with the shell's own attention count and the side's total;
 *  2. the rows of whichever of the two groups this page holds, read
 *     together (`offersPageRanges` works out which);
 *  3. covers, names and unread flags (and the scoped listing's title when
 *     no row names it).
 * What waits on the reader comes first, on every page: the same states the
 * rail counts (an open offer received, a counter on one made, neither past
 * its end). Each group is newest first, so an offer waiting on the reader is
 * never left on a later page. With a status chosen there is one group.
 *
 * Second review, finding 20: an offer whose time is up is an expired one
 * here, whatever its row still says: in the counts, the pages, the filters
 * and the chip. Third review, finding 11: the counts, pages and filters stay
 * at the moment page one was read (`at`), so no row is repeated or skipped;
 * the chip and "Needs you" say what is true now.
 */
export async function loadOffersList(supabase: Supabase, me: string, params: OffersParams, role: OfferRole): Promise<OffersListData> {
  const now = Date.now();
  const at = params.page > 1 && params.at && params.at <= now && now - params.at < AT_KEPT_MS ? params.at : now;
  const columns = "*, listings!inner(id, title, seller_id, price_cents)";
  const filtered = (count: "rows" | "head") => {
    const options = count === "head" ? ({ count: "exact", head: true } as const) : undefined;
    let query =
      role === "received"
        ? supabase
            .from("offers")
            // rows-bounded: one page, by .range() where it is read below
            .select(columns, options)
            .eq("listings.seller_id", me)
        : supabase
            .from("offers")
            // rows-bounded: one page, by .range() where it is read below
            .select(columns, options)
            .eq("buyer_id", me);
    if (params.status === "expired") query = query.or(offerExpiredFilter(at));
    else if (params.status === "open" || params.status === "countered") query = query.or(offerWaitingFilter(params.status, at));
    else if (params.status) query = query.eq("status", params.status);
    // Narrowing to a listing composes with role and status, and can't widen
    // access: `received` is still bounded by the seller's own listings.
    if (params.listing) query = query.eq("listing_id", params.listing);
    return query;
  };
  const roleTotalQuery =
    role === "received"
      ? supabase.from("offers").select("id, listings!inner(id)", { count: "exact", head: true }).eq("listings.seller_id", me)
      : // The same join as the rows: an offer on a part its seller paused is in neither (third review, finding 10).
        supabase.from("offers").select("id, listings!inner(id)", { count: "exact", head: true }).eq("buyer_id", me);

  const waiting = role === "received" ? "open" : "countered";
  const unsplit = Boolean(params.status);
  // A group's rows: the waiting ones (or, with a status chosen, all of them), or the rest.
  const group = (which: "first" | "rest", count: "rows" | "head") =>
    unsplit
      ? filtered(count)
      : which === "first"
        ? filtered(count).or(offerWaitingFilter(waiting, at))
        : filtered(count).or(offerNotWaitingFilter(waiting, at));

  const [firstCount, restCount, attention, roleTotal] = await Promise.all([
    group("first", "head"),
    unsplit ? Promise.resolve({ count: 0, error: null }) : group("rest", "head"),
    readOffersNeedingAttention(supabase, me, now),
    roleTotalQuery,
  ]);
  const countError = firstCount.error ?? restCount.error ?? null;
  const ranges = countError ? null : offersPageRanges(params.page, firstCount.count ?? 0, restCount.count ?? 0);
  const read = (which: "first" | "rest", range: [number, number] | null) =>
    range
      ? group(which, "rows").order("created_at", { ascending: false }).order("id", { ascending: false }).range(range[0], range[1])
      : Promise.resolve({ data: [], error: null });
  const [first, rest] = ranges ? await Promise.all([read("first", ranges.first), read("rest", ranges.rest)]) : [null, null];
  // The rows are read a moment after the counts: an offer that changed in
  // between can leave a range past the end, which PostgREST answers with
  // PGRST103. That is a page with fewer rows, not a failed read.
  const rowsError = [first?.error, rest?.error].find((error) => error && error.code !== "PGRST103") ?? null;
  const pageError = countError ?? rowsError;
  const page = {
    error: pageError,
    data: pageError ? null : [...(first?.error ? [] : (first?.data ?? [])), ...(rest?.error ? [] : (rest?.data ?? []))],
    count: (firstCount.count ?? 0) + (restCount.count ?? 0),
  };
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
    at,
    items: rows.map((o) => ({ o, status: offerStatusNow(o, now) })).map(({ o, status }) => ({
      id: o.id,
      title: o.listings?.title ?? "Listing",
      cover: cover.get(o.listing_id) ?? null,
      askingCents: o.listings?.price_cents ?? null,
      name: role === "received" ? nameFor(o.buyer_id) : nameFor(o.listings?.seller_id ?? null),
      amountCents: o.amount_cents,
      counterCents: o.counter_amount_cents,
      status,
      createdAt: o.created_at,
      expiresAt: o.expires_at,
      unread: (unread ?? new Set<string>()).has(o.id),
      // The same definition the rail badge counts: an open offer you received,
      // or a counter that came back on one you made. Never "an offer exists".
      needsYou: status === waiting,
    })),
  };
}

/**
 * Which rows of each group a page holds, as `.range()` bounds within that
 * group, or null where the page holds none of it. The waiting group comes
 * first, then the rest. A page past the end holds nothing of either, so it
 * reads nothing (PostgREST refuses a range that starts past the last row).
 */
export function offersPageRanges(
  page: number,
  firstTotal: number,
  restTotal: number,
): { first: [number, number] | null; rest: [number, number] | null } {
  const from = (Math.max(1, page) - 1) * OFFERS_PAGE_SIZE;
  const to = from + OFFERS_PAGE_SIZE - 1;
  const first: [number, number] | null = from < firstTotal ? [from, Math.min(to, firstTotal - 1)] : null;
  const restFrom = Math.max(from, firstTotal) - firstTotal;
  const restTo = Math.min(to, firstTotal + restTotal - 1) - firstTotal;
  return { first, rest: restFrom <= restTo ? [restFrom, restTo] : null };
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
  zone = null,
}: {
  data: OffersListData;
  params: OffersParams;
  activeId?: string;
  /** The reader's zone, for the dates (UTC before it is known). */
  zone?: string | null;
  /** The list's one "Ask your agent" (AG-10), when `showAskAgent` allows it:
   *  about the listing the list is narrowed to, or about these offers. */
  ask?: boolean;
}) {
  const base = activeId ? `/offers/${activeId}` : "/offers";
  const state: OffersParams = { ...params, role: params.role ?? data.role, at: data.at };
  const link = (overrides: Record<string, string | undefined>) => `${base}${offersQuery(state, { page: undefined, at: undefined, ...overrides })}`;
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
        <FilterGroup ariaLabel="Offer status" sub scroll className="!my-0">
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

      <Narrowing keep="offers">
        {data.failed ? (
          // The block every member list shows for a read that failed, with
          // its one way to try again (the same side, filters and page).
          <EmptyState title="We couldn't load your offers just now" action={<ButtonLink href={`${base}${offersQuery(state)}`}>Try again</ButtonLink>}>
            Nothing has changed with them. This page reads them again when you try.
          </EmptyState>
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
                        {/* A date or a time left moves down whole, never split. */}
                        {data.role === "received" ? `${offer.name} offered` : `To ${offer.name}`} ·{" "}
                        <span className="whitespace-nowrap">{dayIn(offer.createdAt, zone)}</span>
                        {live && timeLeft(offer.expiresAt) && (
                          <>
                            {" · "}
                            <span className="whitespace-nowrap">{timeLeft(offer.expiresAt)}</span>
                          </>
                        )}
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
                // Nothing here yet: the first step is the one black button.
                <ButtonLink variant="live" href="/listings">
                  My listings
                </ButtonLink>
              ) : (
                <ButtonLink variant="live" href="/marketplace">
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
      </Narrowing>

      <Pagination
        page={params.page}
        hasMore={from + OFFERS_PAGE_SIZE < data.total}
        hrefFor={(p) => `${base}${offersQuery(state, p === 1 ? { page: undefined, at: undefined } : { page: String(p), at: String(data.at) })}`}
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
      <strong className="font-semibold text-ink">
        <Said words={`${waiting}`}>{waiting} waiting on you</Said>
      </strong>
    </>
  );
}

