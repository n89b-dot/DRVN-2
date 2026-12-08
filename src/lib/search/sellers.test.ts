import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const calls: [string, Record<string, unknown>][] = [];
let answer: { data: { id: string; for_sale: number }[] | null; error: { message: string } | null } = { data: [], error: null };
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push([name, args]);
      return answer;
    },
  }),
}));

const { searchSellers } = await import("./sellers");

describe("seller search for suggestions (PRD 2026-12 N-2)", () => {
  it("asks the database for members with a part for sale and returns each with the count", async () => {
    calls.length = 0;
    answer = { data: [{ id: "seller-1", for_sale: 4 }, { id: "seller-2", for_sale: 1 }], error: null };
    expect(await searchSellers("coilover co", 3)).toEqual([
      { id: "seller-1", forSale: 4 },
      { id: "seller-2", forSale: 1 },
    ]);
    expect(calls).toEqual([["search_seller_ids", { p_query: "coilover co", p_limit: 3 }]]);
  });

  it("does not ask for an empty search, and strips what would break a filter", async () => {
    calls.length = 0;
    answer = { data: [], error: null };
    expect(await searchSellers("  (,)  ")).toEqual([]);
    expect(calls).toEqual([]);
    await searchSellers("bay(two),co");
    expect(calls[0][1].p_query).toBe("bay two  co");
  });

  it("answers null when the database cannot", async () => {
    answer = { data: null, error: { message: "function does not exist" } };
    expect(await searchSellers("coilover")).toBeNull();
  });
});
