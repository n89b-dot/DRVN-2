import { beforeEach, describe, expect, it, vi } from "vitest";

type Result = { data?: unknown; count?: number | null; error: { message: string } | null };
/** What a query asked for, for a table answered by a function. */
type Query = { eq: Record<string, unknown>; neq: Record<string, unknown>; is?: Record<string, unknown>; in?: Record<string, unknown[]>; lt?: unknown; gt?: unknown; limit?: number };

const state = vi.hoisted(() => ({
  /** Answer per table; every query on that table gets it. */
  tables: {} as Record<string, Result | ((query: Query) => Result)>,
  rpc: vi.fn(),
}));

vi.mock("server-only", () => ({}));
// The read layer's gate (N11) passes: these tests are about the reads.
vi.mock("./guard", async () => {
  const { createAdminClient } = await import("@/lib/supabase/admin");
  return { adminReadClient: async () => createAdminClient(), requireAdminRead: async () => ({ userId: "admin-1", role: "admin" }) };
});
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/evidence-urls", () => ({ signEvidenceUrls: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: state.rpc,
    from: (table: string) => {
      const answer = state.tables[table] ?? { data: [], count: 0, error: null };
      const query: Query = { eq: {}, neq: {} };
      const result = () => (typeof answer === "function" ? answer(query) : answer);
      const builder: Record<string, unknown> = {};
      for (const m of ["select", "gte", "lte", "not", "order", "range", "ilike", "or"]) builder[m] = () => builder;
      builder.in = (column: string, values: unknown[]) => { query.in = { ...query.in, [column]: values }; return builder; };
      builder.is = (column: string, value: unknown) => { query.is = { ...query.is, [column]: value }; return builder; };
      builder.eq = (column: string, value: unknown) => { query.eq[column] = value; return builder; };
      builder.neq = (column: string, value: unknown) => { query.neq[column] = value; return builder; };
      builder.lt = (_column: string, value: unknown) => { query.lt = value; return builder; };
      builder.gt = (_column: string, value: unknown) => { query.gt = value; return builder; };
      builder.limit = (n: number) => { query.limit = n; return builder; };
      builder.maybeSingle = async () => result();
      builder.then = (resolve: (value: Result) => unknown) => resolve(result());
      return builder;
    },
  }),
}));

import {
  getCaseHeadline,
  getDisputeQueue,
  getNavCounts,
  getOpenOperations,
  getOrderDetail,
  getOrderStatusCounts,
  getOverview,
  getPaymentsOps,
  getReports,
  listOpsCases,
  searchOrders,
} from "./queries";

const week = { orders: 1500, gmv_cents: 1_500_000, fee_cents: 150_000, refunded_cents: 2_000, fee_refunded_cents: 200 };

beforeEach(() => {
  state.tables = {};
  state.rpc.mockReset().mockResolvedValue({ data: week, error: null });
});

describe("getOverview", () => {
  it("takes the 7-day money from the database, not a capped row page", async () => {
    const overview = await getOverview();
    expect(overview.orders7d).toBe(1500);
    expect(overview.gmv7dCents).toBe(1_500_000);
    expect(overview.fees7dCents).toBe(149_800);
    expect(state.rpc).toHaveBeenCalledWith("admin_order_money_window", expect.any(Object));
  });

  it("counts stuck credit payouts and failed refunds, as Payments does (7.3b)", async () => {
    state.tables.seller_carry_payouts = { count: 2, error: null };
    state.tables.refund_operations = { count: 5, error: null };
    const overview = await getOverview();
    expect(overview.stuckCarryPayouts).toBe(2);
    expect(overview.failingRefunds).toBe(5);
  });

  it("throws when a count fails instead of showing 0", async () => {
    state.tables.reports = { count: null, error: { message: "timeout" } };
    await expect(getOverview()).rejects.toThrow("Couldn't load open reports");
  });

  it("throws when the money totals fail", async () => {
    state.rpc.mockResolvedValue({ data: null, error: { message: "timeout" } });
    await expect(getOverview()).rejects.toThrow("money totals");
  });
});

describe("getNavCounts", () => {
  it("marks a failed badge unavailable without failing the console", async () => {
    state.tables.orders = { count: 3, error: null };
    state.tables.reports = { count: null, error: { message: "timeout" } };
    state.tables.payment_recoveries = { count: 1, error: null };
    state.tables.transfer_intents = { count: null, error: { message: "timeout" } };
    state.tables.product_identity_reviews = { count: 4, error: null };
    state.rpc.mockResolvedValue({ data: [{ total: 6 }], error: null });
    await expect(getNavCounts()).resolves.toEqual({ disputes: 3, reports: null, money: null, products: 4, cars: 6 });
  });

  it("says none wait when no typed car does, and nothing when that can't be read", async () => {
    state.rpc.mockResolvedValue({ data: [], error: null });
    expect((await getNavCounts()).cars).toBe(0);
    state.rpc.mockResolvedValue({ data: null, error: { message: "timeout" } });
    expect((await getNavCounts()).cars).toBeNull();
  });

  it("counts the money Payments says is stuck: recoveries, transfers, credit payouts given up on and failed refunds (7.3b)", async () => {
    state.tables.payment_recoveries = { count: 1, error: null };
    state.tables.transfer_intents = { count: 2, error: null };
    state.tables.seller_carry_payouts = { count: 3, error: null };
    state.tables.refund_operations = { count: 4, error: null };
    expect((await getNavCounts()).money).toBe(10);
  });
});

