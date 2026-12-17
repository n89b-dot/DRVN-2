import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Copyright's head says how long the oldest open notice has waited on every
 * page of the list, not only the first: open notices come oldest first, so
 * the oldest is the first page's first row (7.3b).
 */

type Notice = Record<string, unknown>;
const mocks = vi.hoisted(() => ({ open: [] as Notice[][], asked: [] as { scope: string; page: number }[] }));

vi.mock("server-only", () => ({}));
vi.mock("next/link", () => ({ default: ({ children }: { children: ReactNode }) => <a>{children}</a> }));
vi.mock("@/lib/admin/actions", () => ({ adminCopyrightTakedown: vi.fn(), adminRejectCopyrightNotice: vi.fn() }));
vi.mock("@/lib/admin/copyright", () => ({
  getCopyrightNotices: async (scope: string, page = 0) => {
    mocks.asked.push({ scope, page });
    if (scope !== "open") return { rows: [], total: 0, hasMore: false };
    const total = mocks.open.reduce((sum, rows) => sum + rows.length, 0);
    return { rows: mocks.open[page] ?? [], total, hasMore: page < mocks.open.length - 1 };
  },
}));
vi.mock("@/lib/copyright/hosts", () => ({ copyrightHosts: () => [] }));
vi.mock("@/lib/copyright/notice", () => ({ takedownTargets: () => ({ listingIds: [], mediaUrls: [], other: [] }) }));
vi.mock("../_components/action-dialog", () => ({ ActionDialog: () => null }));

const { default: AdminCopyrightPage } = await import("./page");

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const notice = (id: string, days: number): Notice => ({
  id,
  created_at: daysAgo(days),
  status: "open",
  claimant_name: "A rights holder",
  claimant_email: "claims@example.test",
  work_description: "A photograph",
  content_urls: [],
  takedown: null,
  rejection_reason: null,
});

const render = async (searchParams: Record<string, string> = {}) => {
  const html = renderToStaticMarkup(await AdminCopyrightPage({ searchParams: Promise.resolve(searchParams) }));
  return html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
};

beforeEach(() => {
  mocks.asked = [];
  // Oldest first: the first page holds the 9-day-old notice.
  mocks.open = [[notice("n1", 9), notice("n2", 5)], [notice("n3", 1)]];
});

describe("Copyright's head (7.3b)", () => {
  it("on the first page, says how long the oldest has waited", async () => {
    expect(await render()).toMatch(/3 notices open, oldest first\..* 9 0 1 2 3 4 5 6 7 8 9 days the oldest has waited/);
  });

  it("past the first page, still says the oldest's wait, read from the first page", async () => {
    const text = await render({ page: "1" });
    expect(text).toMatch(/3 notices open, oldest first\..* 9 0 1 2 3 4 5 6 7 8 9 days the oldest has waited/);
    expect(mocks.asked).toContainEqual({ scope: "open", page: 0 });
  });

  it("says Nothing is waiting, with no wait, when no notice is open", async () => {
    mocks.open = [];
    const text = await render();
    expect(text).toContain("Nothing is waiting.");
    expect(text).not.toContain("the oldest has waited");
  });
});
