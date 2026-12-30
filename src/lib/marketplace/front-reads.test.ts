import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const reportError = vi.fn();
vi.mock("@/lib/monitoring", () => ({ reportError: (...said: unknown[]) => reportError(...said) }));

type Asked = { name: string; args: Record<string, unknown>; theme?: string; cheapest: boolean };
type Answer = { data: unknown; error: { code: string; message: string } | null };
let answer: (asked: Asked) => Answer;
/** A read that keeps what it was asked and answers when awaited. */
const ask = (asked: Asked) => {
  const read: Record<string, unknown> = { then: (done: (value: Answer) => unknown, not: (why: unknown) => unknown) => Promise.resolve(answer(asked)).then(done, not) };
  for (const step of ["select", "eq", "in", "limit"]) read[step] = () => read;
  read.order = (column: string) => { if (column === "price_cents") asked.cheapest = true; return read; };
  return read;
};
const client = {
  rpc: (name: string, args: Record<string, unknown>) => ask({ name, args, cheapest: false }),
  from: (name: string) => ask({ name, args: {}, cheapest: false }),
};
vi.mock("@/lib/supabase/public", () => ({ createPublicClient: () => client }));
vi.mock("./query", async (real) => ({
  ...(await real<object>()),
  decorateListings: async (_: unknown, rows: unknown[]) => rows,
  listingRowsQuery: (_: unknown, filters: { way: string }) => ask({ name: "theme", args: {}, theme: filters.way, cheapest: false }),
}));

import { POOL, readFront } from "./front";

const ok = (data: unknown): Answer => ({ data, error: null });
const failed: Answer = { data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } };
// The newest hundred: 96 at $50, one in each dearer range, and one more at $700.
const prices = [...Array.from({ length: POOL - 4 }, () => 50_00), 200_00, 700_00, 700_00, 2000_00];
const pool = prices.map((price_cents, i) => ({ id: `p${i}`, title: i < 5 ? "Intercooler" : "Wheel", price_cents, category: "wheels-tires", subcategory: "wheels" }));
/** Everything answers; past the newest hundred there is one part more, cheaper. */
const well = ({ name, args, cheapest }: Asked): Answer => {
  if (name === "marketplace_count") return ok(140);
  if (name === "listing_images") return ok([]);
  if (args.p_limit === POOL) return ok(pool);
  if (cheapest) return ok([{ id: "low", price_cents: 12_00 }]);
  return ok(pool.slice(0, 5));
};
const read = async (filters = {}) => {
  const front = await readFront(client as never, filters, undefined, { garage: Promise.resolve([]), selection: Promise.resolve(null) });
  if (front.status !== "success") throw new Error("the front failed");
  return front;
};
const car = { vehicle: "1-2" };

describe("a front with a read that failed (M-1)", () => {
  beforeEach(() => { reportError.mockClear(); answer = well; });

  it("says what was read, and reports nothing, when all of it answers", async () => {
    const front = await read(car);
    expect([front.total, front.totalIsCapped]).toEqual([140, false]);
    expect(front.ways.map((way) => way.fromCents)).toEqual([12_00, 12_00, 12_00]);
    expect(reportError).not.toHaveBeenCalled();
  });

  it("keeps a price range the newest parts have a part in", async () => {
    answer = (asked) => (asked.args.p_min_cents ? failed : well(asked));
    const front = await read();
    expect(front.shelves.map((shelf) => [shelf.range?.label ?? "all", shelf.parts.length])).toEqual([["all", 5], ["Under $100", 5], ["$100–$500", 1], ["$500–$1,000", 2], ["Over $1,000", 1]]);
    expect(reportError).toHaveBeenCalledTimes(3);
  });

  it("names no lowest price it could not read, and keeps the card", async () => {
    answer = (asked) => (asked.theme === "boost" && asked.cheapest ? failed : well(asked));
    const front = await read();
    expect(front.ways.map(({ way, fromCents }) => [way.key, fromCents])).toEqual([["under-100", 12_00], ["boost", null], ["lights", 12_00]]);
    expect(reportError).toHaveBeenCalledExactlyOnceWith("[marketplace] part of the front failed", { what: "Making boost, lowest price", code: "57014", message: failed.error!.message });
  });

  it("finds a way's parts among the newest when its own read fails", async () => {
    answer = (asked) => (asked.theme === "boost" && !asked.cheapest ? failed : well(asked));
    expect((await read()).ways.map(({ way }) => way.key)).toContain("boost");
    expect(reportError).toHaveBeenCalledTimes(1);
  });

  it("says a count it could not read is at least the parts in hand", async () => {
    answer = (asked) => (asked.name === "marketplace_count" ? failed : well(asked));
    const front = await read(car);
    expect([front.total, front.totalIsCapped]).toEqual([POOL, true]);
    expect(reportError).toHaveBeenCalledTimes(1);
  });

  it("asks for its car's parts, photos and count, and nothing about each category", async () => {
    const asked: Asked[] = [];
    answer = (one) => { asked.push(one); return well(one); };
    await read(car);
    expect(asked.filter(({ name }) => name === "marketplace_count")).toHaveLength(1);
    expect(asked.filter(({ args }) => args.p_category)).toEqual([]);
    // Before the photos: 19 at most (docs/decisions/search-page-shop-front.md).
    expect(asked.filter(({ name }) => name !== "listing_images").length).toBeLessThanOrEqual(19);
  });
});