describe("queues", () => {
  it("getPaymentsOps throws when a queue can't be read", async () => {
    state.tables.refund_operations = { data: null, error: { message: "timeout" } };
    await expect(getPaymentsOps()).rejects.toThrow("refund operations");
  });

  it("getPaymentsOps throws when the stuck seller credit payouts can't be read, never showing none", async () => {
    state.tables.seller_carry_payouts = { data: null, error: { message: "timeout" } };
    await expect(getPaymentsOps()).rejects.toThrow("stuck seller credit payouts");
  });

  it("getPaymentsOps lists stuck seller credit payouts with their seller", async () => {
    state.tables.seller_carry_payouts = {
      data: [{ id: "p1", seller_id: "s1", amount_cents: 2500, currency: "USD", status: "failed", attempts: 8, last_error: "exhausted", provider_call_may_have_occurred: false, created_at: "2026-10-01T00:00:00Z", updated_at: "2026-10-02T00:00:00Z" }],
      count: 1,
      error: null,
    };
    state.tables.profiles = { data: [{ id: "s1", username: "kaito", display_name: "Kaito" }], error: null };
    const ops = await getPaymentsOps();
    expect(ops.stuckCarryPayouts).toHaveLength(1);
    expect(ops.stuckCarryPayouts[0]).toMatchObject({ id: "p1", attempts: 8, seller: { username: "kaito" } });
  });

  it("getPaymentsOps counts each queue in the database, past the 100 rows it lists, and what is stuck on its own (7.3b)", async () => {
    const intent = (i: number) => ({ id: `t${i}`, order_id: `o${i}`, seller_id: null, status: "holding", created_at: "2026-11-01T00:00:00Z" });
    state.tables.transfer_intents = (q) =>
      q.in?.status?.length === 2 ? { count: 140, error: null } : { data: Array.from({ length: 100 }, (_, i) => intent(i)), count: 612, error: null };
    state.tables.refund_operations = (q) => (q.in?.status?.length === 2 ? { count: 3, error: null } : { data: [], count: 7, error: null });
    state.tables.admin_alert_outbox = { data: [], count: 80, error: null };
    state.tables.seller_carry_payouts = { data: [], count: 120, error: null };
    const ops = await getPaymentsOps();
    expect(ops.totals).toEqual({ pipeline: 612, stuckTransfers: 140, stuckCarryPayouts: 120, refundOps: 7, failingRefunds: 3, alertBacklog: 80 });
    expect(ops.stuckIntents).toHaveLength(100);
  });

  it("getPaymentsOps finds a stuck seller credit payout by its own full id, or its seller's, past the 100 it lists (round 9, finding 22)", async () => {
    const PAYOUT = "7a1c2a9e-7b3d-4e8a-9c21-6d5e0f7a8b91";
    const SELLER = "8b1c2a9e-7b3d-4e8a-9c21-6d5e0f7a8b92";
    const payout = (id: string, seller: string) => ({ id, seller_id: seller, amount_cents: 2500, currency: "USD", status: "failed", attempts: 8, last_error: "exhausted", provider_call_may_have_occurred: false, created_at: "2026-10-01T00:00:00Z", updated_at: "2026-10-02T00:00:00Z" });
    const window = Array.from({ length: 100 }, (_, i) => payout(`p${i}`, `s${i}`));
    state.tables.seller_carry_payouts = (q) =>
      q.eq.id === PAYOUT
        ? { data: [payout(PAYOUT, "s-far")], error: null }
        : q.eq.seller_id === SELLER
          ? { data: [payout("p-of-seller", SELLER)], error: null }
          : { data: window, count: 150, error: null };
    const byPayout = await getPaymentsOps({ query: PAYOUT });
    expect(byPayout.stuckCarryPayouts.map((p) => p.id)).toEqual([PAYOUT]);
    const bySeller = await getPaymentsOps({ query: SELLER });
    expect(bySeller.stuckCarryPayouts.map((p) => p.id)).toEqual(["p-of-seller"]);
    expect(bySeller.totals.stuckCarryPayouts).toBe(150);
  });

  it("getPaymentsOps finds an order's transfer by its full id, though it is past the 100 the list reads", async () => {
    const ORDER = "4f1c2a9e-7b3d-4e8a-9c21-6d5e0f7a8b90";
    const intent = (order: string) => ({ id: `t-${order}`, order_id: order, seller_id: null, status: "holding", created_at: "2026-11-01T00:00:00Z" });
    state.tables.transfer_intents = (q) =>
      q.eq.order_id === ORDER
        ? { data: [intent(ORDER)], error: null }
        : q.in?.status?.length === 2
          ? { count: 0, error: null }
          : { data: Array.from({ length: 100 }, (_, i) => intent(`older-${i}`)), count: 612, error: null };
    state.tables.refund_operations = (q) => (q.in?.status?.length === 2 ? { count: 0, error: null } : { data: [], count: 0, error: null });
    const ops = await getPaymentsOps({ query: ORDER.toUpperCase() });
    expect(ops.stuckIntents.map((i) => i.order_id)).toEqual([ORDER]);
    // The list's count is the queue's, not the search's.
    expect(ops.totals.pipeline).toBe(612);
    expect(ops.searched.intents).toBe(100);
  });

  it("getPaymentsOps says how many rows a text search looked within", async () => {
    state.tables.transfer_intents = (q) =>
      q.in?.status?.length === 2 ? { count: 0, error: null } : { data: [{ id: "t1", order_id: "o1", seller_id: null, status: "holding", created_at: "2026-11-01T00:00:00Z" }], count: 612, error: null };
    const ops = await getPaymentsOps({ query: "brembo" });
    expect(ops.stuckIntents).toHaveLength(0);
    expect(ops.searched.intents).toBe(1);
  });

  it("getPaymentsOps throws when a stuck count is missing, instead of saying nothing is stuck", async () => {
    state.tables.refund_operations = { data: [], count: null, error: null };
    await expect(getPaymentsOps()).rejects.toThrow("Couldn't load");
  });

  it("getPaymentsOps counts all 1,001 open recovery cases in the database, not the 200 it lists (N718)", async () => {
    const open = Array.from({ length: 200 }, (_, i) => ({ id: `r${i}`, status: "open", order_id: null, created_at: "2026-11-01T00:00:00Z" }));
    state.tables.payment_recoveries = { data: open, count: 1001, error: null };
    const ops = await getPaymentsOps();
    expect(ops.openRecoveryTotal).toBe(1001);
  });

  it("getPaymentsOps finds an open recovery by its key or its checkout's correlation id, past the 200 it lists (Round 9, A2 10)", async () => {
    const CORRELATION = "5e1c2a9e-7b3d-4e8a-9c21-6d5e0f7a8b93";
    const window = Array.from({ length: 200 }, (_, i) => ({ id: `r${i}`, status: "open", order_id: null, recovery_key: `stripe:x:${i}`, detail: "", created_at: "2026-11-01T00:00:00Z" }));
    const far = { id: "r-far", status: "open", order_id: null, recovery_key: "request:op-far", detail: "Payment request unmapped", created_at: "2026-01-01T00:00:00Z" };
    state.tables.payment_recoveries = (q) =>
      q.eq.recovery_key === "request:op-far" || q.in?.recovery_key?.includes("request:op-far")
        ? { data: [far], error: null }
        : q.eq.status === "open"
          ? { data: window, count: 1001, error: null }
          : { data: [], error: null };
    state.tables.payment_requests = (q) =>
      q.eq.correlation_id === CORRELATION
        ? { data: [{ operation_key: "op-far" }], error: null }
        : { data: [{ operation_key: "op-far", correlation_id: CORRELATION, created_at: "2026-01-01T00:00:00Z", request: {} }], error: null };

    const byKey = await getPaymentsOps({ query: "request:op-far" });
    expect(byKey.recoveries.map((r) => r.id)).toEqual(["r-far"]);
    const byCorrelation = await getPaymentsOps({ query: CORRELATION.toUpperCase() });
    expect(byCorrelation.recoveries.map((r) => r.id)).toEqual(["r-far"]);
    expect(byCorrelation.openRecoveryTotal).toBe(1001);
  });

  it("getOpenOperations asks the database once for the open ones, and never walks the audit log (N718)", async () => {
    const row = (id: number, operation: string, phases: string[], seen: number, action = "payout.transfer") => ({
      id, action, subject_type: "order", subject_id: `o-${id}`, order_id: null, reason: "r", created_at: "2020-01-01T00:00:00Z",
      actor_id: "admin-1", operation_id: operation, phases, seen_through: seen,
    });
    state.rpc.mockImplementation(async (fn: string) =>
      fn === "admin_open_operations"
        ? { data: [row(900, "op-new", [], 900), row(40, "op-unknown", ["failed_or_requires_reconciliation", "escalated"], 77), row(12, "op-errored", ["failed_or_requires_reconciliation"], 13), row(1, "op-old", [], 1)], error: null }
        : { data: null, error: { message: `unexpected ${fn}` } });
    // The walk is gone: any read of the audit table here is a failure.
    state.tables.admin_audit_log = () => { throw new Error("the audit log was read row by row"); };

    const open = await getOpenOperations();
    expect(state.rpc).toHaveBeenCalledTimes(1);
    expect(state.rpc).toHaveBeenCalledWith("admin_open_operations", { p_limit: 50 });
    expect(open.map((op) => [op.operationId, op.state, op.seenThrough])).toEqual([
      ["op-new", "requested", 900],
      ["op-unknown", "escalated", 77],
      ["op-errored", "errored", 13],
      ["op-old", "requested", 1],
    ]);
    expect(open[3]).toMatchObject({ action: "payout.transfer", subjectType: "order", subjectId: "o-1", requestedAt: "2020-01-01T00:00:00Z" });
  });

  it("getOpenOperations throws rather than show an empty list when the database can't answer (N718)", async () => {
    state.rpc.mockResolvedValue({ data: null, error: { message: "timeout" } });
    await expect(getOpenOperations()).rejects.toThrow("pending operations");
    state.rpc.mockResolvedValue({ data: { not: "a list" }, error: null });
    await expect(getOpenOperations()).rejects.toThrow("pending operations");
    state.rpc.mockResolvedValue({ data: [], error: null });
    expect(await getOpenOperations()).toEqual([]);
  });

  it("listOpsCases throws when the cases can't be read", async () => {
    state.tables.ops_cases = { data: null, error: { message: "timeout" } };
    await expect(listOpsCases()).rejects.toThrow("case queue");
  });

  it("getReports throws when the reports can't be read, never saying nothing is waiting (7.3b)", async () => {
    state.tables.reports = { data: null, count: null, error: { message: "timeout" } };
    await expect(getReports("open")).rejects.toThrow("Couldn't load reports");
  });
});

