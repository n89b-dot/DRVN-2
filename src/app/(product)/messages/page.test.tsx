import { beforeEach, describe, expect, it, vi } from "vitest";

const resolveThreadTarget = vi.fn();
const loadConversationPane = vi.fn();
const readInbox = vi.fn();

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/supabase/page-context", () => ({
  getPageClient: async () => ({}),
  getViewer: async () => ({ id: "me" }),
}));
vi.mock("@/lib/shell-counts", () => ({ readUnreadMessages: async () => 0 }));
vi.mock("@/features/commerce/conversations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/commerce/conversations")>()),
  resolveThreadTarget,
}));
vi.mock("./inbox-pane", () => ({
  InboxPane: () => null,
  parseInboxParams: () => ({ filter: "all", query: "", page: 1 }),
  readInbox,
}));
vi.mock("./conversation-pane", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./conversation-pane")>()),
  loadConversationPane,
}));

const { default: MessagesPage } = await import("./page");

const person = { id: "kaito", name: "Kaito", firstName: "Kaito", username: "kaito", avatar: null };
const row = { id: "conv-1", person, lastAt: null, preview: "", unread: 0, deals: [] };

describe("the peek beside the inbox opens the newest conversation from its own row (Tuner pages 4)", () => {
  beforeEach(() => {
    resolveThreadTarget.mockReset();
    loadConversationPane.mockReset().mockResolvedValue({ person, pane: null });
    readInbox.mockReset();
  });

  it("targets the row's conversation and person, marks nothing read, and makes no second read for it", async () => {
    readInbox.mockResolvedValue({ rows: [row], total: 1, page: 1, hasMore: false, failed: false });
    await MessagesPage({ searchParams: Promise.resolve({}) });
    expect(loadConversationPane).toHaveBeenCalledTimes(1);
    expect(loadConversationPane.mock.calls[0][0]).toMatchObject({
      me: "me",
      target: { conversationId: "conv-1", otherId: "kaito", dealKey: null },
      routeId: "conv-1",
      open: false,
    });
    expect(resolveThreadTarget).not.toHaveBeenCalled();
  });

  it("an empty or failed inbox opens nothing", async () => {
    readInbox.mockResolvedValue({ rows: [], total: 0, page: 1, hasMore: false, failed: false });
    await MessagesPage({ searchParams: Promise.resolve({}) });
    readInbox.mockResolvedValue({ rows: [row], total: 1, page: 1, hasMore: false, failed: true });
    await MessagesPage({ searchParams: Promise.resolve({}) });
    expect(loadConversationPane).not.toHaveBeenCalled();
    expect(resolveThreadTarget).not.toHaveBeenCalled();
  });
});
