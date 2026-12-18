import { beforeEach, describe, expect, it, vi } from "vitest";

const resolveThreadTarget = vi.fn();
const loadConversationPane = vi.fn();
const readInbox = vi.fn();

const redirect = vi.fn((path: string) => {
  throw new Error(`redirect:${path}`);
});
vi.mock("next/navigation", () => ({ redirect }));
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
  inboxQuery: (_params: unknown, overrides: Record<string, string>) => `?peek=${overrides.peek}`,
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
    await MessagesPage({ searchParams: Promise.resolve({ peek: "conv-1" }) });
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

const newer = { ...row, id: "conv-2", person: { ...person, id: "marisol", name: "Marisol", firstName: "Marisol" } };

describe("review finding 2: the conversation beside the list stays put for the visit", () => {
  beforeEach(() => {
    redirect.mockClear();
    resolveThreadTarget.mockReset();
    loadConversationPane.mockReset().mockResolvedValue({ person, pane: null });
    readInbox.mockReset();
  });

  it("pins the newest conversation in the address before anything can be typed in it", async () => {
    readInbox.mockResolvedValue({ rows: [row], total: 1, page: 1, hasMore: false, failed: false });
    await expect(MessagesPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect:/messages?peek=conv-1");
    expect(loadConversationPane).not.toHaveBeenCalled();
  });

  it("a newer message elsewhere moves the list, never the pinned conversation", async () => {
    // Marisol wrote since; her conversation is now first in the list.
    readInbox.mockResolvedValue({ rows: [newer, row], total: 2, page: 1, hasMore: false, failed: false });
    await MessagesPage({ searchParams: Promise.resolve({ peek: "conv-1" }) });
    expect(redirect).not.toHaveBeenCalled();
    expect(loadConversationPane).toHaveBeenCalledTimes(1);
    expect(loadConversationPane.mock.calls[0][0]).toMatchObject({
      target: { conversationId: "conv-1", otherId: "kaito" },
      routeId: "conv-1",
      open: false,
    });
    expect(resolveThreadTarget).not.toHaveBeenCalled();
  });

  it("keeps the pinned conversation when the list no longer shows it", async () => {
    readInbox.mockResolvedValue({ rows: [newer], total: 1, page: 1, hasMore: false, failed: false });
    resolveThreadTarget.mockResolvedValue({ conversationId: "conv-1", otherId: "kaito", dealKey: null });
    await MessagesPage({ searchParams: Promise.resolve({ peek: "conv-1" }) });
    expect(redirect).not.toHaveBeenCalled();
    expect(loadConversationPane.mock.calls[0][0]).toMatchObject({ target: { conversationId: "conv-1" }, open: false });
  });

  it("a pin that isn't one of the member's conversations falls back to the newest", async () => {
    readInbox.mockResolvedValue({ rows: [row], total: 1, page: 1, hasMore: false, failed: false });
    resolveThreadTarget.mockResolvedValue(null);
    await expect(
      MessagesPage({ searchParams: Promise.resolve({ peek: "00000000-0000-4000-8000-000000000000" }) }),
    ).rejects.toThrow("redirect:/messages?peek=conv-1");
    expect(loadConversationPane).not.toHaveBeenCalled();
  });
});
