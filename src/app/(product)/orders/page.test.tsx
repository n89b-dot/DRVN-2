import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** What the page's reads answer: the page of orders first, then the counts. */
const state = vi.hoisted(() => ({
  orders: { data: [] as unknown[] | null, count: 0 as number | null, error: null as unknown },
  counts: { count: 0 },
  /** Answers a read before the defaults do (table, its eq filters, whether it
   *  asked for a count); undefined falls through to them. */
  answer: undefined as
    | ((read: { table: string; eq: Record<string, unknown>; select: string }) => unknown)
    | undefined,
  calls: [] as unknown[][],
}));

// The reader's zone is a cookie; here it is not known yet.
vi.mock("@/lib/viewer-timezone-server", () => ({ readerTimeZone: async () => null }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/orders",
  useSearchParams: () => new URLSearchParams(),
  unstable_rethrow: () => {},
}));

/** A query that answers whatever it is asked with `result`, unless
 *  `state.answer` answers it first; `record` keeps its calls. */
function query(table: string, result: () => unknown, record = false) {
  const chain: Record<string, unknown> = {};
  const eq: Record<string, unknown> = {};
  let select = "";
  for (const method of ["select", "eq", "in", "not", "or", "order", "range", "limit"]) {
    chain[method] = (...args: unknown[]) => {
      if (record) state.calls.push([method, ...args]);
      if (method === "select") select = String(args[0]);
      if (method === "eq") eq[String(args[0])] = args[1];
      return chain;
    };
  }
  chain.then = (resolve: (value: unknown) => unknown) =>
    Promise.resolve(state.answer?.({ table, eq, select }) ?? result()).then(resolve);
  return chain;
}

vi.mock("@/lib/supabase/page-context", () => ({
  getPageClient: async () => {
    let reads = 0;
    return {
      from: (table: string) => {
        const read = (reads += 1);
        return read === 1 ? query(table, () => state.orders, true) : query(table, () => state.counts);
      },
    };
  },
  getViewer: async () => ({ id: "me" }),
}));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/payments/adjustments", () => ({ adjustmentsByOrder: async () => new Map() }));
vi.mock("@/lib/payments/carry", () => ({
  readSellerCarry: async () => ({}),
  orderCarry: () => ({ carriedCents: 0, carriedInCents: 0 }),
}));
// The received button's action is the order page's; here only its colour.
vi.mock("./[id]/fulfilment", () => ({
  ReceivedButton: ({ quiet }: { quiet?: boolean }) => <button type="button" data-quiet={String(Boolean(quiet))}>Mark as received</button>,
}));

const { default: OrdersPage } = await import("./page");

function order(id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    status: "paid",
    is_collection: false,
    tracking_number: null,
    pickup_ready_at: null,
    deliver_by: null,
    available_by: null,
    created_at: "2026-12-08T10:00:00Z",
    shipped_at: null,
    delivered_at: null,
    completed_at: null,
    total_cents: 352000,
    platform_fee_cents: 35200,
    refunded_cents: 0,
    pre_dispute_status: null,
    buyer_id: "buyer-1",
    seller_id: "me",
    buyer_label: null,
    seller_label: null,
    buyer: { id: "buyer-1", display_name: "Alex Moreno", username: "alex" },
    seller: { id: "seller-1", display_name: "Rui Matsuda", username: "rui" },
    order_items: [
      {
        id: `${id}-item`,
        order_id: id,
        title: "Brembo GT six-piston front big brake kit, 380 mm two-piece rotors, red calipers",
        listing_id: null,
        listings: null,
        order_item_snapshot_images: [],
      },
    ],
    ...over,
  };
}

const render = async (params: Record<string, string>) =>
  renderToStaticMarkup(await OrdersPage({ searchParams: Promise.resolve(params) }));

