import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";

/**
 * Walk-through issue 2: a buyer who went back from the payment step and
 * opens checkout again carries on with the checkout they started (resumed
 * by its order), instead of a fresh one that their own hold refuses.
 */

const ORDER = "11111111-1111-4111-8111-111111111111";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  cart: vi.fn(),
  inFlight: vi.fn(),
  resume: vi.fn(),
  byOrder: vi.fn(),
  holds: vi.fn(),
  key: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: mocks.user() } }) } }),
}));
vi.mock("@/lib/checkout-data", () => ({
  loadCartSummary: mocks.cart,
  loadInFlightCheckout: mocks.inFlight,
  loadCheckoutResume: mocks.resume,
  loadCheckoutResumeForOrder: mocks.byOrder,
  loadOwnCheckoutHolds: mocks.holds,
}));
vi.mock("@/lib/checkout-key", () => ({ readCheckoutKey: mocks.key }));
vi.mock("@/lib/payments/customers", () => ({ listSavedCards: async () => [] }));
vi.mock("@/lib/payments/provider", () => ({ paymentsAreLive: () => false }));
vi.mock("@/components/livesheet", () => ({ Rv: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("./checkout-steps", () => ({ CheckoutSteps: () => <form>steps</form> }));
vi.mock("./checkout-totals-context", () => ({
  CheckoutHeadline: () => null,
  CheckoutHeadlineLabel: () => null,
  CheckoutHeadlineTotal: () => null,
  CheckoutTotalRows: () => null,
  CheckoutTotalsProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

const { default: CheckoutPage } = await import("./page");

const summary = (lines: number) => ({
  lines: Array.from({ length: lines }, (_, i) => ({
    id: `l${i}`, title: "Intercooler", priceCents: 5000, shippingCents: 0, sellerId: "s", sellerName: "Seller", coverUrl: null, allowsCollection: false,
  })),
  unavailable: [], goodsCents: 5000 * lines, shippingCents: 0, totalCents: 5000 * lines, feeCents: 0, sellerCount: 1,
  allowsCollection: false, mixedFulfilment: false, drvnLines: [],
});

async function render(params: Record<string, string> = {}) {
  return renderToStaticMarkup(await CheckoutPage({ searchParams: Promise.resolve(params) }));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.user.mockReturnValue({ id: "buyer-1" });
  mocks.cart.mockResolvedValue(summary(0));
  mocks.inFlight.mockResolvedValue(summary(1));
  mocks.resume.mockResolvedValue(null);
  mocks.byOrder.mockResolvedValue(null);
  mocks.holds.mockResolvedValue(new Map([["l0", `/checkout?order=${ORDER}`]]));
  mocks.key.mockResolvedValue(null);
});

it("walk-through issue 2: with nothing new to buy, checkout opens the buyer's own held checkout by its order", async () => {
  await expect(render()).rejects.toThrow(`redirect:/checkout?order=${ORDER}`);
});

it("an accepted offer's hold is finished on its own page, never folded into a cart checkout", async () => {
  mocks.holds.mockResolvedValue(new Map([["l0", `/orders/${ORDER}/checkout`]]));
  await expect(render()).resolves.toContain("steps");
});

it("a checkout this browser can already resume by its key stays as it is", async () => {
  mocks.key.mockResolvedValue("22222222-2222-4222-8222-222222222222");
  mocks.resume.mockResolvedValue({ shipping: {}, quoteIds: {} });
  await expect(render()).resolves.toContain("steps");
  expect(mocks.holds).not.toHaveBeenCalled();
});

it("a cart with parts to buy checks those out", async () => {
  mocks.cart.mockResolvedValue(summary(1));
  await expect(render()).resolves.toContain("steps");
  expect(mocks.holds).not.toHaveBeenCalled();
});

it("a checkout opened by its order isn't sent anywhere else", async () => {
  mocks.byOrder.mockResolvedValue({ resume: { shipping: {}, quoteIds: {} }, orderIds: [ORDER] });
  await expect(render({ order: ORDER })).resolves.toContain("steps");
  expect(mocks.holds).not.toHaveBeenCalled();
});
