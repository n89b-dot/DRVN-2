import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

/**
 * The audit log's head never gives the length of a list that stops at 50 as
 * the number of operations awaiting reconciliation (7.3b).
 */

const mocks = vi.hoisted(() => ({ open: [] as unknown[], asked: 0 }));

vi.mock("next/link", () => ({ default: ({ children }: { children: ReactNode }) => <a>{children}</a> }));
vi.mock("@/lib/admin/actions", () => ({ adminReconcileOperation: vi.fn() }));
vi.mock("@/lib/admin/queries", () => ({
  AUDIT_PAGE_SIZE: 50,
  getAuditLog: async () => ({ rows: [], hasMore: false }),
  getOpenOperations: async (limit: number) => {
    mocks.asked = limit;
    return mocks.open.slice(0, limit);
  },
}));
vi.mock("../_components/action-dialog", () => ({ ActionDialog: () => null }));

const { default: AdminAuditPage } = await import("./page");

const op = (i: number) => ({
  id: i, operationId: `op-${i}`, action: "payout.transfer", subjectType: "order", subjectId: `o-${i}`, orderId: null,
  reason: "r", requestedAt: "2026-11-01T00:00:00Z", actorId: "admin-1", actor: null, phases: [], known: "",
});
const render = async () => {
  const html = renderToStaticMarkup(await AdminAuditPage({ searchParams: Promise.resolve({}) }));
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
};

describe("the audit log's head (7.3b)", () => {
  it("says more than 50 when more are open than the list shows", async () => {
    mocks.open = Array.from({ length: 80 }, (_, i) => op(i));
    const text = await render();
    expect(mocks.asked).toBe(51);
    expect(text).toContain("More than 50 operations need reconciling,");
    expect(text).not.toContain("51 operations");
  });

  it("says the exact number when the list holds them all", async () => {
    mocks.open = Array.from({ length: 3 }, (_, i) => op(i));
    expect(await render()).toContain("3 operations need reconciling,");
  });
});
