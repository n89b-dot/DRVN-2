import "server-only";

import type { createClient } from "@/lib/supabase/server";
import { reportError } from "@/lib/monitoring";

import { messageDealKey, type TimelineMessage } from "./conversation-timeline";
import { dealEvents, enquiryDeal, offerDeal, orderDeal, sortDeals, type Deal, type DealEvent, type EnquiryDealRow, type OfferDealRow, type OrderDealRow } from "./deals";

/**
 * Reads behind /messages. A conversation is one pair of people
 * (20260928140000); the orders and offers between them are its deals, and
 * each message says which deal it is about.
 */

type Supabase = Awaited<ReturnType<typeof createClient>>;

export const INBOX_PAGE_SIZE = 20;
const THREAD_WINDOW = 100;
const PHOTO_URL_SECONDS = 60 * 60;

export type InboxFilter = "all" | "unread" | "buying" | "selling";
export const INBOX_FILTERS: InboxFilter[] = ["all", "unread", "buying", "selling"];

export type Person = {
  id: string;
  name: string;
  firstName: string;
  username: string | null;
  avatar: string | null;
};

export type InboxRow = {
  id: string;
  person: Person;
  lastAt: string | null;
  preview: string;
  unread: number;
  deals: Deal[];
};

export type OpenQuestion = { id: string; listingId: string; listingTitle: string; body: string; createdAt: string };

type ProfileRow = { id: string; display_name: string | null; username: string | null; avatar_url: string | null };

export function toPerson(profile: ProfileRow | null | undefined, id: string, fallback?: string | null): Person {
  const name = profile?.display_name || (profile?.username ? `@${profile.username}` : null) || fallback || "DRVN member";
  const firstName = profile?.display_name?.split(/\s+/)[0] || (profile?.username ? `@${profile.username}` : name);
  return { id, name, firstName, username: profile?.username ?? null, avatar: profile?.avatar_url ?? null };
}

async function loadPeople(supabase: Supabase, ids: string[]): Promise<Map<string, ProfileRow>> {
  if (!ids.length) return new Map();
  const { data } = await supabase.from("profiles").select("id, display_name, username, avatar_url").in("id", ids);
  return new Map((data ?? []).map((p) => [p.id, p]));
}

const ORDER_COLUMNS =
  "id, status, buyer_id, seller_id, origin_offer_id, total_cents, is_collection, pickup_ready_at, created_at, shipped_at, delivered_at, completed_at, cancelled_at, refunded_at, updated_at, order_items(id, title, listing_id)";
const OFFER_COLUMNS =
  "id, status, buyer_id, listing_id, amount_cents, counter_amount_cents, created_at, countered_at, responded_at, updated_at, expires_at, round_count, ended_reason, listings!inner(id, title, seller_id, price_cents)";

type DealRows = { orders: OrderDealRow[]; offers: OfferDealRow[]; enquiries: EnquiryDealRow[] };

/** One listing a pair has messaged about with no offer or order
 *  (R-directcontact), from my_listing_enquiries. */
export type EnquiryTopicRow = {
  other_id: string;
  listing_id: string;
  last_at: string;
  title: string;
  seller_id: string;
  status: string;
  price_cents: number;
};

/**
 * Each of `others`' enquiry topics with `me`: one per listing, newest first,
 * and only a listing that is one of theirs.
 */
