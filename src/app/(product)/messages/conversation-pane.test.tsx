import { beforeEach, expect, it, vi } from "vitest";

/**
 * Review finding 17: the conversation pane reads the thread first, then
 * marks read only the unread messages that read returned. A failed read
 * marks nothing (messages or notices); a peek marks nothing at all.
 */

const mocks = vi.hoisted(() => ({
  thread: vi.fn(),
  markRead: vi.fn(),
  markNotices: vi.fn(),
  order: [] as string[],
}));

vi.mock("@/features/commerce/conversations", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/features/commerce/conversations")>();
  return {
    unreadShown: real.unreadShown,
    loadThread: async (...args: unknown[]) => {
      mocks.order.push("read");
      return mocks.thread(...args);
    },
    markConversationRead: async (...args: unknown[]) => {
      mocks.order.push("mark");
      return mocks.markRead(...args);
    },
  };
});
vi.mock("@/lib/notifications-read", () => ({ markNotificationsReadForPage: mocks.markNotices }));
vi.mock("@/lib/viewer-timezone-server", () => ({ readerTimeZone: async () => "UTC" }));
vi.mock("@/components/commerce", () => ({ ConversationHead: () => null, DealCard: () => null }));
vi.mock("./[id]/thread-view", () => ({ ThreadView: () => null }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("./[id]/person-more", () => ({ PersonMore: () => null }));

const { loadConversationPane } = await import("./conversation-pane");

const ME = "me";
const message = (id: string, over: Record<string, unknown> = {}) => ({
  id, sender_id: "them", body: "hi", created_at: "2026-12-18T10:00:00Z", kind: "message", dealKey: null, photos: [], read_at: null, ...over,
});
const thread = (over: Record<string, unknown> = {}) => ({
  person: { id: "them", name: "Sam Lee", firstName: "Sam", username: "sam", avatar: null },
  deals: [],
  events: [],
  messages: [message("m1"), message("m2", { sender_id: ME }), message("m3", { read_at: "2026-12-18T10:01:00Z" }), message("m4")],
  hasEarlier: false,
  earliest: null,
  lastMessageDealKey: null,
  offers: [],
  messagesFailed: false,
  ...over,
});
const target = { conversationId: "c1", otherId: "them", dealKey: "offer:o1" };

function pane(open: boolean, before?: string) {
  return loadConversationPane({ supabase: {} as never, me: ME, target, routeId: "c1", before, open });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.order.length = 0;
  mocks.thread.mockResolvedValue(thread());
});

it("marks read only the unread messages the read returned, after the read", async () => {
  await pane(true);
  expect(mocks.order).toEqual(["read", "mark"]);
  expect(mocks.markRead).toHaveBeenCalledWith({}, ME, "c1", ["m1", "m4"]);
  expect(mocks.markNotices).toHaveBeenCalledWith({}, ME, ["/offers/o1"]);
});

it("a failed read marks no message and no notice read", async () => {
  mocks.thread.mockResolvedValue(thread({ messages: [], messagesFailed: true }));
  await pane(true);
  expect(mocks.markRead).toHaveBeenCalledWith({}, ME, "c1", []);
  expect(mocks.markNotices).not.toHaveBeenCalled();
});

it("a preview never acknowledges messages", async () => {
  await pane(false);
  expect(mocks.markRead).not.toHaveBeenCalled();
  expect(mocks.markNotices).not.toHaveBeenCalled();
});

/**
 * An offer the reader is answering inside a conversation knows how many
 * offers they have left on the part, as its own page does: the pane reads
 * it (one read, with the read receipt) and hands it to the card.
 */
const offerRow = (over: Record<string, unknown> = {}) => ({
  id: "f1", status: "countered", buyer_id: ME, seller_id: "them", listing_id: "part-1", amount_cents: 8000, counter_amount_cents: 9500,
  created_at: "2026-12-18T09:00:00Z", countered_at: "2026-12-18T09:30:00Z", responded_at: null, updated_at: "2026-12-18T09:30:00Z",
  expires_at: null, round_count: 2, title: "Garrett turbo", asking_cents: 10000, ...over,
});
const dealFor = (id: string) => ({ key: `offer:${id}`, kind: "offer", id, title: "Garrett turbo", active: true, tone: "move", side: "buying", label: "Countered $95", href: `/offers/${id}`, amountCents: 9500, status: "countered", image: null, action: null, at: "" });

/** A client whose only read is offer_rounds, counted. */
function roundsClient(rows: { listing_id: string }[]) {
  const reads: string[] = [];
  const query: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in"]) query[method] = () => query;
  query.then = (resolve: (value: unknown) => void) => resolve({ data: rows, error: null });
  return { reads, client: { from: (table: string) => { reads.push(table); return query; } } };
}

type Shown = { liveOffers: { id: string; buyerOffersLeft?: number }[] };
function shownOffers(node: unknown): Shown["liveOffers"] | null {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = shownOffers(child);
      if (found) return found;
    }
    return null;
  }
  const props = (node as { props?: Record<string, unknown> }).props;
  if (!props) return null;
  if (Array.isArray(props.liveOffers)) return props.liveOffers as Shown["liveOffers"];
  return shownOffers(props.children);
}

it("a counter the reader is answering carries their offers left on that part", async () => {
  mocks.thread.mockResolvedValue(thread({ offers: [offerRow()], deals: [dealFor("f1")] }));
  const { client, reads } = roundsClient([{ listing_id: "part-1" }, { listing_id: "part-1" }, { listing_id: "part-1" }]);
  const { pane: drawn } = await loadConversationPane({ supabase: client as never, me: ME, target, routeId: "c1", open: true });
  expect(shownOffers(drawn)).toEqual([expect.objectContaining({ id: "f1", buyerOffersLeft: 0 })]);
  expect(reads).toEqual(["offer_rounds"]);
});

it("reads no count for an offer the reader received, or one still waiting on the seller", async () => {
  mocks.thread.mockResolvedValue(
    thread({
      offers: [offerRow({ id: "f2", buyer_id: "them", seller_id: ME }), offerRow({ id: "f3", status: "open", counter_amount_cents: null })],
      deals: [dealFor("f2"), dealFor("f3")],
    }),
  );
  const { client, reads } = roundsClient([]);
  const { pane: drawn } = await loadConversationPane({ supabase: client as never, me: ME, target, routeId: "c1", open: true });
  expect(shownOffers(drawn)?.map((offer) => offer.buyerOffersLeft)).toEqual([undefined, undefined]);
  expect(reads).toEqual([]);
});
