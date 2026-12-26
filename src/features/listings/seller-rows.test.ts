import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  offers: vi.fn(),
  tables: {} as Record<string, { data: unknown; error: unknown; count?: number }>,
  reads: [] as string[],
  reported: [] as string[],
}));
vi.mock("@/lib/seller-page-reads", () => ({ offersForListings: mocks.offers }));
vi.mock("@/lib/monitoring", () => ({ reportError: (what: string) => void mocks.reported.push(what) }));

const { sellerListingRows, sourceCarOf, topLiveOffer, unansweredCount } = await import("./seller-rows");
type SellerListingRead = import("./seller-rows").SellerListingRead;

const NOW = Date.parse("2026-12-16T12:00:00Z");

describe("topLiveOffer: one offer's amount, buyer and end", () => {
  const offer = (buyer: string, cents: number, ends: string, over: Partial<{ status: string; counter_amount_cents: number | null }> = {}) => ({
    buyer_id: buyer,
    amount_cents: cents,
    counter_amount_cents: null,
    status: "open",
    expires_at: ends,
    ...over,
  });

  it("takes the end from the highest offer, not the earliest of all of them", () => {
    const top = topLiveOffer([offer("low", 50000, "2026-12-17T09:00:00Z"), offer("high", 80000, "2026-12-19T09:00:00Z")], NOW);
    expect(top).toMatchObject({ buyer_id: "high", expires_at: "2026-12-19T09:00:00Z" });
  });

  it("counts a counter's amount, leaves out offers that ended, and of equal ones takes the one ending first", () => {
    const top = topLiveOffer([
      offer("gone", 99000, "2026-12-17T09:00:00Z", { status: "declined" }),
      offer("countered", 60000, "2026-12-20T09:00:00Z", { status: "countered", counter_amount_cents: 75000 }),
      offer("same-later", 75000, "2026-12-21T09:00:00Z"),
    ], NOW);
    expect(top?.buyer_id).toBe("countered");
    expect(topLiveOffer([offer("ended", 1, "x", { status: "accepted" })], NOW)).toBeNull();
  });

  it("leaves out an offer whose end has passed, though it is still open in the database (round 9, 18)", () => {
    const top = topLiveOffer([offer("expired", 90000, "2026-12-16T11:00:00Z"), offer("live", 60000, "2026-12-18T09:00:00Z")], NOW);
    expect(top?.buyer_id).toBe("live");
  });
});

describe("sourceCarOf: the car a part came off, named on its row (round 9, 7)", () => {
  it("names the member's car in full, wrapping words and all", () => {
    expect(sourceCarOf({ slug: "m3", year: 2003, make: "BMW", model: "M3" })).toEqual({ slug: "m3", title: "2003 BMW M3" });
  });
  it("names nothing when no car is linked", () => {
    expect(sourceCarOf(null)).toBeNull();
  });
});


/** A database that answers each table with what the test gave it, and notes which were read. */
function client() {
  const from = (table: string) => {
    mocks.reads.push(table);
    const builder: Record<string, unknown> = {};
    for (const method of ["select", "eq", "in", "limit"]) builder[method] = () => builder;
    builder.then = (resolve: (value: unknown) => unknown) => Promise.resolve(mocks.tables[table] ?? { data: [], error: null }).then(resolve);
    return builder;
  };
  return { from } as unknown as Parameters<typeof sellerListingRows>[0];
}

const read = (over: Partial<SellerListingRead> = {}): SellerListingRead => ({
  id: "l1",
  title: "KW V3 coilover kit",
  cover_url: null,
  status: "active",
  price_cents: 189500,
  view_count: 214,
  watch_count: 18,
  top_offer_cents: null,
  unanswered_questions: 1,
  updated_at: "2026-12-16T10:00:00+00:00",
  source_car_id: null,
  delivery: "Pickup only",
  ...over,
});
const offer = (over: Record<string, unknown> = {}) => ({ id: "o1", listing_id: "l1", buyer_id: "b1", amount_cents: 165000, counter_amount_cents: null, status: "open", expires_at: "2026-12-17T09:30:00Z", created_at: "2026-12-16T09:00:00Z", ...over });

