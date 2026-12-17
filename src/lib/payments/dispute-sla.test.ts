import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * N111: the dispute SLA sweep (dispute-sla.ts). Day 4: one alert per
 * dispute, stamped only after the alert is durably queued. Day 10: an
 * unanswered in-app dispute is refunded through the one refund path —
 * never a bank chargeback, never while a return is open — and a refusal is
 * counted and alerted, not swallowed.
 */

const mocks = vi.hoisted(() => ({
  refundOrder: vi.fn(),
  orderHasActiveReturn: vi.fn(),
  sendAdminAlert: vi.fn(),
  reportError: vi.fn(),
  unsettledRefundKeys: vi.fn(),
}));
vi.mock("./refunds", () => ({ refundOrder: mocks.refundOrder }));
vi.mock("./unsettled-refunds", () => ({ unsettledRefundKeys: mocks.unsettledRefundKeys }));
vi.mock("@/features/commerce/disputes", () => ({ AUTO_REFUND_AFTER_DAYS: 10 }));
vi.mock("@/features/commerce/returns", () => ({ orderHasActiveReturn: mocks.orderHasActiveReturn }));
vi.mock("@/lib/admin/alerts", () => ({ sendAdminAlert: mocks.sendAdminAlert }));
vi.mock("@/lib/monitoring", () => ({ reportError: mocks.reportError }));

import { processDisputeSla } from "./dispute-sla";

type Result = { data: unknown; error: unknown };
const DAY = 86_400_000;

/**
 * orders reads: the day-4 breach list; the day-10 list comes from
 * dispute_sla_due. Every write is recorded with its filters.
 */
function fakeAdmin(reads: { breached?: unknown[]; stale?: unknown[]; readError?: unknown; touchError?: unknown }) {
  const events: string[] = [];
  const reads_: { filters: unknown[][] }[] = [];
  const writes: { value: unknown; filters: unknown[][] }[] = [];
  let readIndex = 0;
  const from = vi.fn(() => {
    const filters: unknown[][] = [];
    let write: unknown = null;
    const builder: Record<string, unknown> = {};
    for (const method of ["select", "eq", "is", "lt", "order", "limit"]) {
      builder[method] = vi.fn((...args: unknown[]) => {
        filters.push([method, ...args]);
        return builder;
      });
    }
    builder.update = vi.fn((value: unknown) => {
      write = value;
      return builder;
    });
    const settle = async (): Promise<Result> => {
      if (write) {
        writes.push({ value: write, filters });
        events.push(`write:${JSON.stringify(write).includes("dispute_sla_alerted_at") ? "stamp" : "touch"}`);
        const error = !JSON.stringify(write).includes("dispute_sla_alerted_at") ? reads.touchError ?? null : null;
        return { data: null, error };
      }
      reads_.push({ filters });
      readIndex += 1;
      return { data: reads.breached ?? [], error: reads.readError ?? null };
    };
    builder.throwOnError = vi.fn(() => ({
      then: (resolve: (v: Result) => unknown, reject: (e: unknown) => unknown) =>
        settle().then((result) => {
          if (result.error) throw result.error;
          return result;
        }).then(resolve, reject),
    }));
    builder.then = (resolve: (v: Result) => unknown, reject: (e: unknown) => unknown) => settle().then(resolve, reject);
    return builder;
  });
  const rpc = vi.fn(async (name: string) => {
    if (name === "dispute_sla_due") return { data: reads.stale ?? [], error: reads.readError ?? null };
    return { data: null, error: null };
  });
  return { admin: { from, rpc } as never, events, reads: reads_, writes, rpc };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.unsettledRefundKeys.mockResolvedValue([]);
  mocks.refundOrder.mockResolvedValue({ ok: true });
  mocks.orderHasActiveReturn.mockResolvedValue(false);
  mocks.sendAdminAlert.mockImplementation(async () => undefined);
});

describe("day 4: the SLA alert", () => {
  it("alerts each newly breached dispute once, and stamps it only after the alert is queued", async () => {
    const { admin, events, writes } = fakeAdmin({
      breached: [{ id: "o1", total_cents: 5000, dispute_category: "item_not_as_described", disputed_at: new Date(Date.now() - 5 * DAY).toISOString() }],
    });
    mocks.sendAdminAlert.mockImplementation(async () => {
      events.push("alert");
    });
    await expect(processDisputeSla(admin)).resolves.toMatchObject({ slaAlerts: 1, autoRefunded: 0 });
    expect(mocks.sendAdminAlert).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "dispute_over_sla", orderId: "o1", dedupKey: "dispute_over_sla:o1", title: expect.stringContaining("5d") })
    );
    expect(events).toEqual(["alert", "write:stamp"]);
    expect(writes[0].filters).toContainEqual(["eq", "id", "o1"]);
  });

  it("leaves the dispute unstamped when the alert can't be queued, so the next pass tries again", async () => {
    const { admin, writes } = fakeAdmin({ breached: [{ id: "o1", total_cents: 5000, dispute_category: null, disputed_at: null }] });
    mocks.sendAdminAlert.mockRejectedValue(new Error("outbox unavailable"));
    await expect(processDisputeSla(admin)).rejects.toThrow("outbox unavailable");
    expect(writes).toEqual([]);
    expect(mocks.refundOrder).not.toHaveBeenCalled();
  });

  it("asks only for disputed, unstamped orders older than four days", async () => {
    const { admin, reads } = fakeAdmin({});
    await processDisputeSla(admin);
    expect(reads[0].filters).toEqual(expect.arrayContaining([["eq", "status", "disputed"], ["is", "dispute_sla_alerted_at", null], ["limit", 5]]));
    const cutoff = reads[0].filters.find(([m, c]) => m === "lt" && c === "disputed_at")![2] as string;
    expect(Date.now() - Date.parse(cutoff)).toBeGreaterThanOrEqual(4 * DAY - 1000);
  });
});

