import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * N97: the accepted-offer checkout shows when the hold really ends — the
 * reserved listing's persisted reserved_until — not 24 hours after the order
 * was created.
 */

const mocks = vi.hoisted(() => ({
  rows: new Map<string, { data: unknown; error: unknown }>(),
}));

function query(table: string) {
  const result = () => mocks.rows.get(table) ?? { data: null, error: null };
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "order"]) builder[method] = () => builder;
  builder.maybeSingle = async () => result();
  builder.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
    Promise.resolve(result()).then(resolve, reject);
  return builder;
}

// The reader's zone is a cookie; here it is not known yet.
vi.mock("@/lib/viewer-timezone-server", () => ({ readerTimeZone: async () => null }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("notFound");
  },
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "buyer-1" } } }) },
    from: (table: string) => query(table),
  }),
}));
vi.mock("@/lib/payments/customers", () => ({ listSavedCards: async () => [] }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/features/commerce/actions", () => ({ completeReservedOrder: vi.fn() }));
vi.mock("@/app/(discover)/checkout/checkout-steps", () => ({ CheckoutSteps: () => <div data-form="checkout" /> }));

const { default: CompleteOrderPage } = await import("./page");
const { holdLeft, reservationHoldEndsAt } = await import("@/lib/checkout-hold");

const ORDER = {
  id: "aaaaaaaa-1111-4111-8111-111111111111",
  buyer_id: "buyer-1",
  seller_id: "seller-1",
  seller_label: null,
  status: "pending",
  origin_offer_id: "offer-1",
  // Created three days before the hold was set: created_at + 24h would be
  // long past.
  created_at: "2026-11-01T10:00:00.000Z",
  subtotal_cents: 50000,
  shipping_cents: 0,
  total_cents: 50000,
  currency: "USD",
};

async function render() {
  return renderToStaticMarkup(await CompleteOrderPage({ params: Promise.resolve({ id: ORDER.id }) }));
}

beforeEach(() => {
  // The page reads the clock: it is the morning of Nov 5.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-05T10:00:00.000Z"));
  mocks.rows.clear();
  mocks.rows.set("orders", { data: ORDER, error: null });
  mocks.rows.set("order_items", { data: [{ id: "item-1", listing_id: "listing-1", title: "Turbo manifold", price_cents: 50000 }], error: null });
  mocks.rows.set("profiles", { data: { display_name: "Kaito", username: "kaito" }, error: null });
  mocks.rows.set("listing_images", { data: [], error: null });
  mocks.rows.set("offer_rounds", { data: [], error: null });
});

describe("accepted-offer hold countdown", () => {
  it("renders the persisted hold expiry, not 24 hours from creation", async () => {
    mocks.rows.set("listings", {
      data: [{ id: "listing-1", allows_collection: false, reserved_until: "2026-11-05T18:30:00.000Z" }],
      error: null,
    });
    const html = await render();
    expect(html).toContain('dateTime="2026-11-05T18:30:00.000Z"');
    expect(html).not.toContain("2026-11-02T10:00:00.000Z");
  });

  it("promises no time when the hold can't be read", async () => {
    mocks.rows.set("listings", { data: [{ id: "listing-1", allows_collection: false, reserved_until: null }], error: null });
    const html = await render();
    expect(html).not.toContain("The hold releases");
    expect(html).not.toContain("<time");
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("an accepted offer whose hold has ended (7.1e)", () => {
  it("says the hold ended and when, that a payment is being checked for, what's next if none went through, and offers no form", async () => {
    mocks.rows.set("listings", {
      data: [{ id: "listing-1", allows_collection: false, reserved_until: "2026-11-05T09:00:00.000Z" }],
      error: null,
    });
    const html = await render();
    expect(html).toContain("has ended");
    expect(html).toContain('dateTime="2026-11-05T09:00:00.000Z"');
    // The expiry worker may still find a payment and settle the sale: never
    // "Nothing was charged" (review of the Tuner build, item 3).
    expect(html).toContain("checking whether a payment went through.");
    expect(html).toContain("If none did, this order is cancelled and");
    // Review finding 14: what the expiry does, never that the part is back on
    // sale (a suspended seller's is not).
    expect(html).toContain("the hold is released");
    expect(html).not.toContain("on sale");
    expect(html).not.toContain("Nothing was charged");
    expect(html).not.toContain("nothing was charged");
    expect(html).toContain('href="/listings/listing-1"');
    expect(html).not.toContain("held for you");
    expect(html).not.toContain("The hold releases");
    expect(html).not.toContain('data-form="checkout"');
    expect(html).not.toContain("left on the hold");
  });

  it("while it runs, says it is held, how long is left, and offers the form", async () => {
    mocks.rows.set("listings", {
      data: [{ id: "listing-1", allows_collection: false, reserved_until: "2026-11-05T18:30:00.000Z" }],
      error: null,
    });
    const html = await render();
    expect(html).toContain("held for you");
    expect(html).toContain("left on the hold");
    expect(html).toContain('data-form="checkout"');
  });

  it("claims no end when the listings can't be read, and says so", async () => {
    mocks.rows.set("listings", {
      data: [{ id: "listing-1", allows_collection: false, reserved_until: "2026-11-05T09:00:00.000Z" }],
      error: { message: "read failed" },
    });
    const html = await render();
    expect(html).toContain("couldn&#x27;t read when the hold ends");
    expect(html).not.toContain("<time");
    expect(html).not.toContain("left on the hold");
    expect(html).not.toContain("has ended");
  });
});

describe("reservationHoldEndsAt", () => {
  it("is the earliest valid reservation among the order's parts", () => {
    expect(
      reservationHoldEndsAt([
        { reserved_until: "2026-11-06T12:00:00.000Z" },
        { reserved_until: null },
        { reserved_until: "not a date" },
        { reserved_until: "2026-11-05T12:00:00.000Z" },
      ])?.toISOString(),
    ).toBe("2026-11-05T12:00:00.000Z");
    expect(reservationHoldEndsAt([])).toBeNull();
  });
});

describe("holdLeft (7.1e)", () => {
  const now = Date.parse("2026-11-05T10:00:00.000Z");
  it("says whole hours while there is at least one", () => {
    expect(holdLeft(new Date("2026-11-06T07:59:00.000Z"), now)).toEqual({ value: 21, unit: "hours" });
    expect(holdLeft(new Date("2026-11-05T11:30:00.000Z"), now)).toEqual({ value: 1, unit: "hour" });
  });
  it("then whole minutes, never zero", () => {
    expect(holdLeft(new Date("2026-11-05T10:40:30.000Z"), now)).toEqual({ value: 40, unit: "minutes" });
    expect(holdLeft(new Date("2026-11-05T10:00:20.000Z"), now)).toEqual({ value: 1, unit: "minute" });
  });
  it("says nothing once the hold has ended, or when it can't be read", () => {
    expect(holdLeft(new Date("2026-11-05T09:00:00.000Z"), now)).toBeNull();
    expect(holdLeft(null, now)).toBeNull();
  });
});