describe("sellerListingRows: one way to read a seller's own part, for Selling and My listings", () => {
  beforeEach(() => {
    mocks.tables = {};
    mocks.reads = [];
    mocks.reported = [];
    mocks.offers.mockReset().mockResolvedValue({ rows: [], error: null });
  });

  it("puts the top offer, its buyer and its end on the row, so the part is Under offer on both pages", async () => {
    mocks.offers.mockResolvedValue({ rows: [offer(), offer({ id: "o2", buyer_id: "b2", amount_cents: 120000 })], error: null });
    mocks.tables.profiles = { data: [{ id: "b1", display_name: "Lena Park", username: "lena" }], error: null };
    const [row] = await sellerListingRows(client(), "me", [read()], NOW, "selling");
    expect(row).toMatchObject({
      id: "l1",
      status: "active",
      priceCents: 189500,
      views: 214,
      watchers: 18,
      topOffer: { cents: 165000, buyer: "Lena Park" },
      expiresAt: "2026-12-17T09:30:00Z",
      hasOffers: true,
      version: "2026-12-16T10:00:00+00:00",
      unansweredQuestions: 1,
      sale: null,
      sourceCar: null,
      delivery: "Pickup only",
    });
  });

  it("reads only what the page didn't: no delivery or watcher read when both came with the part", async () => {
    await sellerListingRows(client(), "me", [read()], NOW, "listings");
    expect(mocks.reads).toEqual([]);
  });

  it("reads how it ships and counts its watchers when the page left them off", async () => {
    mocks.tables.listings = { data: [{ id: "l1", shipping_cents: 8500, shipping_mode: "flat", allows_collection: true }], error: null };
    mocks.tables.saves = { data: null, error: null, count: 3 };
    const [row] = await sellerListingRows(client(), "me", [read({ delivery: undefined, watch_count: undefined })], NOW, "selling");
    expect(row.delivery).toBe("+ $85 shipping · Pickup available");
    expect(row.watchers).toBe(3);
    expect(mocks.reads.sort()).toEqual(["listings", "saves"]);
  });

  it("names the member's own car, and the sale of a sold part", async () => {
    mocks.tables.cars = { data: [{ id: "c1", year: 2013, make: "Hyundai", model: "Genesis Coupe 3.8 R-Spec", slug: "genesis-coupe" }], error: null };
    mocks.tables.order_items = { data: [{ listing_id: "l1", price_cents: 165000, orders: { id: "ord1", created_at: "2026-12-03T15:00:00Z", status: "completed" } }], error: null };
    const [row] = await sellerListingRows(client(), "me", [read({ status: "sold", source_car_id: "c1" })], NOW, "listings");
    expect(row.sourceCar).toEqual({ slug: "genesis-coupe", title: "2013 Hyundai Genesis Coupe 3.8 R-Spec" });
    expect(row.sale).toEqual({ orderId: "ord1", at: "2026-12-03T15:00:00Z", cents: 165000 });
  });

  it("claims nothing it couldn't read: offers unread keep Delete away and say the database's amount without a buyer", async () => {
    mocks.offers.mockResolvedValue({ rows: null, error: { message: "down" } });
    const [row] = await sellerListingRows(client(), "me", [read({ top_offer_cents: 150000 })], NOW, "listings");
    expect(row.hasOffers).toBeNull();
    expect(row.topOffer).toEqual({ cents: 150000, buyer: "a buyer" });
    expect(row.expiresAt).toBeNull();
    expect(mocks.reported).toEqual(["[listings] offers failed to load"]);
  });

  it("asks for nothing when there are no parts", async () => {
    expect(await sellerListingRows(client(), "me", [], NOW, "selling")).toEqual([]);
    expect(mocks.offers).not.toHaveBeenCalled();
  });
});

describe("unansweredCount: a question waits while no answer points at it", () => {
  it("counts the questions with no answer, never the answers", () => {
    expect(unansweredCount([{ id: "q1", parent_id: null }, { id: "a1", parent_id: "q1" }, { id: "q2", parent_id: null }, { id: "q3", parent_id: null }])).toBe(2);
    expect(unansweredCount([])).toBe(0);
  });
});
