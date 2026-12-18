import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";

/**
 * OS-W17 — the cart a checkout sends the buyer back to.
 * N482: it renders the reason it was sent (`?error=`), which it used to drop.
 * N85: a part the buyer's own unfinished checkout holds reads as theirs to
 * finish, not "Someone else has this reserved".
 */

const mocks = vi.hoisted(() => ({
  cartIds: vi.fn(),
  listings: vi.fn(),
  holds: vi.fn(),
  unpaid: vi.fn(),
}));

function query(table: string) {
  const result = () => (table === "listings" ? mocks.listings() : { data: [], error: null });
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "order"]) builder[method] = () => builder;
  builder.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
    Promise.resolve(result()).then(resolve, reject);
  return builder;
}

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "buyer-1" } } }) },
    from: (table: string) => query(table),
  }),
}));
vi.mock("@/lib/cart", () => ({ getCartIds: mocks.cartIds }));
vi.mock("@/lib/checkout-data", () => ({ loadOwnCheckoutHolds: mocks.holds }));
vi.mock("@/lib/payments/provider", () => ({ paymentsAreLive: () => false }));
vi.mock("@/lib/payments/connect", () => ({ sellersNotTakingPayment: mocks.unpaid }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/viewer-timezone-server", () => ({ readerTimeZone: async () => "UTC" }));
vi.mock("@/features/commerce/cart-remove-button", () => ({
  CartRemoveButton: ({ label, cartOnly }: { label?: string; cartOnly?: boolean }) => (
    <button data-cart-only={cartOnly ? "yes" : undefined}>{label ?? "Remove"}</button>
  ),
}));

const { default: CartPage } = await import("./page");

/** A typed hold (review finding 12), as loadOwnCheckoutHolds gives one. */
function hold(href: string, extra: Record<string, unknown> = {}) {
  const offer = href.startsWith("/orders/");
  const orderId = offer ? href.split("/")[2] : (href.split("order=")[1] ?? "guest-order");
  return { kind: offer ? "offer" : "cart", orderId, href, title: null, reservedUntil: null, ...extra };
}

const listing = (status: string) => ({
  id: "listing-1",
  title: "Intercooler",
  price_cents: 25000,
  shipping_cents: 1200,
  allows_collection: false,
  currency: "USD",
  status,
  seller_id: "seller-1",
});

async function render(error?: string) {
  return renderToStaticMarkup(await CartPage({ searchParams: Promise.resolve({ error }) }));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.cartIds.mockResolvedValue(["listing-1"]);
  mocks.listings.mockReturnValue({ data: [listing("active")], error: null });
  mocks.holds.mockResolvedValue(new Map());
  mocks.unpaid.mockResolvedValue(new Set());
});

it("N482: shows why a payment sent the buyer back to the cart", async () => {
  const html = await render("payment-failed");
  expect(html).toContain("Payment didn&#x27;t go through");
  expect(html).toContain('role="alert"');
});

it("N482: shows nothing extra without an error", async () => {
  const html = await render();
  expect(html).not.toContain('role="alert"');
});

it("N85: the buyer's own held part says their checkout holds it, with the way to finish", async () => {
  mocks.listings.mockReturnValue({ data: [listing("reserved")], error: null });
  mocks.holds.mockResolvedValue(new Map([["listing-1", hold("/checkout")]]));

  const html = await render();

  expect(html).toContain("Your checkout is holding this");
  expect(html).not.toContain("Someone else has this reserved");
  expect(html).toContain('href="/checkout"');
  expect(html).toContain("Finish checkout");
});

it("Edit cart: a held part has Let it go beside Finish checkout, so the basket can change", async () => {
  mocks.listings.mockReturnValue({ data: [listing("reserved")], error: null });
  mocks.holds.mockResolvedValue(new Map([["listing-1", hold("/checkout?order=11111111-1111-4111-8111-111111111111")]]));

  const html = await render();

  expect(html).toContain("Finish checkout");
  expect(html).toContain("<button>Let it go</button>");
  // The summary's Finish checkout resumes the same held checkout by order.
  expect(html.match(/href="\/checkout\?order=11111111-1111-4111-8111-111111111111"/g)?.length).toBe(2);
});

it("a part reserved by another buyer still says so", async () => {
  mocks.listings.mockReturnValue({ data: [listing("reserved")], error: null });

  const html = await render();

  expect(html).toContain("Someone else has this reserved");
  expect(html).not.toContain("Finish checkout");
});

it("review item 6: DRVN Shipping is worked out at checkout, never free, and the figure without it isn't the total", async () => {
  mocks.listings.mockReturnValue({ data: [{ ...listing("active"), shipping_cents: 0, shipping_mode: "drvn" }], error: null });
  const html = await render();
  expect(html).not.toContain("Free shipping");
  expect(html).not.toMatch(/>Free</);
  expect(html).toContain("Shipping calculated at checkout");
  expect(html).toContain("Calculated at checkout");
  expect(html).toContain("Before shipping");
  expect(html).not.toContain("You pay");
});

it("review item 6: flat shipping still says its figure, and the total is what you pay", async () => {
  mocks.listings.mockReturnValue({ data: [{ ...listing("active"), shipping_mode: "flat" }], error: null });
  const html = await render();
  expect(html).toContain("+ $12 shipping");
  expect(html).toContain("You pay");
  expect(html).not.toContain("Before shipping");
});

it("round 9, finding 21: a mixed basket's figure says it includes the known shipping, and the fee is an estimate until the rate", async () => {
  mocks.listings.mockReturnValue({
    data: [
      { ...listing("active"), shipping_mode: "flat" },
      { ...listing("active"), id: "listing-2", shipping_cents: 0, shipping_mode: "drvn" },
    ],
    error: null,
  });
  mocks.cartIds.mockResolvedValue(["listing-1", "listing-2"]);
  const html = await render();
  expect(html).toContain("Subtotal including known shipping");
  expect(html).not.toContain("Before shipping");
  expect(html).toContain("an estimate until the carrier rate is known");
});

it("round 9, finding 21: with flat shipping alone the fee is said as it is", async () => {
  mocks.listings.mockReturnValue({ data: [{ ...listing("active"), shipping_mode: "flat" }], error: null });
  const html = await render();
  expect(html).not.toContain("an estimate");
});

it("walk-through issue 1: a part whose seller can't be paid yet says so, and isn't in the total or the checkout", async () => {
  mocks.unpaid.mockResolvedValue(new Set(["seller-1"]));
  const html = await render();
  expect(mocks.unpaid).toHaveBeenCalledWith(["seller-1"]);
  expect(html).toContain("Can&#x27;t be bought yet: the seller hasn&#x27;t set up payouts");
  expect(html).toContain("1 part can&#x27;t be bought right now");
  expect(html).not.toContain("Proceed to checkout");
});

it("walk-through issue 2: a part the buyer's own checkout holds shows in the cart even when the cart lost it", async () => {
  mocks.cartIds.mockResolvedValue([]);
  mocks.listings.mockReturnValue({ data: [listing("reserved")], error: null });
  mocks.holds.mockResolvedValue(new Map([["listing-1", hold("/checkout?order=11111111-1111-4111-8111-111111111111")]]));

  const html = await render();

  expect(html).not.toContain("Your cart is empty");
  expect(html).toContain("Your checkout is holding this");
  expect(html).toContain('href="/checkout?order=11111111-1111-4111-8111-111111111111"');
});

it("an accepted offer's held order isn't added to the cart", async () => {
  mocks.cartIds.mockResolvedValue([]);
  mocks.holds.mockResolvedValue(new Map([["listing-1", hold("/orders/11111111-1111-4111-8111-111111111111/checkout")]]));
  const html = await render();
  expect(html).toContain("Your cart is empty");
});

const ORDER_A = "11111111-1111-4111-8111-111111111111";
const ORDER_B = "22222222-2222-4222-8222-222222222222";

it("walk-through issue 2: held parts and new parts are two things: the checkout to finish, and the cart to check out", async () => {
  mocks.cartIds.mockResolvedValue(["listing-1", "listing-2"]);
  mocks.listings.mockReturnValue({
    data: [listing("reserved"), { ...listing("active"), id: "listing-2", title: "Turbo manifold" }],
    error: null,
  });
  mocks.holds.mockResolvedValue(new Map([["listing-1", hold(`/checkout?order=${ORDER_A}`)]]));

  const html = await render();

  expect(html).toContain("In your checkout");
  expect(html).not.toContain("can&#x27;t be bought right now");
  expect(html).toContain("Cart · 1 part");
  // The cart's own button checks out the new part; the held one is finished on its own.
  expect(html).toContain('href="/checkout"');
  expect(html.match(new RegExp(`href="/checkout\\?order=${ORDER_A}"`, "g"))?.length).toBe(1);
  expect(html.indexOf("In your checkout")).toBeLessThan(html.indexOf("Turbo manifold"));
});

it("walk-through issue 2: each live checkout is listed with its own Finish checkout, so none is hidden", async () => {
  mocks.cartIds.mockResolvedValue([]);
  mocks.listings.mockReturnValue({
    data: [listing("reserved"), { ...listing("reserved"), id: "listing-2", title: "Turbo manifold" }],
    error: null,
  });
  mocks.holds.mockResolvedValue(new Map([
    ["listing-1", hold(`/checkout?order=${ORDER_A}`)],
    ["listing-2", hold(`/checkout?order=${ORDER_B}`)],
  ]));

  const html = await render();

  expect(html).toContain(`href="/checkout?order=${ORDER_A}"`);
  expect(html).toContain(`href="/checkout?order=${ORDER_B}"`);
  expect(html.match(/<button>Let it go<\/button>/g)?.length).toBe(2);
});

// Review finding 12: an accepted offer is its own agreement.
it("review finding 12: an accepted cart offer has Finish checkout and Remove from cart, never Let it go", async () => {
  mocks.listings.mockReturnValue({ data: [listing("reserved")], error: null });
  mocks.holds.mockResolvedValue(new Map([["listing-1", hold(`/orders/${ORDER_A}/checkout`)]]));

  const html = await render();

  expect(html).toContain("Your offer was accepted");
  expect(html).toContain(`href="/orders/${ORDER_A}/checkout"`);
  expect(html).toContain('<button data-cart-only="yes">Remove from cart</button>');
  expect(html).toContain("Removing it from your cart keeps your accepted offer.");
  expect(html).not.toContain("Let it go");
  expect(html).not.toContain("Your checkout is holding this");
});

// Review finding 13: each hold says its own stored end.
it("review finding 13: a cart hold and an accepted offer each show their own stored end", async () => {
  mocks.cartIds.mockResolvedValue(["listing-1", "listing-2"]);
  mocks.listings.mockReturnValue({
    data: [listing("reserved"), { ...listing("reserved"), id: "listing-2", title: "Turbo manifold" }],
    error: null,
  });
  const cartEnds = new Date(Date.now() + 15 * 60_000).toISOString();
  const offerEnds = new Date(Date.now() + 24 * 3_600_000).toISOString();
  mocks.holds.mockResolvedValue(new Map([
    ["listing-1", hold(`/checkout?order=${ORDER_A}`, { reservedUntil: cartEnds })],
    ["listing-2", hold(`/orders/${ORDER_B}/checkout`, { reservedUntil: offerEnds })],
  ]));

  const html = await render();

  expect(html.match(/Held until/g)?.length).toBe(2);
  expect(html).toContain(`dateTime="${cartEnds}"`);
  expect(html).toContain(`dateTime="${offerEnds}"`);
  expect(html).not.toContain("half an hour");
});

it("review finding 13: no stored end, no time promised; a passed one says the payment is being checked", async () => {
  mocks.listings.mockReturnValue({ data: [listing("reserved")], error: null });
  mocks.holds.mockResolvedValue(new Map([["listing-1", hold(`/checkout?order=${ORDER_A}`)]]));
  expect(await render()).not.toContain("Held until");

  mocks.holds.mockResolvedValue(new Map([
    ["listing-1", hold(`/checkout?order=${ORDER_A}`, { reservedUntil: new Date(Date.now() - 60_000).toISOString() })],
  ]));
  expect(await render()).toContain("We&#x27;re checking this payment.");
});
