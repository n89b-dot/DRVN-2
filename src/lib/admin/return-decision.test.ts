import { beforeEach, describe, expect, it, vi } from "vitest";

// Round 9, review five (8): support decides an escalated return. Settling is
// one audited database command (return.settle) that moves the return to
// received with the decided amount; the return is then completed the normal
// way, which refunds that amount. Rejecting decides it for the seller.

const mocks = vi.hoisted(() => ({
  context: vi.fn(),
  audited: vi.fn(),
  completeReturn: vi.fn(),
  fresh: null as Record<string, unknown> | null,
  entries: [] as unknown[],
}));

vi.mock("./guard", () => ({ getAdminContext: mocks.context }));
vi.mock("./audit", async (original) => ({ ...(await original<typeof import("./audit")>()), auditedAction: mocks.audited }));
vi.mock("@/features/commerce/returns", () => ({ completeReturn: mocks.completeReturn }));
vi.mock("@/lib/revalidate", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/money-worker", () => ({ runMoneyWorkerPass: vi.fn() }));
vi.mock("@/lib/payments/refunds", () => ({ refundOrder: vi.fn() }));
vi.mock("@/lib/payments/settlement", () => ({ markWebhookEventProcessed: vi.fn() }));
vi.mock("@/lib/payments/late-refund-recovery", () => ({ verifyLateRefundRecovery: vi.fn() }));
vi.mock("./alerts", () => ({ sendAdminAlert: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => {
      const builder: Record<string, unknown> = {};
      builder.select = () => builder;
      builder.eq = () => builder;
      builder.maybeSingle = async () => ({ data: mocks.fresh, error: null });
      return builder;
    },
  }),
}));

import { adminRejectReturn, adminSettleReturn } from "./actions";

const ORDER = "7a1c2b9e-1a2b-4c3d-8e9f-0a1b2c3d4e5f";
const RETURN = "1b2c3d4e-5f60-4718-9a0b-1c2d3e4f5a6b";
const form = (amount?: string) => {
  const data = new FormData();
  data.set("order_id", ORDER);
  data.set("return_id", RETURN);
  data.set("reason", "Seller contests; the buyer is owed the part");
  if (amount !== undefined) data.set("amount", amount);
  return data;
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.entries = [];
  mocks.context.mockResolvedValue({ userId: "admin-1", role: "admin" });
  mocks.audited.mockImplementation(async (_admin, entry) => {
    mocks.entries.push(entry);
    return {};
  });
  mocks.fresh = { id: RETURN, order_id: ORDER, status: "received", refund_amount_cents: 3000, label_deduction_cents: 0 };
  mocks.completeReturn.mockResolvedValue({ ok: true });
});

describe("support settles an escalated return for its own amount (review five, 8)", () => {
  it("runs return.settle with the decided amount, then completes the return the normal way", async () => {
    const result = await adminSettleReturn(null, form("30.00"));
    expect(mocks.entries).toEqual([
      expect.objectContaining({
        action: "return.settle",
        subjectType: "return",
        subjectId: RETURN,
        orderId: ORDER,
        metadata: { amountCents: 3000 },
      }),
    ]);
    expect(mocks.completeReturn).toHaveBeenCalledWith(expect.anything(), mocks.fresh);
    expect(result).toEqual({ ok: expect.stringContaining("$30 refunded") });
  });

  it("needs an amount: the whole order is the existing refund, not this", async () => {
    for (const amount of ["", "0", "-5", "abc"]) {
      expect(await adminSettleReturn(null, form(amount))).toEqual({ error: expect.any(String) });
    }
    expect(mocks.audited).not.toHaveBeenCalled();
    expect(mocks.completeReturn).not.toHaveBeenCalled();
  });

  it("says so when the database refuses, and completes nothing", async () => {
    mocks.audited.mockRejectedValue(new Error("That is more than is left to refund on this order"));
    expect(await adminSettleReturn(null, form("120"))).toEqual({ error: "That is more than is left to refund on this order" });
    expect(mocks.completeReturn).not.toHaveBeenCalled();
  });

  it("reports a refund still being confirmed, which the return worker finishes", async () => {
    mocks.completeReturn.mockResolvedValue({ ok: false, pending: true });
    const result = await adminSettleReturn(null, form("30"));
    expect(result).toEqual({ ok: expect.stringContaining("being confirmed") });
  });
});

describe("support decides an escalated return for the seller (review five, 8)", () => {
  it("runs return.reject, audited, and refunds nothing", async () => {
    const result = await adminRejectReturn(null, form());
    expect(mocks.entries).toEqual([
      expect.objectContaining({ action: "return.reject", subjectType: "return", subjectId: RETURN, orderId: ORDER }),
    ]);
    expect(mocks.completeReturn).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: expect.any(String) });
  });
});
