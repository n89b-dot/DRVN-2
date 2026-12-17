import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Payments' head says everything stuck from each queue's own count, leaving
 * out any that is zero, and its section labels say each queue's total, not
 * the length of a list that stops at 100 (7.3b).
 */

const mocks = vi.hoisted(() => ({ ops: {} as Record<string, unknown> }));

vi.mock("next/link", () => ({ default: ({ children }: { children: ReactNode }) => <a>{children}</a> }));
vi.mock("@/lib/admin/queries", () => ({ getPaymentsOps: async () => mocks.ops }));
vi.mock("../_components/action-dialog", () => ({
  ActionDialog: () => null,
}));
vi.mock("../_components/payload-viewer", () => ({ PayloadViewer: () => null }));

// The server action, with its collaborators stubbed.
vi.mock("@/lib/admin/guard", () => ({ getAdminContext: vi.fn() }));
vi.mock("@/lib/admin/audit", () => ({ auditedAction: vi.fn(), RefusedOperationError: class extends Error {} }));
vi.mock("@/lib/payments/late-refund-recovery", () => ({ verifyLateRefundRecovery: vi.fn() }));
vi.mock("@/lib/revalidate", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/money-worker", () => ({ runMoneyWorkerPass: vi.fn() }));
vi.mock("@/lib/payments/refunds", () => ({ refundOrder: vi.fn() }));
vi.mock("@/lib/payments/settlement", () => ({ markWebhookEventProcessed: vi.fn() }));
vi.mock("@/lib/payments/webhook-failures", () => ({ recordWebhookFailure: vi.fn() }));
vi.mock("@/lib/admin/replay-webhook", () => ({ dispatchRecordedWebhookEvent: vi.fn() }));
vi.mock("@/lib/admin/alerts", () => ({ sendAdminAlert: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

const { default: AdminPaymentsPage } = await import("./page");

const zero = { pipeline: 0, stuckTransfers: 0, stuckCarryPayouts: 0, refundOps: 0, failingRefunds: 0, alertBacklog: 0 };
const empty = { recoveries: [], searched: { recoveries: 0, intents: 0, carry: 0, refundOps: 0 }, openRecoveryTotal: 0, totals: zero, stuckIntents: [], stuckCarryPayouts: [], refundOps: [], alertBacklog: [], recentEvents: [] };

const render = async (searchParams: { q?: string } = {}) => {
  const html = renderToStaticMarkup(await AdminPaymentsPage({ searchParams: Promise.resolve(searchParams) }));
  return html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
};

beforeEach(() => {
  mocks.ops = { ...empty };
});

describe("Payments' head (7.3b)", () => {
  it("says a seller credit payout given up on is stuck, though no recovery or transfer is", async () => {
    mocks.ops = { ...empty, totals: { ...zero, stuckCarryPayouts: 1 } };
    const text = await render();
    expect(text).toContain("1 seller credit payout given up on .");
    expect(text).not.toContain("Nothing is stuck");
  });

  it("says each stuck thing, leaving out what is zero", async () => {
    mocks.ops = { ...empty, openRecoveryTotal: 2, totals: { ...zero, stuckTransfers: 140, failingRefunds: 1 } };
    expect(await render()).toContain("2 recovery cases open , 140 payouts stuck and 1 refund failed.");
  });

  it("says Nothing is stuck only when every count is zero", async () => {
    expect(await render()).toContain("Nothing is stuck.");
  });

  it("labels each section with its queue's total, and how many are shown when the list stops short", async () => {
    const intent = (i: number) => ({ id: `t${i}`, order_id: `o${i}`, seller_id: null, seller: null, orderTitle: "Order", status: "holding", amount_cents: 100, currency: "USD", created_at: "2026-11-01T00:00:00Z", updated_at: "2026-11-01T00:00:00Z" });
    mocks.ops = { ...empty, totals: { ...zero, pipeline: 612 }, stuckIntents: Array.from({ length: 100 }, (_, i) => intent(i)) };
    const text = await render();
    expect(text).toContain("Transfer pipeline: 612, 100 shown");
  });

  it("with a search that leaves no rows, says nothing matches rather than all clear, with a way back", async () => {
    mocks.ops = {
      ...empty,
      openRecoveryTotal: 3,
      searched: { recoveries: 3, intents: 7, carry: 1, refundOps: 4 },
      totals: { pipeline: 7, stuckTransfers: 2, stuckCarryPayouts: 1, refundOps: 4, failingRefunds: 1, alertBacklog: 5 },
    };
    const text = await render({ q: "zzz" });
    for (const allClear of ["Nothing open", "No held or stuck transfers", "No stuck credit payouts", "No refund operations in flight", "Nothing undelivered"]) {
      expect(text).not.toContain(allClear);
    }
    expect(text.match(/Nothing matches/g)?.length).toBe(5);
    expect(text).toContain("None of the 3 here matches “zzz”.");
    expect(text).toContain("Refund operations: 4 not completed, 0 shown");
    expect(text.match(/Clear the search/g)?.length).toBe(5);
  });

  it("says when a search looked only within the rows the list read, and that a full order id finds any", async () => {
    mocks.ops = { ...empty, searched: { recoveries: 0, intents: 100, carry: 0, refundOps: 0 }, totals: { ...zero, pipeline: 612 } };
    const text = await render({ q: "brembo" });
    expect(text).toContain("Only 100 of the 612 here were searched, and none matches “brembo”. A full order id finds any of them.");
    expect(text).not.toContain("None of the 612 here matches");
  });

  it("with a search and empty queues, keeps the all-clear words", async () => {
    const text = await render({ q: "zzz" });
    for (const allClear of ["Nothing open", "No held or stuck transfers", "No stuck credit payouts", "No refund operations in flight", "Nothing undelivered"]) {
      expect(text).toContain(allClear);
    }
    expect(text).not.toContain("Nothing matches");
  });
});

describe("the stuck seller credit payouts queue's search (round 9, finding 22)", () => {
  it("says what finds a payout, which has no order", async () => {
    mocks.ops = {
      ...empty,
      searched: { recoveries: 0, intents: 0, carry: 100, refundOps: 0 },
      totals: { ...zero, stuckCarryPayouts: 120 },
    };
    const text = await render({ q: "zzz" });
    expect(text).toContain("Only 100 of the 120 here were searched, and none matches “zzz”. These have no order: a payout's full id, as its alert gives it, or the seller's id finds any of them.");
  });
});
