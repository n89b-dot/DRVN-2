import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** What the page's reads answer: the page of orders first, then the counts. */
const state = vi.hoisted(() => ({
  orders: { data: [] as unknown[] | null, count: 0 as number | null, error: null as unknown },
  counts: { count: 0 },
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

/** A query that answers whatever it is asked with `result`. */
function query(result: unknown, record = false) {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "not", "or", "order", "range", "limit"]) {
    chain[method] = (...args: unknown[]) => {
      if (record) state.calls.push([method, ...args]);
      return chain;
    };
  }
  chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return chain;
}

vi.mock("@/lib/supabase/page-context", () => ({
  getPageClient: async () => {
    let reads = 0;
    return { from: () => ((reads += 1) === 1 ? query(state.orders, true) : query(state.counts)) };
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
    state.calls = [];
  });

  it("says a read that failed, instead of an empty list", async () => {
    state.orders = { data: null, count: null, error: { message: "timeout" } };
    const html = await render({ view: "sales" });
    expect(html).toContain("Your orders didn&#x27;t load");
    // It says only what the page knows: the read failed, not the orders.
    expect(html).toContain("This page couldn&#x27;t read them just now. Your orders themselves aren&#x27;t affected.");
    expect(html).toMatch(/<a[^>]*href="\/orders\?view=sales"[^>]*>Try again<\/a>/);
    expect(html).not.toContain("No sales yet");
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
    expect(state.calls).toContainEqual(["not", "status", "in", "(payment_failed)"]);
    expect(state.calls).toContainEqual(["or", 'status.neq.cancelled,cancel_reason.is.null,cancel_reason.neq."checkout not completed in time"']);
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

  it("draws the rows in a white block, each with its state as a word and no pipeline", async () => {
    state.orders = { data: [order("o1")], count: 1, error: null };
    state.counts = { count: 1 };
    const html = await render({ view: "sales" });
    expect(html).not.toContain("tile--deep");
    expect(html).not.toContain('class="pipe');
    expect(html).toContain('<span class="statusword statusword--ok">Paid</span>');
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
    expect(html).toContain('<span class="statusword statusword--warn">Late</span>');
    // Confirming it arrived is the buyer's move, so the line is in ink; the button in the list is grey.
    expect(html).toMatch(/<span class="ordernext !mt-0" data-testid="order-next-action">/);
    expect(html).toContain('data-quiet="true"');
  });

  it("draws a sale waiting on the buyer in grey", async () => {
    state.orders = { data: [order("o3", { status: "shipped" })], count: 1, error: null };
    state.counts = { count: 1 };
    const html = await render({ view: "sales" });
    expect(html).toContain('class="ordernext !mt-0 ordernext--wait"');
    expect(html).toContain('<span class="statusword statusword--info">Shipped</span>');
  });
});
