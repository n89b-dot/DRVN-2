import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/** Every database function called, with its arguments, and what it answers. */
const rpcCalls: [string, Record<string, unknown>][] = [];
let rpcAnswer: { data: string[] | null; error: { message: string } | null } = { data: [], error: null };

/** Every filter each query was built with, by table. */
const calls: Record<string, [string, ...unknown[]][]> = {};
function query(table: string, rows: unknown[]) {
  const filters: [string, ...unknown[]][] = [];
  calls[table] = filters;
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "or", "in", "limit"]) {
    builder[method] = (...args: unknown[]) => {
      filters.push([method, ...args]);
      return builder;
    };
  }
  builder.then = (resolve: (value: { data: unknown[]; error: null }) => unknown) => resolve({ data: rows, error: null });
  return builder;
}
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) =>
      query(table, table === "listings" ? [{ id: "active-part" }] : table === "listing_part_numbers" ? [{ listing_id: "active-alternate" }] : []),
    rpc: async (name: string, args: Record<string, unknown>) => {
      rpcCalls.push([name, args]);
      return rpcAnswer;
    },
  }),
}));

const { PostgresSearchProvider } = await import("./postgres");

describe("part-number search reads only parts for sale", () => {
  it("filters both lookups to active listings, so a draft or sold part cannot take a place in the limit", async () => {
    const ids = await new PostgresSearchProvider().searchIds("11617531423", { limit: 3 });
    expect(ids).toEqual(["active-part", "active-alternate"]);
    expect(calls.listings).toContainEqual(["eq", "status", "active"]);
    // The alternate numbers are another table: the listing's status is read through the join.
    expect(calls.listing_part_numbers).toContainEqual(["select", "listing_id, listings!inner(status)"]);
    expect(calls.listing_part_numbers).toContainEqual(["eq", "listings.status", "active"]);
    expect(calls.listings).toContainEqual(["limit", 3]);
  });
});

describe("word search asks for parts that are for sale, cut in the database (build plan A7)", () => {
  it("calls the for-sale search with the limit, never the ranking that includes sold parts", async () => {
    rpcCalls.length = 0;
    rpcAnswer = { data: ["for-sale-1", "for-sale-2"], error: null };
    const ids = await new PostgresSearchProvider().searchIds("carbon intake", { limit: 3 });
    expect(ids).toEqual(["for-sale-1", "for-sale-2"]);
    expect(rpcCalls).toEqual([["search_listings_for_sale", { p_query: "carbon intake", p_limit: 3 }]]);
  });

  it("answers null when the database cannot, so the caller shows no parts rather than wrong ones", async () => {
    rpcAnswer = { data: null, error: { message: "function does not exist" } };
    expect(await new PostgresSearchProvider().searchIds("carbon intake", { limit: 3 })).toBeNull();
    rpcAnswer = { data: [], error: null };
  });
});
