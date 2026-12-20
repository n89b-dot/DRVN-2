import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The case queue's head says the whole queue's own counts, whatever the
 * filter: the rows are filtered and stop at 100. A filter that leaves no
 * rows says nothing matches, not that the queue is clear (7.3a).
 */

type Row = Record<string, unknown>;
const mocks = vi.hoisted(() => ({
  rows: [] as Row[],
  head: { open: 0, unclaimed: 0, resolved: 0, oldestOpenAt: null as string | null },
}));

vi.mock("@/lib/admin/guard", () => ({ requireAdminRead: async () => ({ userId: "admin-1", role: "admin" }) }));
vi.mock("@/lib/admin/queries", () => ({
  OPS_CASE_ROWS: 100,
  listOpsCases: async () => mocks.rows,
  getCaseHeadline: async () => mocks.head,
}));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("./case-controls", () => ({ CaseControls: () => <span /> }));

const { default: AdminCasesPage } = await import("./page");

const render = async (searchParams: { view?: string; kind?: string } = {}) => {
  const html = renderToStaticMarkup(await AdminCasesPage({ searchParams: Promise.resolve(searchParams) }));
  return html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
};

const row = (n: number, over: Row = {}): Row => ({
  id: `case-${n}`,
  kind: "dispute",
  status: "open",
  priority: "normal",
  assignedTo: null,
  assignedName: null,
  orderId: `order-${n}`,
  reportId: null,
  summary: "item_not_received",
  labels: [],
  openedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
  subject: `Part ${n}`,
  href: `/admin/orders/order-${n}`,
  ...over,
});

beforeEach(() => {
  mocks.rows = [];
  mocks.head = { open: 0, unclaimed: 0, resolved: 0, oldestOpenAt: null };
});

describe("the case queue's head (7.3a)", () => {
  it("says every open case past the 100 rows shown, and how long the oldest has waited, even when it isn't among them", async () => {
    mocks.rows = Array.from({ length: 100 }, (_, n) => row(n, { priority: "high" }));
    mocks.head = { open: 140, unclaimed: 37, resolved: 9, oldestOpenAt: new Date(Date.now() - 12 * 86_400_000).toISOString() };
    const text = await render();
    expect(text).toContain("140 open, 37 unclaimed.");
    expect(text).not.toContain("100 open");
    // The figure's readout: its value for a screen reader, then its unit.
    expect(text).toMatch(/ 12 0 1 2 3 4 5 6 7 8 9 .* days the oldest has waited/);
    expect(text).toContain("The first 100, high priority first, then the oldest.");
  });

  it("on Mine with none of your own, still says what is open, and that nothing matches", async () => {
    mocks.head = { open: 3, unclaimed: 1, resolved: 0, oldestOpenAt: new Date(Date.now() - 86_400_000).toISOString() };
    const text = await render({ view: "mine" });
    expect(text).toContain("3 open, 1 unclaimed.");
    expect(text).not.toContain("Nothing is open");
    expect(text).toContain("Nothing matches");
    expect(text).not.toContain("No cases here");
  });

  it("on Disputes, says the whole queue's count, not the filtered rows'", async () => {
    mocks.rows = [row(1)];
    mocks.head = { open: 5, unclaimed: 5, resolved: 0, oldestOpenAt: new Date(Date.now() - 86_400_000).toISOString() };
    expect(await render({ kind: "dispute" })).toContain("5 open, 5 unclaimed.");
  });

  it("on Resolved, says the real count", async () => {
    mocks.rows = [row(1, { status: "resolved" })];
    mocks.head = { open: 0, unclaimed: 0, resolved: 412, oldestOpenAt: null };
    expect(await render({ view: "resolved" })).toContain("412 resolved.");
  });

  it("says Nothing is open, and the queue is clear, only when nothing is", async () => {
    const text = await render();
    expect(text).toContain("Nothing is open.");
    expect(text).toContain("No cases here");
    expect(text).not.toContain("the oldest has waited");
  });
});
