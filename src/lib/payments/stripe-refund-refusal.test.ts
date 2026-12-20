import { beforeEach, describe, expect, it, vi } from "vitest";
import Stripe from "stripe";

/**
 * Stripe's refusal of a refund request is final or temporary (refund
 * retries): a final one stops the order's automatic refund at once, a
 * temporary one is tried again a few times. An unknown outcome (a timeout)
 * is never a refusal.
 */

const state = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("stripe", async (importOriginal) => {
  const actual = await importOriginal<{ default: typeof Stripe }>();
  class FakeStripe {
    refunds = { create: state.create };
    static errors = actual.default.errors;
  }
  return { default: FakeStripe };
});

import { StripePaymentProvider, refundRefusal } from "./stripe";

function refused(code: string, statusCode = 400) {
  return Stripe.errors.StripeError.generate({ type: "invalid_request_error", code, message: code, statusCode } as never);
}

beforeEach(() => {
  process.env.STRIPE_SECRET_KEY = "sk_test_unit";
  state.create.mockReset();
});

describe("a refused refund is final or temporary (refund retries)", () => {
  it("can never succeed with no such payment, a refunded charge or a charge Stripe won't refund", () => {
    expect(refundRefusal({ code: "resource_missing" })).toBe("final");
    expect(refundRefusal({ code: "charge_already_refunded" })).toBe("final");
    expect(refundRefusal({ code: "charge_disputed" })).toBe("final");
    expect(refundRefusal({})).toBe("final");
  });

  it("may pass later when the balance is short", () => {
    expect(refundRefusal({ code: "balance_insufficient" })).toBe("temporary");
  });

  it("carries the refusal on the provider's answer", async () => {
    state.create.mockRejectedValueOnce(refused("resource_missing", 404));
    await expect(new StripePaymentProvider().refund("pi_gone", 1000, { idempotencyKey: "k1" }))
      .resolves.toMatchObject({ status: "failed", refusal: "final" });
    state.create.mockRejectedValueOnce(refused("balance_insufficient"));
    await expect(new StripePaymentProvider().refund("pi_short", 1000, { idempotencyKey: "k2" }))
      .resolves.toMatchObject({ status: "failed", refusal: "temporary" });
  });

  it("never calls a timeout a refusal", async () => {
    state.create.mockRejectedValueOnce(
      Stripe.errors.StripeError.generate({ type: "api_error", message: "timed out", statusCode: 500 } as never)
    );
    const timedOut = await new StripePaymentProvider().refund("pi_slow", 1000, { idempotencyKey: "k3" });
    expect(timedOut.status).toBe("unknown");
    expect(timedOut).not.toHaveProperty("refusal");
    state.create.mockRejectedValueOnce(new Error("socket hang up"));
    const dropped = await new StripePaymentProvider().refund("pi_slow", 1000, { idempotencyKey: "k3" });
    expect(dropped.status).toBe("unknown");
    expect(dropped).not.toHaveProperty("refusal");
  });
});