export function enquiriesByPerson(rows: EnquiryTopicRow[], me: string, others: string[]): Map<string, EnquiryDealRow[]> {
  const byPerson = new Map<string, EnquiryDealRow[]>(others.map((id) => [id, []]));
  const seen = new Set<string>();
  for (const row of [...rows].sort((a, b) => b.last_at.localeCompare(a.last_at))) {
    const bucket = byPerson.get(row.other_id);
    if (!bucket) continue;
    if (row.seller_id !== me && row.seller_id !== row.other_id) continue;
    const key = `${row.other_id}:${row.listing_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    bucket.push({
      listing_id: row.listing_id,
      seller_id: row.seller_id,
      title: row.title,
      status: row.status,
      price_cents: row.price_cents,
      at: row.last_at,
    });
  }
  return byPerson;
}

/**
 * Every order, offer and listing enquiry between `me` and each of `others`,
 * keyed by the other person. RLS already limits all three to deals the
 * reader is party to.
 */
export async function loadDealRows(
  supabase: Supabase,
  me: string,
  others: string[],
  { images = false }: { images?: boolean } = {},
): Promise<Map<string, DealRows>> {
  const byPerson = new Map<string, DealRows>(others.map((id) => [id, { orders: [], offers: [], enquiries: [] }]));
  if (!others.length) return byPerson;
  const list = others.join(",");

  const [ordersRes, offersBuyingRes, offersSellingRes, enquiriesRes] = await Promise.all([
    supabase
      .from("orders")
      .select(ORDER_COLUMNS)
      .or(`and(buyer_id.eq.${me},seller_id.in.(${list})),and(seller_id.eq.${me},buyer_id.in.(${list}))`)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("offers")
      .select(OFFER_COLUMNS)
      .eq("buyer_id", me)
      .in("listings.seller_id", others)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("offers")
      .select(OFFER_COLUMNS)
      .in("buyer_id", others)
      .eq("listings.seller_id", me)
      .order("created_at", { ascending: false })
      .limit(200),
    // R-directcontact: a listing asked about with no offer or order yet is a
    // deal too — in the inbox and its Buying/Selling filters, and in the
    // thread's composer. One row per listing over the pair's whole history
    // (20261107230000), so an old topic survives any number of newer
    // messages.
    supabase.rpc("my_listing_enquiries", { p_others: others }),
  ]);
  for (const res of [ordersRes, offersBuyingRes, offersSellingRes, enquiriesRes]) {
    if (res.error) reportError("[messages] deal lookup failed", res.error);
  }

  const orders = ordersRes.data ?? [];
  const offers = [...(offersBuyingRes.data ?? []), ...(offersSellingRes.data ?? [])];
  const enquiries = enquiriesByPerson(enquiriesRes.data ?? [], me, others);

  let orderImages = new Map<string, string>();
  let listingImages = new Map<string, string>();
  if (images) {
    const itemIds = orders.map((o) => o.order_items?.[0]?.id).filter((x): x is string => Boolean(x));
    const listingIds = [...new Set([...offers.map((f) => f.listing_id), ...[...enquiries.values()].flat().map((e) => e.listing_id)])];
    const [snapRes, listingRes] = await Promise.all([
      itemIds.length
        ? supabase.from("order_item_snapshot_images").select("order_item_id, url, position").in("order_item_id", itemIds).order("position")
        : Promise.resolve({ data: [] as { order_item_id: string; url: string; position: number }[] }),
      listingIds.length
        ? supabase.from("listing_images").select("listing_id, url, position").in("listing_id", listingIds).order("position")
        : Promise.resolve({ data: [] as { listing_id: string; url: string; position: number }[] }),
    ]);
    orderImages = new Map();
    for (const row of snapRes.data ?? []) if (!orderImages.has(row.order_item_id)) orderImages.set(row.order_item_id, row.url);
    listingImages = new Map();
    for (const row of listingRes.data ?? []) if (!listingImages.has(row.listing_id)) listingImages.set(row.listing_id, row.url);
  }

  for (const o of orders) {
    const other = o.buyer_id === me ? o.seller_id : o.buyer_id;
    const bucket = other ? byPerson.get(other) : undefined;
    if (!bucket) continue;
    const item = o.order_items?.[0];
    bucket.orders.push({
      id: o.id,
      status: o.status,
      buyer_id: o.buyer_id,
      seller_id: o.seller_id,
      origin_offer_id: o.origin_offer_id,
      total_cents: o.total_cents,
      is_collection: o.is_collection,
      pickup_ready_at: o.pickup_ready_at,
      created_at: o.created_at,
      shipped_at: o.shipped_at,
      delivered_at: o.delivered_at,
      completed_at: o.completed_at,
      cancelled_at: o.cancelled_at,
      refunded_at: o.refunded_at,
      updated_at: o.updated_at,
      title: item?.title ?? "Order",
      image: item ? orderImages.get(item.id) ?? null : null,
    });
  }

  for (const f of offers) {
    const listing = Array.isArray(f.listings) ? f.listings[0] : f.listings;
    if (!listing) continue;
    const other = f.buyer_id === me ? listing.seller_id : f.buyer_id;
    const bucket = byPerson.get(other);
    if (!bucket) continue;
    bucket.offers.push({
      id: f.id,
      status: f.status,
      buyer_id: f.buyer_id,
      seller_id: listing.seller_id,
      listing_id: f.listing_id,
      amount_cents: f.amount_cents,
      counter_amount_cents: f.counter_amount_cents,
      created_at: f.created_at,
      countered_at: f.countered_at,
      responded_at: f.responded_at,
      updated_at: f.updated_at,
      expires_at: f.expires_at,
      round_count: f.round_count,
      ended_reason: f.ended_reason,
      title: listing.title,
      asking_cents: listing.price_cents ?? null,
      image: listingImages.get(f.listing_id) ?? null,
    });
  }

  for (const [other, rows] of enquiries) {
    const bucket = byPerson.get(other);
    if (!bucket) continue;
    bucket.enquiries = rows.map((e) => ({ ...e, image: listingImages.get(e.listing_id) ?? null }));
  }

  return byPerson;
}

export function dealsFrom(rows: DealRows | undefined, me: string): Deal[] {
  if (!rows) return [];
  return sortDeals([
    ...rows.orders.map((o) => orderDeal(o, me)),
    ...rows.offers.map((f) => offerDeal(f, me)),
    ...(rows.enquiries ?? []).map((e) => enquiryDeal(e, me)),
  ]);
}

// ---------------------------------------------------------------------------
// Inbox
// ---------------------------------------------------------------------------

export async function loadInbox(
  supabase: Supabase,
  me: string,
  { filter, query, page }: { filter: InboxFilter; query: string; page: number },
): Promise<{ rows: InboxRow[]; total: number; page: number; hasMore: boolean; failed: boolean }> {
  const offset = (page - 1) * INBOX_PAGE_SIZE;
  const { data, error } = await supabase.rpc("list_conversations", {
    p_filter: filter,
    p_query: query || undefined,
    p_limit: INBOX_PAGE_SIZE,
    p_offset: offset,
  });
  if (error) {
    reportError("[messages] list_conversations failed", error);
    return { rows: [], total: 0, page, hasMore: false, failed: true };
  }
  const list = data ?? [];
  const total = Number(list[0]?.total_count ?? 0);
  const others = [...new Set(list.map((c) => c.counterparty_id))];
  const lastIds = list.map((c) => c.last_message_id).filter(Boolean);

  const [people, lastRes, dealRows] = await Promise.all([
    loadPeople(supabase, others),
    lastIds.length
      ? supabase.from("messages").select("id, sender_id, kind").in("id", lastIds)
      : Promise.resolve({ data: [] as { id: string; sender_id: string; kind: string }[] }),
    loadDealRows(supabase, me, others),
  ]);
  const lastById = new Map((lastRes.data ?? []).map((m) => [m.id, m]));

  const rows: InboxRow[] = list.map((c) => {
    const last = lastById.get(c.last_message_id);
    const preview = c.last_message_preview ?? "";
    return {
      id: c.id,
      person: toPerson(people.get(c.counterparty_id), c.counterparty_id),
      lastAt: c.last_message_at,
      preview: last?.sender_id === me && last.kind === "message" ? `You: ${preview}` : preview,
      unread: c.unread_count,
      deals: dealsFrom(dealRows.get(c.counterparty_id), me),
    };
  });

  return { rows, total, page, hasMore: offset + list.length < total, failed: false };
}

export async function loadOpenQuestions(supabase: Supabase): Promise<OpenQuestion[]> {
  const { data, error } = await supabase.rpc("seller_open_question_list", { p_limit: 5 });
  if (error) {
    reportError("[messages] seller_open_question_list failed", error);
    return [];
  }
  return (data ?? []).map((q) => ({ id: q.id, listingId: q.listing_id, listingTitle: q.listing_title, body: q.body, createdAt: q.created_at }));
}

// ---------------------------------------------------------------------------
// Thread
// ---------------------------------------------------------------------------

export type ThreadTarget = {
  /** Null until the first message between the two exists. */
  conversationId: string | null;
  otherId: string;
  /** When the route id was an order/offer: the deal to default the composer to. */
  dealKey: string | null;
};

/**
 * `/messages/[id]` accepts a conversation id — or, for old links and "Message
 * the seller" buttons, the order or offer id the conversation is about.
 */
export async function resolveThreadTarget(supabase: Supabase, me: string, id: string): Promise<ThreadTarget | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;

  const { data: conversation } = await supabase
    .from("conversations")
    .select("id, participant_a, participant_b")
    .eq("id", id)
    .maybeSingle();
  if (conversation) {
    const otherId = conversation.participant_a === me ? conversation.participant_b : conversation.participant_a;
    return { conversationId: conversation.id, otherId, dealKey: null };
  }

  let otherId: string | null = null;
  let dealKey: string | null = null;
  const { data: order } = await supabase.from("orders").select("id, buyer_id, seller_id").eq("id", id).maybeSingle();
  if (order && (order.buyer_id === me || order.seller_id === me)) {
    otherId = order.buyer_id === me ? order.seller_id : order.buyer_id;
    dealKey = `order:${order.id}`;
  } else {
    const { data: offer } = await supabase
      .from("offers")
      .select("id, buyer_id, listings!inner(seller_id)")
      .eq("id", id)
      .maybeSingle();
    const listing = offer ? (Array.isArray(offer.listings) ? offer.listings[0] : offer.listings) : null;
    if (offer && listing && (offer.buyer_id === me || listing.seller_id === me)) {
      otherId = offer.buyer_id === me ? listing.seller_id : offer.buyer_id;
      dealKey = `offer:${offer.id}`;
    }
  }
  if (!otherId || otherId === me) return null;

  const [a, b] = [me, otherId].sort();
  const { data: pair } = await supabase
    .from("conversations")
    .select("id")
    .eq("participant_a", a)
    .eq("participant_b", b)
    .maybeSingle();
  return { conversationId: pair?.id ?? null, otherId, dealKey };
}

/**
 * Review finding 17: a history link's place, as the thread's own "Earlier
 * messages" link writes it: the oldest message shown, by its time (the
 * database's, microseconds kept) and its id, `time|id`. The id is what tells
 * apart messages sent at the same instant (second review, finding 17); a
 * link written before it had one is a time alone. Anything else is no place at all: the page says so rather than quietly
 * showing, and reading as seen, the latest messages.
 */
const THREAD_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

const MESSAGE_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function threadPlace(message: { created_at: string; id: string }): string {
  return `${message.created_at}|${message.id}`;
}

function parseThreadBefore(value: unknown): { at: string; id: string | null } | null {
  if (typeof value !== "string") return null;
  const [at, id, ...rest] = value.split("|");
  if (rest.length || at.length > 40 || !THREAD_TIME.test(at) || !Number.isFinite(Date.parse(at))) return null;
  if (id !== undefined && !MESSAGE_ID.test(id)) return null;
  return { at, id: id ?? null };
}

export function validThreadBefore(value: unknown): value is string {
  return parseThreadBefore(value) !== null;
}

export type ThreadData = {
  person: Person;
  deals: Deal[];
  events: DealEvent[];
  messages: TimelineMessage[];
  hasEarlier: boolean;
  /** The place the "Earlier messages" link carries (threadPlace). */
  earliest: string | null;
  lastMessageDealKey: string | null;
  /** Raw offer rows, for the in-thread decision cards. */
  offers: OfferDealRow[];
  /** Review finding 17: the messages couldn't be read. `messages` is then
   *  empty because nothing was read, not because nothing was said, and
   *  nothing may be marked read from it. */
  messagesFailed: boolean;
};

export async function loadThread(
  supabase: Supabase,
  me: string,
  target: ThreadTarget,
  before?: string,
): Promise<ThreadData> {
  // A malformed place reads nothing (the page refuses it before this).
  const place = parseThreadBefore(before);
  const badPlace = before !== undefined && !place;
  let messagesQuery = target.conversationId && !badPlace
    ? supabase
        .from("messages")
        .select("id, sender_id, body, created_at, kind, attachments, order_id, offer_id, listing_id, read_at")
        .eq("conversation_id", target.conversationId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(THREAD_WINDOW)
    : null;
  // Earlier than that message in the order above, so a page starts at the
  // very next one even when several share its time. The parts are checked
  // (parseThreadBefore) before they go into the filter.
  if (messagesQuery && place) {
    messagesQuery = place.id
      ? messagesQuery.or(`created_at.lt."${place.at}",and(created_at.eq."${place.at}",id.lt.${place.id})`)
      : messagesQuery.lt("created_at", place.at);
  }

  const [people, dealRowsMap, messagesRes] = await Promise.all([
    loadPeople(supabase, [target.otherId]),
    loadDealRows(supabase, me, [target.otherId], { images: true }),
    messagesQuery ?? Promise.resolve({ data: [] as never[], error: null }),
  ]);
  const messagesFailed = badPlace || Boolean(messagesRes.error);
  if (messagesRes.error) reportError("[messages] thread load failed", messagesRes.error);

  const rowsDesc = (messagesRes.data ?? []) as {
    id: string;
    sender_id: string;
    body: string;
    created_at: string;
    kind: string;
    attachments: string[];
    order_id: string | null;
    offer_id: string | null;
    listing_id: string | null;
    read_at: string | null;
  }[];

  // Private photos → short-lived signed URLs, one call for the window.
  const paths = [...new Set(rowsDesc.flatMap((m) => m.attachments ?? []))];
  const signed = new Map<string, string>();
  if (paths.length) {
    const { data, error } = await supabase.storage.from("message-photos").createSignedUrls(paths, PHOTO_URL_SECONDS);
    if (error) reportError("[messages] photo signing failed", error);
    for (const entry of data ?? []) if (entry.path && entry.signedUrl) signed.set(entry.path, entry.signedUrl);
  }

  const messages: TimelineMessage[] = [...rowsDesc].reverse().map((m) => ({
    id: m.id,
    sender_id: m.sender_id,
    body: m.body,
    created_at: m.created_at,
    kind: m.kind === "event" ? "event" : "message",
    dealKey: messageDealKey(m),
    photos: (m.attachments ?? []).map((p) => signed.get(p)).filter((u): u is string => Boolean(u)),
    read_at: m.read_at,
  }));

  const person = toPerson(people.get(target.otherId), target.otherId);
  const rows = dealRowsMap.get(target.otherId);
  // Listing enquiries come with the deal rows (loadDealRows), across the
  // whole history, so the seller can answer in the same conversation.
  const deals = dealsFrom(rows, me);
  const events = dealEvents(rows?.orders ?? [], rows?.offers ?? [], me, person.firstName);
  // Only events inside the loaded window (or all, when the whole history is here).
  const hasEarlier = rowsDesc.length === THREAD_WINDOW;
  const earliest = messages[0] ? threadPlace(messages[0]) : null;
  // Events go by time alone.
  const windowStart = hasEarlier ? messages[0].created_at : null;
  const latestEnd = place?.at ?? null;
  const visibleEvents = events.filter(
    (e) => (!windowStart || e.at >= windowStart) && (!latestEnd || e.at < latestEnd),
  );

  return {
    person,
    deals,
    events: visibleEvents,
    messages,
    hasEarlier,
    earliest,
    lastMessageDealKey: [...messages].reverse().find((m) => m.kind === "message")?.dealKey ?? null,
    offers: rows?.offers ?? [],
    messagesFailed,
  };
}

/** The messages a read of the thread showed the member that they haven't
 *  read yet: sent to them, unread. Only these are marked read. */
export function unreadShown(thread: Pick<ThreadData, "messages" | "messagesFailed">, me: string): string[] {
  if (thread.messagesFailed) return [];
  return thread.messages.filter((m) => m.sender_id !== me && !m.read_at).map((m) => m.id);
}

/**
 * Review finding 17: opening a conversation is the read receipt for the
 * messages it showed — the ones read successfully, by id. A message that
 * arrives after the read, or an older one not loaded, stays unread.
 */
export async function markConversationRead(
  supabase: Supabase,
  me: string,
  conversationId: string,
  ids: string[],
): Promise<void> {
  if (!ids.length) return;
  const { error } = await supabase
    .from("messages")
    .update({ read_at: new Date().toISOString() })
    .eq("conversation_id", conversationId)
    .eq("recipient_id", me)
    .is("read_at", null)
    .in("id", ids);
  if (error) reportError("[messages] mark read failed", { conversationId, error });
}
