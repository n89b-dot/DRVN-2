import { beforeEach, describe, expect, it, vi } from "vitest";

// Review of the Tuner build (item 1): accepting a refund offer claimed
// whichever offer was current, so a tab left open on a $200 offer could
// accept a later $50 one. The form now names the offer the buyer saw (its
// time and amount); anything else is refused before the claim.

const ORDER = "6f1c2b9e-1a2b-4c3d-8e9f-0a1b2c3d4e5f";
const BUYER = "11111111-2222-4333-8444-555555555555";
const OFFERED_AT = "2026-12-16T10:00:00.123456+00:00";

const mocks = vi.hoisted(() => ({
  calls: [] as { table: string; op: string; value?: unknown }[],
  order: {} as Record<string, unknown>,
  refundOrder: vi.fn(async () => ({ ok: true })),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: BUYER } } }) } }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from(table: string) {
      const builder: Record<string, unknown> = {};
      for (const m of ["select", "eq", "is", "gt", "in", "not", "neq", "order", "limit"]) builder[m] = () => builder;
      builder.update = (value: unknown) => {
        mocks.calls.push({ table, op: "update", value });
        return builder;
      };
      builder.maybeSingle = async () => ({
        data:
          table === "orders"
            ? mocks.order
            : table === "payments"
            ? { provider_reference: "pi_1", amount_cents: 20000, refunded_cents: 0 }
            : null,
        error: null,
      });
      builder.then = (resolve: (v: unknown) => unknown) =>
        resolve({ data: table === "orders" ? [{ refund_offer_cents: mocks.order.refund_offer_cents }] : [], error: null });
      return builder;
    },
  }),
}));
vi.mock("@/lib/rate-limit", () => ({ RATE_LIMITS: {}, allowAction: async () => true, rateLimitMessage: () => "Limited" }));
vi.mock("@/lib/revalidate", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/admin/alerts", () => ({ sendAdminAlert: vi.fn() }));
vi.mock("@/lib/payments/refunds", () => ({ refundOrder: mocks.refundOrder, unsettledRefundKeys: async () => [] }));
vi.mock("./order-thread", () => ({ postOrderEvent: vi.fn() }));
vi.mock("./dispute-command", () => ({ openDisputeCommand: vi.fn() }));

import { acceptRefund } from "./dispute-actions";

function form(fields: Record<string, string>) {
  const data = new FormData();
  data.set("order_id", ORDER);
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

const CHANGED = "The seller changed this offer. Have a look at the new one first.";

beforeEach(() => {
  mocks.calls.length = 0;
  mocks.refundOrder.mockClear();
  mocks.revalidatePath.mockClear();
  mocks.order = {
    id: ORDER,
    buyer_id: BUYER,
    seller_id: "seller",
    status: "disputed",
    refund_offer_cents: 5000,
    refund_offered_at: OFFERED_AT,
    refund_offer_expires_at: new Date(Date.now() + 3_600_000).toISOString(),
  };
});

describe("accepting a refund offer accepts the one the buyer saw", () => {
  it("refuses an older offer's amount, before anything is claimed, and reads the page again", async () => {
    const result = await acceptRefund({}, form({ refund_offered_at: "2026-12-15T09:00:00+00:00", refund_offer_cents: "20000" }));
    expect(result).toEqual({ error: CHANGED });
    expect(mocks.calls.filter((c) => c.op === "update")).toEqual([]);
    expect(mocks.refundOrder).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/orders/${ORDER}`);
  });

  it("refuses the same time with a different amount, and a form naming no offer", async () => {
    expect(await acceptRefund({}, form({ refund_offered_at: OFFERED_AT, refund_offer_cents: "20000" }))).toEqual({ error: CHANGED });
    expect(await acceptRefund({}, form({}))).toEqual({ error: CHANGED });
    expect(mocks.calls.filter((c) => c.op === "update")).toEqual([]);
    expect(mocks.refundOrder).not.toHaveBeenCalled();
  });

  it("accepts the offer it names: claimed and reserved in one locked step, keyed to that offer", async () => {
    const result = await acceptRefund({}, form({ refund_offered_at: OFFERED_AT, refund_offer_cents: "5000" }));
    expect(result.error).toBeUndefined();
    // No separate claim before the refund: claim_refund_offer does both.
    expect(mocks.calls.filter((c) => c.op === "update")).toEqual([]);
    expect(mocks.refundOrder).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        amountCents: 5000,
        requestKey: `offer:${ORDER}:${OFFERED_AT}`,
        offerClaim: { buyerId: BUYER, offeredAt: OFFERED_AT },
      })
    );
  });
});

describe("Round 9 (4): two offers can't both be accepted on one dispute", () => {
  it("a refused claim (another offer accepted first, or this one changed) claims nothing and gives nothing back", async () => {
    mocks.refundOrder.mockResolvedValueOnce({ ok: false, refused: true, ineligible: true, code: "claimed", error: "x" } as never);
    expect(await acceptRefund({}, form({ refund_offered_at: OFFERED_AT, refund_offer_cents: "5000" }))).toEqual({
      error: "This refund is already being processed.",
    });
    mocks.refundOrder.mockResolvedValueOnce({ ok: false, refused: true, ineligible: true, code: "changed", error: "x" } as never);
    expect(await acceptRefund({}, form({ refund_offered_at: OFFERED_AT, refund_offer_cents: "5000" }))).toEqual({ error: CHANGED });
    // Nothing was claimed, so nothing is restored over someone else's claim.
    expect(mocks.calls.filter((c) => c.op === "update")).toEqual([]);
  });

  it("a refund the card provider refused gives the same offer back to accept again", async () => {
    mocks.refundOrder.mockResolvedValueOnce({ ok: false, refused: true, error: "Your card issuer declined the refund." } as never);
    const result = await acceptRefund({}, form({ refund_offered_at: OFFERED_AT, refund_offer_cents: "5000" }));
    expect(result).toEqual({ error: "Your card issuer declined the refund." });
    expect(mocks.calls).toContainEqual({ table: "orders", op: "update", value: { refund_offered_at: OFFERED_AT } });
  });
});
