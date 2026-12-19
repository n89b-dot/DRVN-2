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
  guest: vi.fn(),
  guestForOrder: vi.fn(),
  steps: vi.fn(),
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
  loadGuestCheckoutForOrder: mocks.guestForOrder,
  isOrderId: (value: unknown) => typeof value === "string" && /^[0-9a-f-]{36}$/.test(value),
}));
vi.mock("@/lib/guest-checkout", () => ({ readGuestReceipts: mocks.guest }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/checkout-key", () => ({ readCheckoutKey: mocks.key }));
vi.mock("@/lib/payments/customers", () => ({ listSavedCards: async () => [] }));
vi.mock("@/lib/payments/provider", () => ({ paymentsAreLive: () => false }));
vi.mock("@/components/livesheet", () => ({ Rv: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("./checkout-steps", () => ({
  CheckoutSteps: (props: Record<string, unknown>) => {
    mocks.steps(props);
    return <form>steps</form>;
  },
}));
vi.mock("./checkout-totals-context", () => ({
  CheckoutHeadline: () => null,
  CheckoutHeadlineLabel: () => null,
  CheckoutHeadlineTotal: () => null,
  CheckoutLines: () => null,
  CheckoutPartCount: () => null,
  CheckoutSellersNote: () => null,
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

const hold = (orderId: string, kind: "cart" | "offer" = "cart") => ({
  kind,
  orderId,
  href: kind === "cart" ? `/checkout?order=${orderId}` : `/orders/${orderId}/checkout`,
  title: "Intercooler",
  reservedUntil: null,
});
const live = (orderIds = [ORDER], shipping: Record<string, unknown> = {}) => ({
  state: "live",
  attempt: { orderIds, listingIds: ["l0"], resume: { shipping, quoteIds: {} } },
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.user.mockReturnValue({ id: "buyer-1" });
  mocks.cart.mockResolvedValue(summary(0));
  mocks.inFlight.mockResolvedValue(summary(1));
  mocks.resume.mockResolvedValue({ state: "missing" });
  mocks.byOrder.mockResolvedValue(live());
  mocks.holds.mockResolvedValue(new Map([["l0", hold(ORDER)]]));
  mocks.key.mockResolvedValue(null);
  mocks.guest.mockResolvedValue([]);
});

it("walk-through issue 2: with nothing new to buy, checkout opens the buyer's own held checkout by its order", async () => {
  await expect(render()).rejects.toThrow(`redirect:/checkout?order=${ORDER}`);
  expect(mocks.byOrder).toHaveBeenCalledWith("buyer-1", ORDER);
});

it("an accepted offer's hold is finished on its own page, never folded into a cart checkout", async () => {
  mocks.holds.mockResolvedValue(new Map([["l0", hold(ORDER, "offer")]]));
  await expect(render()).rejects.toThrow("redirect:/cart");
  expect(mocks.byOrder).not.toHaveBeenCalled();
});

it("a checkout this browser can already resume by its key stays as it is", async () => {
  mocks.key.mockResolvedValue("22222222-2222-4222-8222-222222222222");
  mocks.resume.mockResolvedValue(live());
  await expect(render()).resolves.toContain("steps");
  expect(mocks.inFlight).toHaveBeenCalledWith("buyer-1", [ORDER], ["l0"]);
  expect(mocks.holds).not.toHaveBeenCalled();
});

it("a cart with parts to buy checks those out", async () => {
  mocks.cart.mockResolvedValue(summary(1));
  await expect(render()).resolves.toContain("steps");
  expect(mocks.holds).not.toHaveBeenCalled();
});

it("a checkout opened by its order isn't sent anywhere else", async () => {
  await expect(render({ order: ORDER })).resolves.toContain("steps");
  expect(mocks.holds).not.toHaveBeenCalled();
  expect(mocks.steps).toHaveBeenCalledWith(expect.objectContaining({ orderId: ORDER }));
});

// Review finding 10: a fresh basket is a fresh checkout. An earlier pickup
// checkout this browser remembers must not lend it its details or its key.
it("review finding 10: a fresh basket ignores the remembered pickup checkout", async () => {
  const remembered = "22222222-2222-4222-8222-222222222222";
  mocks.key.mockResolvedValue(remembered);
  mocks.resume.mockResolvedValue(live([ORDER], { isCollection: true }));
  mocks.cart.mockResolvedValue({ ...summary(1), allowsCollection: false });

  await expect(render()).resolves.toContain("steps");

  expect(mocks.resume).not.toHaveBeenCalled();
  const props = mocks.steps.mock.calls[0][0] as Record<string, unknown>;
  expect(props.resume ?? null).toBeNull();
  expect(props.idempotencyKey).not.toBe(remembered);
  expect(props.bindBasket).toBe(true);
});

// Review finding 11: an explicit order is reopened, or the page says why.
it("review finding 11: an explicit order that can't be reopened says so once, with no redirect", async () => {
  for (const state of ["missing", "ended", "error"] as const) {
    mocks.byOrder.mockResolvedValueOnce({ state });
    const html = await render({ order: ORDER });
    expect(html).toContain("We couldn&#x27;t reopen this checkout.");
    expect(html).toContain("Nothing new was charged");
    expect(html).toContain('href="/orders?view=purchases"');
    expect(html.includes(`href="/checkout?order=${ORDER}"`)).toBe(state === "error");
  }
  expect(mocks.cart).not.toHaveBeenCalled();
  expect(mocks.steps).not.toHaveBeenCalled();
});

it("review finding 11: a hold whose checkout can't be reopened is never redirected to", async () => {
  mocks.byOrder.mockResolvedValue({ state: "missing" });
  const html = await render();
  expect(html).toContain("We couldn&#x27;t reopen this checkout.");
  expect(mocks.steps).not.toHaveBeenCalled();
});

it("review finding 11: a basket that can't be read says so, never an empty cart", async () => {
  mocks.cart.mockRejectedValue(new Error("payouts read failed"));
  const html = await render();
  expect(html).toContain("We couldn&#x27;t reopen this checkout.");
  expect(html).toContain('href="/checkout"');
});

it("review finding 11: signed out, an order link asks to sign in and comes back to the same checkout", async () => {
  mocks.user.mockReturnValue(null);
  await expect(render({ order: ORDER })).rejects.toThrow(
    `redirect:/login?next=${encodeURIComponent(`/checkout?order=${ORDER}`)}`,
  );
  expect(mocks.byOrder).not.toHaveBeenCalled();
});

it("review finding 11: an order that isn't an id gets the recovery page, signed in or out", async () => {
  for (const user of [null, { id: "buyer-1" }]) {
    mocks.user.mockReturnValue(user);
    const html = await render({ order: "not-an-order" });
    expect(html).toContain("We couldn&#x27;t reopen this checkout.");
  }
  expect(mocks.byOrder).not.toHaveBeenCalled();
});

// Second review, findings 8 and 9. What a receipt proves is tested with real
// receipts in src/lib/guest-recovery.test.ts.
const OTHER = "33333333-3333-4333-8333-333333333333";

it("second review finding 9: a guest's Finish checkout opens that checkout while another part waits in the cart", async () => {
  mocks.user.mockReturnValue(null);
  mocks.cart.mockResolvedValue(summary(1));
  mocks.guestForOrder.mockResolvedValue(live([ORDER], { isCollection: true }));

  await expect(render({ guestOrder: ORDER })).resolves.toContain("steps");

  expect(mocks.cart).not.toHaveBeenCalled();
  expect(mocks.inFlight).toHaveBeenCalledWith(null, [ORDER], ["l0"]);
  expect(mocks.steps).toHaveBeenCalledWith(expect.objectContaining({
    guestOrderId: ORDER, orderIds: [ORDER], linked: true, allowsCollection: true,
    resume: { shipping: { isCollection: true }, quoteIds: {} },
  }));
});

it("second review finding 9: a guest link this browser has no receipt for shows no order and no other checkout", async () => {
  mocks.user.mockReturnValue(null);
  mocks.cart.mockResolvedValue(summary(1));
  mocks.guest.mockResolvedValue([[OTHER]]);
  mocks.guestForOrder.mockResolvedValue({ state: "missing" });

  const html = await render({ guestOrder: ORDER });

  expect(html).toContain("We couldn&#x27;t reopen this checkout.");
  expect(html).not.toContain("/orders?view=purchases");
  expect(mocks.guestForOrder.mock.calls).toEqual([[ORDER]]);
  expect(mocks.steps).not.toHaveBeenCalled();
});

it("second review finding 9: a guest link for a checkout already paid for shows that order", async () => {
  mocks.user.mockReturnValue(null);
  mocks.guestForOrder.mockResolvedValue({ state: "ended", paid: true });
  await expect(render({ guestOrder: ORDER })).rejects.toThrow(`redirect:/order-placed?order=${ORDER}`);
});

it("second review finding 8: with nothing new to buy, a guest's newest live checkout opens with its own details", async () => {
  mocks.user.mockReturnValue(null);
  mocks.guest.mockResolvedValue([[OTHER], [ORDER]]);
  mocks.guestForOrder.mockImplementation(async (id: string) =>
    id === ORDER ? live([ORDER], { isCollection: true }) : { state: "ended" });

  await expect(render()).resolves.toContain("steps");

  expect(mocks.steps).toHaveBeenCalledWith(expect.objectContaining({
    guestOrderId: ORDER, resume: expect.objectContaining({ shipping: { isCollection: true } }),
  }));
});
