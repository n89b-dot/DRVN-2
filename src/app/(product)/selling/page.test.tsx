import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";

/**
 * Review findings 19 and 20 on Selling: List from your garage leads with
 * the main car even when it is older than the newest six, then the newest;
 * and each waiting task in Needs you links to its own place.
 */

const mocks = vi.hoisted(() => ({
  tables: {} as Record<string, { data: unknown; error: unknown; count?: number }>,
  filters: {} as Record<string, unknown[][]>,
  offers: vi.fn(),
  questions: vi.fn(),
}));

function query(table: string) {
  const filters: unknown[][] = [];
  mocks.filters[table] = filters;
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "not", "gt", "order", "limit"]) {
    builder[method] = (...args: unknown[]) => {
      filters.push([method, ...args]);
      return builder;
    };
  }
  const result = () => mocks.tables[table] ?? { data: [], error: null };
  builder.maybeSingle = async () => result();
  builder.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve);
  return builder;
}

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock("@/lib/supabase/page-context", () => ({
  getViewer: async () => ({ id: "me" }),
  getPageClient: async () => ({
    from: (table: string) => query(table),
    rpc: async (name: string) =>
      name === "seller_open_questions" ? { data: mocks.questions(), error: null } : { data: [{ live_count: 1, offer_count: 0, draft_count: 0, sold_count: 0 }], error: null },
  }),
}));
vi.mock("@/lib/shell-counts", () => ({ readOfferAttentionByRole: async () => mocks.offers(), loadAgentNeedsCount: async () => 0 }));
vi.mock("@/lib/payments/ledger", () => ({ getSellerLedger: async () => ({ status: "failed" }) }));
vi.mock("@/lib/payments/connect", () => ({ getPayoutSetupState: async () => "ready" }));
vi.mock("@/lib/seller-page-reads", () => ({ liveViewTotal: async () => 0 }));
vi.mock("@/lib/agent/beta", () => ({ agentTabOpen: async () => false }));
vi.mock("@/features/agent/open-agent-button", () => ({ OpenAgentButton: () => null }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/components/commerce", () => ({
  ListingRow: () => null,
  CarPill: ({ href, car }: { href: string; car: { make: string } }) => <a href={href} data-car={car.make}>{car.make}</a>,
}));

const { default: SellingPage } = await import("./page");

const car = (id: string, make: string, created_at: string) => ({
  id, owner_id: "me", year: 2020, make, model: "M", cover_image_url: null, cover_focal_x: null, cover_focal_y: null, created_at,
});
// The newest six, as the bounded read returns them.
const newest = ["g", "f", "e", "d", "c", "b"].map((id, i) => car(id, `Car${id.toUpperCase()}`, `2026-0${9 - i}-01T00:00:00Z`));

async function render() {
  return renderToStaticMarkup(await SellingPage());
}
const carOrder = (html: string) => [...html.matchAll(/data-car="([^"]+)"/g)].map((m) => m[1]);

beforeEach(() => {
  mocks.tables = {
    cars: { data: newest, error: null },
    profiles: { data: { main_car_id: null, main_car: null }, error: null },
    orders: { data: null, error: null, count: 1 },
  };
  mocks.offers.mockReturnValue({ received: 3, made: 0 });
  mocks.questions.mockReturnValue(2);
});

it("review finding 19: an older main car leads, then the newest, six in all", async () => {
  const oldest = car("a", "CarA", "2025-01-01T00:00:00Z");
  mocks.tables.profiles = { data: { main_car_id: "a", main_car: oldest }, error: null };
  const order = carOrder(await render());
  expect(order).toEqual(["CarA", "CarG", "CarF", "CarE", "CarD", "CarC"]);
  expect(mocks.filters.cars).toContainEqual(["order", "created_at", { ascending: false }]);
});

