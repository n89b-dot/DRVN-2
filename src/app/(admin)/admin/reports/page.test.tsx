import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Reports' head counts every open report, whatever reason is chosen, and a
 * reason that leaves nothing says nothing matches (7.3b).
 */

type Call = { scope: string; reason?: string; page?: number };
const mocks = vi.hoisted(() => ({ answer: (() => ({ rows: [], total: 0, page: 0, hasMore: false })) as (call: Call) => unknown }));

vi.mock("server-only", () => ({}));
vi.mock("next/link", () => ({ default: ({ children }: { children: ReactNode }) => <a>{children}</a> }));
vi.mock("@/lib/admin/actions", () => ({ adminUnhideCar: vi.fn() }));
vi.mock("@/lib/admin/queries", () => ({
  REPORTS_PAGE_SIZE: 25,
  getReports: async (scope: string, opts: { reason?: string; page?: number } = {}) => mocks.answer({ scope, ...opts }),
}));
vi.mock("../_components/action-dialog", () => ({ ActionDialog: () => null }));
vi.mock("./open-reports-list", () => ({ OpenReportsList: () => <ul />, REASON_LABEL: { spam: "Spam", counterfeit: "Counterfeit" } }));

const { default: AdminReportsPage } = await import("./page");

const render = async (searchParams: Record<string, string> = {}) => {
  const html = renderToStaticMarkup(await AdminReportsPage({ searchParams: Promise.resolve(searchParams) }));
  return html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
};
const report = { id: "r1", created_at: new Date(Date.now() - 6 * 86_400_000).toISOString() };

beforeEach(() => {
  mocks.answer = () => ({ rows: [], total: 0, page: 0, hasMore: false });
});

describe("Reports' head (7.3b)", () => {
  it("with a reason chosen that has none, still says every open report, and that nothing matches", async () => {
    mocks.answer = (call) =>
      call.scope === "open" && !call.reason ? { rows: [report], total: 4, page: 0, hasMore: false } : { rows: [], total: 0, page: 0, hasMore: false };
    const text = await render({ reason: "counterfeit" });
    expect(text).toContain("4 open, oldest first.");
    expect(text).not.toContain("Nothing is waiting");
    expect(text).toContain("Nothing matches");
    expect(text).not.toContain("No open reports");
  });

  it("past the first page, still says how long the oldest has waited", async () => {
    mocks.answer = (call) =>
      call.scope === "open" ? { rows: call.page ? [{ id: "r30", created_at: new Date().toISOString() }] : [report], total: 30, page: call.page ?? 0, hasMore: false } : { rows: [], total: 0, page: 0, hasMore: false };
    expect(await render({ page: "1" })).toMatch(/30 open, oldest first\..* 6 0 1 2 3 4 5 6 7 8 9 days the oldest has waited/);
  });

  it("says Nothing is waiting only when no report is open", async () => {
    const text = await render();
    expect(text).toContain("Nothing is waiting.");
    expect(text).toContain("No open reports");
  });
});
