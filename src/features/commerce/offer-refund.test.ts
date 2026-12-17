import { beforeEach, describe, expect, it, vi } from "vitest";

// Round 9: a seller's refund offer. An accepted offer is never replaced (4),
// and no offer is made while a return is under way (3): the buyer sending the
// part back gets the return's refund, not a partial one instead.

const ORDER = "6f1c2b9e-1a2b-4c3d-8e9f-0a1b2c3d4e5f";
const SELLER = "22222222-3333-4444-8555-666666666666";

const mocks = vi.hoisted(() => ({
  writes: [] as unknown[],
  order: {} as Record<string, unknown>,
  activeReturn: false as boolean | null,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: SELLER } } }) } }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from(table: string) {
      const builder: Record<string, unknown> = {};
      for (const m of ["select", "eq", "is", "or", "gt", "in"]) builder[m] = () => builder;
      builder.update = (value: unknown) => {
        mocks.writes.push(value);
        return builder;
      };
      builder.insert = async () => ({ error: null });
      builder.maybeSingle = async () => ({
        data: table === "orders" ? mocks.order : { amount_cents: 10000, refunded_cents: 0, status: "succeeded" },
        error: null,
      });
      builder.then = (resolve: (v: unknown) => unknown) => resolve({ data: [{ id: ORDER }], error: null });
      return builder;
    },
  }),
}));
vi.mock("@/lib/rate-limit", () => ({ RATE_LIMITS: {}, allowAction: async () => true, rateLimitMessage: () => "Limited" }));
vi.mock("@/lib/revalidate", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/admin/alerts", () => ({ sendAdminAlert: vi.fn() }));
vi.mock("@/lib/payments/refunds", () => ({ refundOrder: vi.fn() }));
vi.mock("@/lib/payments/unsettled-refunds", () => ({ unsettledRefundKeys: async () => [] }));
vi.mock("./order-thread", () => ({ postOrderEvent: vi.fn() }));
vi.mock("./dispute-command", () => ({ openDisputeCommand: vi.fn() }));
vi.mock("./returns", () => ({
  orderHasActiveReturn: async () => mocks.activeReturn ?? true,
  activeReturnState: async () => mocks.activeReturn,
}));

import { offerRefund } from "./dispute-actions";

function form(amount: string) {
  const data = new FormData();
  data.set("order_id", ORDER);
  data.set("amount", amount);
  return data;
}

beforeEach(() => {
  mocks.writes.length = 0;
  mocks.activeReturn = false;
  mocks.order = {
    id: ORDER,
    buyer_id: "buyer",
    seller_id: SELLER,
    status: "disputed",
    total_cents: 10000,
    refund_offer_cents: null,
    refund_offered_at: null,
  };
});

describe("a seller's refund offer (Round 9)", () => {
  it("is made while no offer was accepted and no return is under way", async () => {
    const result = await offerRefund({}, form("20"));
    expect(result.error).toBeUndefined();
    expect(mocks.writes).toHaveLength(1);
  });

  it("is refused, writing nothing, while a return is under way, and says why (3)", async () => {
    mocks.activeReturn = true;
    const result = await offerRefund({}, form("20"));
    expect(result.error).toMatch(/A return is under way, so a refund can't be offered now/);
    expect(mocks.writes).toEqual([]);
  });

  it("says it couldn't check, and writes nothing, when the returns can't be read", async () => {
    mocks.activeReturn = null;
    const result = await offerRefund({}, form("20"));
    expect(result.error).toBe("Couldn't check this order's returns. Nothing changed — try again.");
    expect(mocks.writes).toEqual([]);
  });

  it("never replaces an offer the buyer accepted (4)", async () => {
    mocks.order = { ...mocks.order, refund_offer_cents: 2000, refund_offered_at: null };
    const result = await offerRefund({}, form("30"));
    expect(result.error).toMatch(/accepted your refund offer/);
    expect(mocks.writes).toEqual([]);
  });
});
