import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";

/**
 * Review finding 17: a conversation link whose history place isn't one
 * reads nothing and marks nothing read; it says so, with the way back to
 * the latest. Old links (by order or offer) keep a real place only.
 */

const mocks = vi.hoisted(() => ({
  resolve: vi.fn(),
  pane: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("notFound");
  },
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/lib/supabase/page-context", () => ({
  getPageClient: async () => ({}),
  getViewer: async () => ({ id: "me" }),
}));
vi.mock("@/lib/shell-counts", () => ({ readUnreadMessages: async () => 2 }));
vi.mock("@/features/commerce/conversations", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/features/commerce/conversations")>();
  return { validThreadBefore: real.validThreadBefore, resolveThreadTarget: mocks.resolve };
});
vi.mock("../conversation-pane", () => ({ loadConversationPane: mocks.pane }));
vi.mock("../messages-head", () => ({ MessagesHead: () => <p>Messages</p> }));
vi.mock("../inbox-pane", () => ({
  InboxPane: () => <ul>inbox</ul>,
  inboxQuery: (_params: unknown, extra: Record<string, string | undefined> = {}) => {
    const query = new URLSearchParams(Object.entries(extra).filter((e): e is [string, string] => Boolean(e[1]))).toString();
    return query ? `?${query}` : "";
  },
  parseInboxParams: () => ({}),
}));

const { default: ConversationPage } = await import("./page");

const C1 = "11111111-1111-4111-8111-111111111111";

function render(id: string, search: Record<string, string>) {
  return ConversationPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve(search) });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.resolve.mockResolvedValue({ conversationId: C1, otherId: "them", dealKey: "offer:o1" });
  mocks.pane.mockResolvedValue({ person: { name: "Sam Lee" }, pane: <div>pane</div> });
});

it("an invalid history place loads and acknowledges nothing, and says so", async () => {
  const html = renderToStaticMarkup(await render(C1, { before: "yesterday" }));
  expect(mocks.resolve).not.toHaveBeenCalled();
  expect(mocks.pane).not.toHaveBeenCalled();
  expect(html).toContain("We couldn&#x27;t find those messages");
  expect(html).toContain("Nothing was marked as read.");
  expect(html).toContain(`href="/messages/${C1}"`);
});

it("an old link by order keeps a real history place on the way to the conversation", async () => {
  const before = "2026-12-18T10:00:00.123456+00:00";
  await expect(render("order-1", { before })).rejects.toThrow(
    `redirect:/messages/${C1}?about=offer%3Ao1&before=${encodeURIComponent(before)}`,
  );
});

it("an old link by order with an invalid place is refused, not sent to the latest", async () => {
  await render("order-1", { before: "nope" });
  expect(mocks.resolve).not.toHaveBeenCalled();
});

it("a real history place opens the conversation there", async () => {
  const before = "2026-12-18T10:00:00Z";
  renderToStaticMarkup(await render(C1, { before }));
  expect(mocks.pane).toHaveBeenCalledWith(expect.objectContaining({ before, open: true }));
});
