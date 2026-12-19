import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The next buyer gives a lapsed hold back through the jobs' own expiry. The
 * database's part is proved in supabase/tests/lapsed_hold_release_guard.sql;
 * here, the old payment is ended before the part is.
 */
const mocks = vi.hoisted(() => ({
  retrieve: vi.fn(), cancel: vi.fn(), settle: vi.fn(), clear: vi.fn(), report: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/monitoring", () => ({ reportError: mocks.report }));
vi.mock("@/lib/supabase/clear-public-data", () => ({ clearPublicData: mocks.clear }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("./stripe", async (original) => ({ ...(await original<object>()), stripeClient: () => ({ paymentIntents: { retrieve: mocks.retrieve, cancel: mocks.cancel } }) }));
vi.mock("./settlement", () => ({ settleIntent: mocks.settle }));

import { releaseLapsedHolds } from "./reservation-expiry";

const calls: string[] = [];
let state: { jobs: object[] | null; reference: string | null; after: string; readError: boolean };

function admin() {
  return {
    rpc: (name: string, args: Record<string, unknown>) => {
      calls.push(name);
      rpcArgs[name] = args;
      const answer = name === "claim_lapsed_holds"
        ? (state.jobs ? { data: state.jobs, error: null } : { data: null, error: { message: "down" } })
        : { data: null, error: null };
      return Object.assign(Promise.resolve(answer), { abortSignal: async () => answer });
    },
    from: (table: string) => {
      const row = table === "orders" ? { status: "pending", buyer_id: "first" } : { provider: "stripe", provider_reference: state.reference };
      const query = {
        select: () => query, eq: () => query,
        maybeSingle: async () => ({ data: row, error: null }), single: async () => ({ data: row, error: null }),
        in: async (_: string, ids: string[]) => (state.readError ? { data: null, error: {} } : { data: ids.map((id) => ({ id, status: state.after })), error: null }),
      };
      return query;
    },
  } as never;
}
const rpcArgs: Record<string, Record<string, unknown>> = {};
const job = { id: "job", lease_id: "lease", payload: { order_id: "order" } };
const intent = (status: string) => ({ id: "pi_old", status, metadata: { buyer_id: "first", order_id: "order" } });

beforeEach(() => {
  vi.clearAllMocks();
  calls.length = 0;
  state = { jobs: [job], reference: "pi_old", after: "active", readError: false };
  mocks.retrieve.mockResolvedValue(intent("requires_payment_method"));
  mocks.cancel.mockImplementation(async () => { calls.push("cancel"); return intent("canceled"); });
  mocks.settle.mockResolvedValue(true);
});

describe("a lapsed hold, for the next buyer", () => {
  it("cancels the old payment, then gives the part back, and refreshes what everyone sees", async () => {
    expect(await releaseLapsedHolds(admin(), { listingIds: ["part", "part"], buyerId: "next" })).toEqual({ held: [] });
    expect(rpcArgs.claim_lapsed_holds).toEqual({ p_listings: ["part"], p_except_buyer: "next" });
    expect(calls.indexOf("cancel")).toBeLessThan(calls.indexOf("finish_reservation_expiry"));
    expect(rpcArgs.finish_reservation_expiry).toEqual({ p_job: "job", p_lease: "lease", p_reference: "pi_old" });
    expect(mocks.clear).toHaveBeenCalledWith("listings");
  });

  it("settles a payment that went through, so the first buyer has the part", async () => {
    mocks.retrieve.mockResolvedValue(intent("succeeded"));
    state.after = "sold";
    expect(await releaseLapsedHolds(admin(), { listingIds: ["part"] })).toEqual({ held: [] });
    expect(mocks.settle).toHaveBeenCalled();
    expect(calls).not.toContain("cancel");
    expect(calls).not.toContain("finish_reservation_expiry");
  });

  it("keeps the part held while the old payment is still processing, and leaves it to be tried again", async () => {
    mocks.retrieve.mockResolvedValue(intent("processing"));
    state.after = "reserved";
    expect(await releaseLapsedHolds(admin(), { listingIds: ["part"] })).toEqual({ held: ["part"] });
    expect(calls).not.toContain("finish_reservation_expiry");
    expect(rpcArgs.finish_remediation_job.p_error).toContain("processing");
    expect(mocks.clear).not.toHaveBeenCalled();
  });

  it("starts no more once its time is up: the rest stay held, for the sweep", async () => {
    vi.useFakeTimers();
    try {
      state.jobs = ["a", "b", "c", "d"].map((id) => ({ id, lease_id: id, payload: { order_id: "order" } }));
      state.after = "reserved";
      // Each takes 3 s to be read: the second starts at 3 s, a third would at 6.
      mocks.retrieve.mockImplementation(async () => { vi.advanceTimersByTime(3000); return intent("canceled"); });
      expect(await releaseLapsedHolds(admin(), { listingIds: ["part"], buyerId: "next" })).toEqual({ held: ["part"] });
      expect(mocks.retrieve).toHaveBeenCalledTimes(2);
      expect(calls.filter((name) => name === "finish_remediation_job")).toHaveLength(2);
      expect(mocks.clear).toHaveBeenCalledWith("listings");
    } finally {
      vi.useRealTimers();
    }
  });

  it("calls a part it couldn't claim or read again held, and throws nothing", async () => {
    state.jobs = null;
    expect(await releaseLapsedHolds(admin(), { listingIds: ["part"] })).toEqual({ held: ["part"] });
    state = { ...state, jobs: [], readError: true };
    expect(await releaseLapsedHolds(admin(), { listingIds: ["part"] })).toEqual({ held: ["part"] });
    expect(await releaseLapsedHolds(admin(), { listingIds: [] })).toEqual({ held: [] });
  });
});