describe("getCaseHeadline (7.3a)", () => {
  it("counts every open, unclaimed and resolved case and finds the oldest open one, past the 100 rows the queue shows", async () => {
    state.tables.ops_cases = (q) => {
      if (q.limit === 1) return { data: { opened_at: "2026-11-01T09:00:00.000Z" }, error: null };
      if (q.eq.status === "resolved") return { count: 412, error: null };
      if (q.neq.status === "resolved" && q.is && "assigned_to" in q.is) return { count: 37, error: null };
      if (q.neq.status === "resolved") return { count: 140, error: null };
      return { count: null, error: { message: "unexpected query" } };
    };
    expect(await getCaseHeadline()).toEqual({ open: 140, unclaimed: 37, resolved: 412, oldestOpenAt: "2026-11-01T09:00:00.000Z" });
  });

  it("throws when a count fails instead of showing 0", async () => {
    state.tables.ops_cases = { count: null, error: { message: "timeout" } };
    await expect(getCaseHeadline()).rejects.toThrow("Couldn't load");
  });
});

describe("a failed read is an error, never an empty or zero (7.3b)", () => {
  const failed = { data: null, count: null, error: { message: "timeout" } };

  it("getOrderDetail throws when the order's parts can't be read, never showing an order with none", async () => {
    state.tables.orders = { data: { id: "order-1", buyer_id: "buyer-1", seller_id: "seller-1" }, count: 1, error: null };
    state.tables.order_items = failed;
    await expect(getOrderDetail("order-1")).rejects.toThrow("Couldn't load the order's parts");
  });

  it("getOrderStatusCounts throws when a count fails, never reading 0", async () => {
    state.tables.orders = failed;
    await expect(getOrderStatusCounts({ statuses: ["paid"] })).rejects.toThrow("Couldn't load the paid order count");
  });

  it("getDisputeQueue throws when its open count fails, never reading 0", async () => {
    state.tables.profiles = { data: [], error: null };
    state.tables.order_items = { data: [], error: null };
    state.tables.orders = failed;
    await expect(getDisputeQueue("open", { query: "brembo" })).rejects.toThrow("Couldn't load the open dispute count");
  });

  it("getDisputeQueue throws when its search lookup fails, never saying no dispute matches", async () => {
    state.tables.profiles = failed;
    await expect(getDisputeQueue("open", { query: "brembo" })).rejects.toThrow("Couldn't load the members matching the search");
  });

  it("searchOrders throws when its lookups fail, never saying no orders match", async () => {
    state.tables.profiles = failed;
    await expect(searchOrders({ query: "kaito" })).rejects.toThrow("Couldn't load the members matching the search");
    state.tables.payments = failed;
    await expect(searchOrders({ query: "pi_123" })).rejects.toThrow("Couldn't load the payments matching the search");
  });
});