const OPENED = new Date(Date.now() - 11 * DAY).toISOString();

describe("day 10: the automatic refund", () => {
  it("refunds an ignored in-app dispute through the one refund path", async () => {
    const { admin, rpc } = fakeAdmin({ stale: [{ id: "o1", disputed_at: OPENED }] });
    await expect(processDisputeSla(admin)).resolves.toMatchObject({ autoRefunded: 1, failed: 0 });
    expect(mocks.refundOrder).toHaveBeenCalledWith(admin, {
      orderId: "o1",
      reason: "Auto-refund: dispute unanswered for 10 days (SLA)",
      initiator: { kind: "dispute_sla" },
      resolveDispute: true,
      // Reserved only while this same case is still open and overdue,
      // checked again under the order's lock (begin_dispute_sla_refund).
      disputeSla: { disputedAt: OPENED, afterDays: 10 },
    });
    // The list is the database's (dispute_sla_due): never a case under an
    // open bank dispute, by the one rule the clocks use (a won one blocks
    // nothing), never one with a live refund offer (Round 9, review five, 7).
    expect(rpc).toHaveBeenCalledWith("dispute_sla_due", { p_cutoff: expect.any(String), p_limit: 5 });
    const cutoff = (rpc.mock.calls.find(([name]) => name === "dispute_sla_due") as unknown as [string, { p_cutoff: string }])[1].p_cutoff;
    expect(Date.now() - Date.parse(cutoff)).toBeGreaterThanOrEqual(10 * DAY - 1000);
  });

  it("waits while a return is open: its own deadlines govern", async () => {
    mocks.orderHasActiveReturn.mockResolvedValue(true);
    const { admin, writes } = fakeAdmin({ stale: [{ id: "o1", disputed_at: OPENED }] });
    await expect(processDisputeSla(admin)).resolves.toMatchObject({ autoRefunded: 0, failed: 0 });
    expect(mocks.refundOrder).not.toHaveBeenCalled();
    // Rotated to the back of the queue so it can't block the others.
    expect(writes).toHaveLength(1);
  });

  it("counts and alerts a refused refund, and carries on with the next dispute", async () => {
    mocks.refundOrder
      .mockResolvedValueOnce({ ok: false, error: "The refund could not be started — try again." })
      .mockResolvedValueOnce({ ok: true });
    const { admin } = fakeAdmin({ stale: [{ id: "o1", disputed_at: OPENED }, { id: "o2", disputed_at: OPENED }] });
    await expect(processDisputeSla(admin)).resolves.toMatchObject({ autoRefunded: 1, failed: 1 });
    expect(mocks.sendAdminAlert).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "dispute_auto_refund_failed", orderId: "o1", dedupKey: "dispute_auto_refund_failed:o1" })
    );
    expect(mocks.reportError).toHaveBeenCalledWith("[dispute-sla] auto-refund failed", expect.objectContaining({ orderId: "o1" }));
  });

  it("a dispute closed or resolved between the read and the refund is not refunded, and is no failure", async () => {
    // The locked reservation found the case closed: nothing was reserved.
    mocks.refundOrder.mockResolvedValueOnce({
      ok: false,
      refused: true,
      ineligible: true,
      error: "This dispute is no longer due an automatic refund.",
    });
    const { admin } = fakeAdmin({ stale: [{ id: "o1", disputed_at: OPENED }] });
    await expect(processDisputeSla(admin)).resolves.toMatchObject({ autoRefunded: 0, failed: 0 });
    expect(mocks.sendAdminAlert).not.toHaveBeenCalledWith(expect.objectContaining({ kind: "dispute_auto_refund_failed" }));
  });

  it("fails the pass, refunding nothing, when the queue can't be read", async () => {
    const { admin } = fakeAdmin({ readError: new Error("database unavailable") });
    await expect(processDisputeSla(admin)).rejects.toThrow("database unavailable");
    expect(mocks.refundOrder).not.toHaveBeenCalled();
  });

  it("refunds nothing when the rotation write fails", async () => {
    const { admin } = fakeAdmin({ stale: [{ id: "o1", disputed_at: OPENED }], touchError: new Error("write failed") });
    await expect(processDisputeSla(admin)).rejects.toThrow("write failed");
    expect(mocks.refundOrder).not.toHaveBeenCalled();
  });
});
