import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The day-10 sweep (dispute-sla.ts) refunds silence, and a refund on its way
 * is not silence. A buyer who accepted a partial offer whose refund the bank
 * hasn't confirmed: the offer's 48 hours pass, both offer columns clear, and
 * the sweep would refund "the rest" as if the seller never answered.
 */

const mocks = vi.hoisted(() => ({
  refundOrder: vi.fn(),
  orderHasActiveReturn: vi.fn(),
  sendAdminAlert: vi.fn(),
  reportError: vi.fn(),
}));
vi.mock("./refunds", () => ({ refundOrder: mocks.refundOrder }));
vi.mock("@/features/commerce/disputes", () => ({ AUTO_REFUND_AFTER_DAYS: 10 }));
vi.mock("@/features/commerce/returns", () => ({ orderHasActiveReturn: mocks.orderHasActiveReturn }));
vi.mock("@/lib/admin/alerts", () => ({ sendAdminAlert: mocks.sendAdminAlert }));
vi.mock("@/lib/monitoring", () => ({ reportError: mocks.reportError }));

import { processDisputeSla } from "./dispute-sla";

type Operations = { data: { request_key: string | null }[] | null; error: unknown };

/**
 * orders: the day-4 breach list (empty), then the day-10 stale list.
 * refund_operations: the order's unsettled refunds, through the real
 * unsettledRefundKeys.
 */
function fakeAdmin(stale: unknown[], operations: Operations) {
  let ordersRead = 0;
  const operationReads: unknown[][] = [];
  const from = vi.fn((table: string) => {
    const filters: unknown[][] = [];
    let writing = false;
    const builder: Record<string, unknown> = {};
    for (const method of ["select", "eq", "in", "is", "lt", "order", "limit"]) {
      builder[method] = vi.fn((...args: unknown[]) => {
        filters.push([method, ...args]);
        return builder;
      });
    }
    builder.update = vi.fn(() => {
      writing = true;
      return builder;
    });
    const settle = async () => {
      if (writing) return { data: null, error: null };
      if (table === "refund_operations") {
        operationReads.push(filters);
        return operations;
      }
      return { data: ordersRead++ === 0 ? [] : stale, error: null };
    };
    builder.throwOnError = vi.fn(settle);
    builder.then = (resolve: (v: unknown) => unknown, reject: (r: unknown) => unknown) => settle().then(resolve, reject);
    return builder;
  });
  return { from, rpc: vi.fn(async () => ({ data: false, error: null })), operationReads };
}

const ignored = { id: "order-1", dispute_category: "counterfeit", disputed_at: "2026-12-01T00:00:00Z", refund_offer_cents: null };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.orderHasActiveReturn.mockResolvedValue(false);
  mocks.refundOrder.mockResolvedValue({ ok: true });
});

describe("the day-10 sweep and refunds already on their way", () => {
  it("leaves an order with an unsettled refund alone", async () => {
    const admin = fakeAdmin([ignored], { data: [{ request_key: "offer:order-1:2026-12-01T00:00:00Z" }], error: null });
    await expect(processDisputeSla(admin as never)).resolves.toMatchObject({ autoRefunded: 0, failed: 0 });
    expect(mocks.refundOrder).not.toHaveBeenCalled();
    expect(admin.operationReads[0]).toContainEqual(["eq", "order_id", "order-1"]);
  });

  it("skips this pass, and reports it, when the refunds can't be read", async () => {
    const admin = fakeAdmin([ignored], { data: null, error: { message: "down" } });
    await expect(processDisputeSla(admin as never)).resolves.toMatchObject({ autoRefunded: 0, failed: 0 });
    expect(mocks.refundOrder).not.toHaveBeenCalled();
    expect(mocks.reportError).toHaveBeenCalledWith("[dispute-sla] unsettled refund check failed", { orderId: "order-1" });
  });

  it("leaves a claimed offer whose refund is on its way alone, with no alert", async () => {
    const admin = fakeAdmin([{ ...ignored, refund_offer_cents: 5000 }], {
      data: [{ request_key: "offer:order-1:2026-12-01T00:00:00Z" }],
      error: null,
    });
    await expect(processDisputeSla(admin as never)).resolves.toMatchObject({ autoRefunded: 0, failed: 0 });
    expect(mocks.refundOrder).not.toHaveBeenCalled();
    expect(mocks.sendAdminAlert).not.toHaveBeenCalled();
  });

  it("a claimed offer with no refund started: one admin alert, and no refund", async () => {
    const admin = fakeAdmin([{ ...ignored, refund_offer_cents: 5000 }], { data: [], error: null });
    await expect(processDisputeSla(admin as never)).resolves.toMatchObject({ autoRefunded: 0, failed: 0 });
    expect(mocks.refundOrder).not.toHaveBeenCalled();
    expect(mocks.sendAdminAlert).toHaveBeenCalledTimes(1);
    expect(mocks.sendAdminAlert).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "accepted_refund_not_started",
        title: "An accepted refund never started",
        orderId: "order-1",
        amountCents: 5000,
        dedupKey: "accepted_refund_not_started:order-1",
      })
    );
  });

  it("still refunds a plain ignored dispute", async () => {
    const admin = fakeAdmin([ignored], { data: [], error: null });
    await expect(processDisputeSla(admin as never)).resolves.toMatchObject({ autoRefunded: 1, failed: 0 });
    expect(mocks.refundOrder).toHaveBeenCalledWith(admin, expect.objectContaining({ orderId: "order-1", resolveDispute: true }));
  });
});
