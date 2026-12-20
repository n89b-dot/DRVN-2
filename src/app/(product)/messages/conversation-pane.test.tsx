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
