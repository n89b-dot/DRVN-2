import { beforeEach, describe, expect, it, vi } from "vitest";

// Round 9 (13): no protection return on a part that was never sent. The
// database decides (create_protection_return answers code "not_sent"); the
// action says why instead of "try again".

const ORDER = "6f1c2b9e-1a2b-4c3d-8e9f-0a1b2c3d4e5f";
const SELLER = "22222222-3333-4444-8555-666666666666";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), postOrderEvent: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: SELLER } } }) } }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from(table: string) {
      const builder: Record<string, unknown> = {};
      for (const m of ["select", "eq", "in", "is"]) builder[m] = () => builder;
      builder.maybeSingle = async () => ({
        data: table === "orders" ? { id: ORDER, seller_id: SELLER, buyer_id: "buyer", status: "disputed", dispute_reason: "x" } : null,
        error: null,
      });
      builder.then = (resolve: (v: unknown) => unknown) =>
        resolve({ data: [{ id: "item-1", price_cents: 5000, shipping_cents: 500 }], error: null });
      return builder;
    },
    rpc: mocks.rpc,
  }),
}));
vi.mock("@/lib/revalidate", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("./order-thread", () => ({ postOrderEvent: mocks.postOrderEvent }));
vi.mock("./returns", () => ({ completeReturn: vi.fn(), RETURN_SHIP_DAYS: 7 }));
vi.mock("./fulfillment", () => ({ loadFulfillmentProfile: vi.fn(), returnAddress: vi.fn() }));
vi.mock("@/lib/shipping/return-label", () => ({ ensureReturnLabel: vi.fn() }));
vi.mock("@/lib/shipping/provider", () => ({ getShippingProvider: vi.fn(), integratedShippingEnabled: () => false }));

import { proposeReturn } from "./return-actions";

function form() {
  const data = new FormData();
  data.set("order_id", ORDER);
  return data;
}

beforeEach(() => vi.clearAllMocks());

describe("starting a protection return (Round 9, 13)", () => {
  it("says a return needs a part the buyer received, and posts nothing, when none was sent", async () => {
    mocks.rpc.mockResolvedValue({ data: { ok: false, code: "not_sent", order_id: ORDER }, error: null });
    const result = await proposeReturn({}, form());
    expect(result.error).toMatch(/only for a part the buyer received/);
    expect(mocks.postOrderEvent).not.toHaveBeenCalled();
  });

  it("says why, and posts nothing, while a refund on the order is on its way", async () => {
    mocks.rpc.mockResolvedValue({ data: { ok: false, code: "refunding", order_id: ORDER }, error: null });
    const result = await proposeReturn({}, form());
    expect(result.error).toMatch(/refund on this order is already on its way/);
    expect(mocks.postOrderEvent).not.toHaveBeenCalled();
  });
});
