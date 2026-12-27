import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/messages",
  useSearchParams: () => new URLSearchParams(),
}));

const { InboxPane, parseInboxParams } = await import("./inbox-pane");

type Pane = Parameters<typeof InboxPane>[0];
// No unanswered questions, and the list is handed in already read.
const supabase = { rpc: async () => ({ data: [], error: null }) } as unknown as Pane["supabase"];
const nothing = { rows: [], total: 0, page: 1, hasMore: false, failed: false };
const draw = async (raw: Parameters<typeof parseInboxParams>[0]) =>
  renderToStaticMarkup(await InboxPane({ supabase, me: "me", params: parseInboxParams(raw), loaded: nothing }));

describe("Messages with nothing in it (C2)", () => {
  it("brand new: the first step is the one black button, and the second is grey", async () => {
    const html = await draw({});
    expect(html).toContain("No conversations yet");
    expect(html).toMatch(/<a class="btn btn--live" href="\/marketplace">Browse the marketplace<\/a>/);
    expect(html).toMatch(/<a class="btn" href="\/listings">Your listings<\/a>/);
    expect(html.match(/btn--live/g)).toHaveLength(1);
  });

  it("empty under a search or a filter: the way out stays grey", async () => {
    for (const raw of [{ q: "coilovers" }, { filter: "unread" }]) {
      const html = await draw(raw);
      expect(html).toMatch(/<a class="btn" href="\/messages">Show all conversations<\/a>/);
      expect(html).not.toContain("btn--live");
    }
  });
});