describe("Your orders (7.1b)", () => {
  beforeEach(() => {
    state.orders = { data: [], count: 0, error: null };
    state.counts = { count: 0 };
    state.answer = undefined;
    state.calls = [];
  });

  it("says a read that failed, instead of an empty list", async () => {
    state.orders = { data: null, count: null, error: { message: "timeout" } };
    const html = await render({ view: "sales" });
    // The block every member list shows (B15), with its one way to try again.
    expect(html).toContain('<div class="undrawn"><h3>We couldn&#x27;t load your orders just now</h3>');
    // It says only what the page knows: the read failed, not the orders.
    expect(html).toContain("Nothing has changed with them. This page reads them again when you try.");
    expect(html).toMatch(/<a[^>]*href="\/orders\?view=sales"[^>]*>Try again<\/a>/);
    expect(html).not.toContain("No sales yet");
  });

  it("B15: Sales and Purchases are the toggle Offers uses, not a row of chips", async () => {
    const html = await render({ view: "purchases" });
    expect(html).toContain('<div class="filters filters--seg filters--hug" role="group" aria-label="Order view">');
    expect(html).toMatch(/<a class="fbtn" href="\/orders\?view=sales">Sales<\/a><a class="fbtn is-on" aria-current="true" href="\/orders\?view=purchases">Purchases<\/a>/);
  });

  it("B15: an order opened from a filtered list carries the state and page, so its way back keeps them", async () => {
    state.orders = { data: [order("o1")], count: 60, error: null };
    state.counts = { count: 60 };
    const filtered = await render({ view: "sales", state: "active", page: "2" });
    expect(filtered).toContain('href="/orders/o1?state=active&amp;page=2"');
    // The plain list links the plain address.
    const plain = await render({ view: "sales" });
    expect(plain).toContain('href="/orders/o1"');
  });

  it("names a state's filter in the words its rows use", async () => {
    // Under Active, each raw state is a filter, worded as StatusChip words it.
    const active = await render({ view: "purchases", state: "active" });
    expect(active).toMatch(/>Requires action<\/a>/);
    expect(active).not.toContain("requires action");
    // A state chosen on its own shows as the current filter, the same way.
    const one = await render({ view: "purchases", status: "payment_failed" });
    expect(one).toContain("Not paid");
    expect(one).not.toContain("payment failed");
  });

  it("walk-through issue 3: a checkout the buyer walked away from isn't listed as a purchase", async () => {
    await render({ view: "purchases" });
    // Review finding 3: kept when its payment arrived after it ended.
    expect(state.calls).toContainEqual(["or", "status.neq.payment_failed,refund_cause.eq.late_capture"]);
    expect(state.calls).toContainEqual(["or", 'status.neq.cancelled,cancel_reason.is.null,cancel_reason.neq."checkout not completed in time",refund_cause.eq.late_capture']);
    // A checkout still waiting for payment stays, so the buyer can finish it.
    expect(state.calls).not.toContainEqual(["not", "status", "in", "(pending,requires_action,payment_failed)"]);
    // The state asked for on its own still shows (the escape hatch).
    state.calls = [];
    await render({ view: "purchases", status: "payment_failed" });
    expect(state.calls.some((call) => call[0] === "not")).toBe(false);
  });

  it("keeps a row's date whole, so it moves down as one", async () => {
    state.orders = { data: [order("o1")], count: 1, error: null };
    state.counts = { count: 1 };
    const html = await render({ view: "sales" });
    expect(html).toMatch(/ · <span class="whitespace-nowrap">Placed [^<]+<\/span>/);
  });

  it("an unpaid purchase goes to its own checkout: the cart's resumed, or an accepted offer's page (review item 5)", async () => {
    state.orders = {
      data: [
        order("cart1", { status: "pending", buyer_id: "me", seller_id: "seller-1", origin_offer_id: null }),
        order("offer1", { status: "pending", buyer_id: "me", seller_id: "seller-1", origin_offer_id: "offer-9" }),
      ],
      count: 2,
      error: null,
    };
    state.counts = { count: 2 };
    const html = await render({ view: "purchases" });
    expect(html).toContain('href="/checkout?order=cart1"');
    expect(html).not.toContain('href="/orders/cart1/checkout"');
    expect(html).toContain('href="/orders/offer1/checkout"');
  });

  it("still says an empty list when there is nothing", async () => {
    const html = await render({ view: "sales" });
    expect(html).toContain("No sales yet");
    expect(html).not.toContain("didn&#x27;t load");
  });

  it("C2: with nothing yet, the first step is the one black button; a filter's way out stays grey", async () => {
    const sales = await render({ view: "sales" });
    expect(sales).toMatch(/<a class="btn btn--live" href="\/listings">My listings<\/a>/);
    expect(sales.match(/btn--live/g)).toHaveLength(1);
    const purchases = await render({ view: "purchases" });
    expect(purchases).toContain("No purchases yet");
    expect(purchases).toMatch(/<a class="btn btn--live" href="\/marketplace">Browse the marketplace<\/a>/);
    const filtered = await render({ view: "sales", state: "active" });
    expect(filtered).toContain("Nothing in this state");
    expect(filtered).toMatch(/<a class="btn" href="[^"]*">Show all orders<\/a>/);
    expect(filtered).not.toContain("btn--live");
  });

  it("draws the rows in a white block, each with its state as a word and no pipeline", async () => {
    state.orders = { data: [order("o1")], count: 1, error: null };
    state.counts = { count: 1 };
    const html = await render({ view: "sales" });
    expect(html).not.toContain("tile--deep");
    expect(html).not.toContain('class="pipe');
    expect(html).toContain('<span class="statusword statusword--ok"><span class="said"><span class="said__now">Paid</span></span></span>');
    // Your move: in ink with a solid dot.
    expect(html).toMatch(/<span class="ordernext !mt-0" data-testid="order-next-action">.*Dispatch required<\/span>/);
  });

  it("greys the next thing when it is the other side's, and says Late past the delivery date", async () => {
    state.orders = {
      data: [order("o2", { status: "shipped", buyer_id: "me", seller_id: "seller-1", deliver_by: "2026-12-01T00:00:00Z" })],
      count: 1,
      error: null,
    };
    state.counts = { count: 1 };
    const html = await render({ view: "purchases" });
    expect(html).toContain('<span class="statusword statusword--warn"><span class="said"><span class="said__now">Late</span></span></span>');
    // Confirming it arrived is the buyer's move, so the line is in ink; the button in the list is grey.
    expect(html).toMatch(/<span class="ordernext !mt-0" data-testid="order-next-action">/);
    expect(html).toContain('data-quiet="true"');
  });

  it("draws a sale waiting on the buyer in grey", async () => {
    state.orders = { data: [order("o3", { status: "shipped" })], count: 1, error: null };
    state.counts = { count: 1 };
    const html = await render({ view: "sales" });
    expect(html).toContain('class="ordernext !mt-0 ordernext--wait"');
    expect(html).toContain('<span class="statusword statusword--info"><span class="said"><span class="said__now">Shipped</span></span></span>');
  });
});