it("review finding 19: a newest main car leads once; no main car is newest first", async () => {
  mocks.tables.profiles = { data: { main_car_id: "d", main_car: newest[3] }, error: null };
  expect(carOrder(await render())).toEqual(["CarD", "CarG", "CarF", "CarE", "CarC", "CarB"]);
  mocks.tables.profiles = { data: { main_car_id: null, main_car: null }, error: null };
  expect(carOrder(await render())).toEqual(["CarG", "CarF", "CarE", "CarD", "CarC", "CarB"]);
});

it("review finding 19: someone else's car named as main is ignored; a failed read shows no cars", async () => {
  mocks.tables.profiles = { data: { main_car_id: "x", main_car: { ...car("x", "CarX", "2024-01-01T00:00:00Z"), owner_id: "other" } }, error: null };
  expect(carOrder(await render())).not.toContain("CarX");
  mocks.tables.cars = { data: null, error: { message: "down" } };
  const html = await render();
  expect(carOrder(html)).toEqual([]);
  expect(html).toContain("Open the Garage");
});

it("review finding 20: all three waiting counts are independently reachable", async () => {
  const html = await render();
  expect(html).toMatch(/<a href="\/offers\?role=received"[^>]*><strong>3 offers<\/strong> waiting on you<\/a>/);
  expect(html).toMatch(/<a href="\/listings"[^>]*><strong>2 questions<\/strong> to answer<\/a>/);
  expect(html).toMatch(/<a href="\/orders\?view=sales&amp;status=paid"[^>]*><strong>1 order<\/strong> to dispatch<\/a>/);
  // No link wraps another.
  expect(html).not.toMatch(/<a [^>]*>(?:(?!<\/a>).)*<a /);
});

it("review finding 16: the soonest offer end counts only offers still ahead", async () => {
  const before = Date.now();
  await render();
  const ahead = mocks.filters.offers.find(([method, column]) => method === "gt" && column === "expires_at");
  expect(ahead, "the soonest-offer read filters to offers still ahead").toBeDefined();
  // The time it compares with is now, as an ISO time, not a fixed date.
  expect(Date.parse(ahead![2] as string)).toBeGreaterThanOrEqual(before - 1000);
  expect(Date.parse(ahead![2] as string)).toBeLessThanOrEqual(Date.now());
  expect(mocks.filters.offers).toContainEqual(["eq", "status", "open"]);
});

const COUNTER_LINK = /<a href="\/offers\?role=made"[^>]*><strong>1 counteroffer<\/strong> to answer<\/a>/;

it("second review finding 21: a member who sells and has only a buyer counter opens Made", async () => {
  mocks.offers.mockReturnValue({ received: 0, made: 1 });
  mocks.questions.mockReturnValue(0);
  // Their own part has an offer ending soon: never said about the counter.
  mocks.tables.offers = { data: { expires_at: new Date(Date.now() + 3_600_000).toISOString() }, error: null };
  const html = await render();
  expect(html).toMatch(COUNTER_LINK);
  expect(html).not.toContain("role=received");
  expect(html).not.toContain("lapses in");
  expect(html).toContain("Answer these first: people are waiting on them.");
});

it("second review finding 21: both sides waiting are two links; received alone is one", async () => {
  mocks.offers.mockReturnValue({ received: 3, made: 1 });
  let html = await render();
  expect(html).toMatch(COUNTER_LINK);
  expect(html).toMatch(/<a href="\/offers\?role=received"[^>]*><strong>3 offers<\/strong> waiting on you<\/a>/);
  mocks.offers.mockReturnValue({ received: 3, made: 0 });
  html = await render();
  expect(html).not.toContain("role=made");
});

it("second review finding 21: a side that couldn't be read is named, and the other still links", async () => {
  mocks.offers.mockReturnValue({ received: null, made: 1 });
  expect(await render()).toMatch(COUNTER_LINK);
  mocks.offers.mockReturnValue({ received: 0, made: null });
  mocks.questions.mockReturnValue(0);
  mocks.tables.orders = { data: null, error: null, count: 0 };
  const html = await render();
  expect(html).toContain("<strong>counteroffers.</strong>");
  expect(html).not.toContain("is waiting on you.");
});
