import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));

import { loadBuyerOffersLeft, offersLeft } from "./offers-left";

/** Just enough of the client: one read of offer_rounds, and what it was asked. */
function fakeSupabase(rows: { listing_id: string }[] | null, error: unknown = null) {
  const asked: { table: string; filters: [string, string, unknown][] }[] = [];
  const client = {
    from: (table: string) => {
      const call = { table, filters: [] as [string, string, unknown][] };
      asked.push(call);
      const query: Record<string, unknown> = {};
      query.select = () => query;
      for (const method of ["eq", "in"]) {
        query[method] = (column: string, value: unknown) => {
          call.filters.push([method, column, value]);
          return query;
        };
      }
      query.then = (resolve: (value: unknown) => void) => resolve({ data: rows, error });
      return query;
    },
  };
  return { client: client as unknown as Parameters<typeof loadBuyerOffersLeft>[0], asked };
}

describe("a buyer's offers left on a part", () => {
  it("is 3 less the ones used, and never under none", () => {
    expect([0, 1, 2, 3, 4].map(offersLeft)).toEqual([3, 2, 1, 0, 0]);
  });

  it("counts the buyer's first offers, counters back and below-minimum attempts on that part", async () => {
    const { client, asked } = fakeSupabase([{ listing_id: "part-1" }, { listing_id: "part-1" }]);
    const left = await loadBuyerOffersLeft(client, "buyer", ["part-1"]);
    expect(left.get("part-1")).toBe(1);
    expect(asked).toEqual([
      {
        table: "offer_rounds",
        filters: [
          ["eq", "buyer_id", "buyer"],
          ["in", "listing_id", ["part-1"]],
          ["eq", "actor_role", "buyer"],
          ["in", "kind", ["offer", "counter", "below_minimum"]],
        ],
      },
    ]);
  });

  it("answers several parts from one read, each with its own count", async () => {
    const { client, asked } = fakeSupabase([{ listing_id: "part-1" }, { listing_id: "part-1" }, { listing_id: "part-1" }]);
    const left = await loadBuyerOffersLeft(client, "buyer", ["part-1", "part-2", "part-1"]);
    expect([...left]).toEqual([["part-1", 0], ["part-2", 3]]);
    expect(asked).toHaveLength(1);
  });

  it("says nothing about a part it wasn't asked about", async () => {
    const { client } = fakeSupabase([{ listing_id: "part-1" }]);
    expect((await loadBuyerOffersLeft(client, "buyer", ["part-1"])).get("part-9")).toBeUndefined();
  });

  it("reads nothing when no part is asked about", async () => {
    const { client, asked } = fakeSupabase([]);
    expect((await loadBuyerOffersLeft(client, "buyer", [])).size).toBe(0);
    expect(asked).toEqual([]);
  });

  it("is unknown, not 3, when the read fails", async () => {
    const { client } = fakeSupabase(null, { message: "boom" });
    expect((await loadBuyerOffersLeft(client, "buyer", ["part-1"])).get("part-1")).toBeUndefined();
  });
});