// Walk-through issue 4: a member who also sells opened Orders after paying
// and saw only old sales. With no view asked for, Orders opens on the side
// with the newest order, and on Purchases straight after a checkout.
describe("which side Orders opens on (walk-through issue 4)", () => {
  const sides = (bought: string | null, sold: string | null, listings = 1) =>
    (read: { table: string; eq: Record<string, unknown>; select: string }) => {
      if (read.table === "listings") return { count: listings };
      if (read.table === "orders" && read.select === "created_at") {
        const at = "buyer_id" in read.eq ? bought : sold;
        return { data: at ? [{ created_at: at }] : [], error: null };
      }
      return undefined;
    };

  beforeEach(() => {
    state.orders = { data: [], count: 0, error: null };
    state.counts = { count: 0 };
  });

  it("opens on Purchases when the member's newest order is one they bought", async () => {
    state.answer = sides("2026-12-17T19:04:00Z", "2026-12-01T10:00:00Z");
    expect(await render({})).toMatch(/<a[^>]*aria-current="true"[^>]*>Purchases<\/a>/);
  });

  it("opens on Sales when their newest order is a sale", async () => {
    state.answer = sides("2026-12-01T10:00:00Z", "2026-12-17T19:04:00Z");
    expect(await render({})).toMatch(/<a[^>]*aria-current="true"[^>]*>Sales<\/a>/);
  });

  it("opens on Purchases straight after a checkout, whatever else is newer", async () => {
    state.answer = sides(null, "2026-12-17T19:04:00Z");
    expect(await render({ placed: "1" })).toMatch(/<a[^>]*aria-current="true"[^>]*>Purchases<\/a>/);
  });

  it("with no orders yet, a member who lists parts opens on Sales, and one who doesn't on Purchases", async () => {
    state.answer = sides(null, null, 1);
    expect(await render({})).toMatch(/<a[^>]*aria-current="true"[^>]*>Sales<\/a>/);
    state.answer = sides(null, null, 0);
    expect(await render({})).toMatch(/<a[^>]*aria-current="true"[^>]*>Purchases<\/a>/);
  });

  it("says the dispatch count is about sales", async () => {
    state.answer = sides("2026-12-17T19:04:00Z", null);
    state.counts = { count: 1 };
    const html = await render({ view: "purchases" });
    expect(html).toContain("1 sale to dispatch");
  });
});
