import { beforeEach, expect, it, vi } from "vitest";

type Result = { data?: unknown; error?: unknown; count?: number | null };
type Call = { table: string; ops: [string, ...unknown[]][] };

/** A PostgREST-shaped fake: records each chained call, resolves to the result for its table. */
function fakeClient(results: Record<string, Result>, rpc: Record<string, Result> = {}) {
  const calls: Call[] = [];
  const client = {
    from(table: string) {
      const call: Call = { table, ops: [] };
      calls.push(call);
      const chain: Record<string, unknown> = {};
      for (const op of ["select", "eq", "not", "order", "range"]) {
        chain[op] = (...args: unknown[]) => {
          call.ops.push([op, ...args]);
          return chain;
        };
      }
      chain.then = (resolve: (value: Result) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve(results[table] ?? { data: [], error: null }).then(resolve, reject);
      return chain;
    },
    rpc: vi.fn(async (name: string) => rpc[name] ?? { data: [], error: null }),
  };
  return { client, calls };
}

let fake = fakeClient({});
vi.mock("@/lib/supabase/public", () => ({ createPublicClient: () => fake.client }));
vi.mock("@/lib/site", () => ({ siteUrl: () => "https://drvn.example" }));

import { catalogSitemap } from "./catalog-sitemap";
import { SITEMAP_ENTITIES, SITEMAP_PAGE_SIZE, sitemapPages } from "./sitemap-pages";

beforeEach(() => {
  fake = fakeClient({});
});

it("lists cars, listings and members, and nothing else", () => {
  expect([...SITEMAP_ENTITIES]).toEqual(["cars", "listings", "profiles"]);
});

it("has no page of posts: the family is unknown, and no post table or function is read", async () => {
  expect(await catalogSitemap("posts-0")).toEqual([]);
  expect(fake.calls).toEqual([]);
  expect(fake.client.rpc).not.toHaveBeenCalled();
});

it("ignores unknown page families", async () => {
  expect(await catalogSitemap("secrets-0")).toEqual([]);
  expect(fake.calls).toEqual([]);
});

it("pages cars from the public ones, in id order", async () => {
  fake = fakeClient({ cars: { error: null, data: [{ slug: "rx7", updated_at: "2026-11-01" }] } });
  expect(await catalogSitemap("cars-2")).toEqual([{ url: "https://drvn.example/cars/rx7", lastModified: "2026-11-01" }]);
  const cars = fake.calls.find((call) => call.table === "cars")!;
  expect(cars.ops).toContainEqual(["eq", "is_public", true]);
  // Page 2 is rows 2000 to 2999: one page, never more than the row cap.
  expect(cars.ops).toContainEqual(["range", 2 * SITEMAP_PAGE_SIZE, 3 * SITEMAP_PAGE_SIZE - 1]);
  expect(SITEMAP_PAGE_SIZE).toBeLessThanOrEqual(1000);
});

it("counts pages of cars, listings and members, and reads no post table", async () => {
  fake = fakeClient({
    cars: { count: 10, error: null },
    listings: { count: 0, error: null },
    profiles: { count: SITEMAP_PAGE_SIZE * 2 + 1, error: null },
  });
  expect(await sitemapPages()).toEqual([
    { id: "cars-0" },
    { id: "listings-0" },
    { id: "profiles-0" },
    { id: "profiles-1" },
    { id: "profiles-2" },
  ]);
  expect(fake.calls.map((call) => call.table).sort()).toEqual(["cars", "listings", "profiles"]);
  expect(fake.client.rpc).not.toHaveBeenCalled();
});

it("refuses to enumerate when any count fails", async () => {
  fake = fakeClient({ profiles: { count: null, error: { message: "unavailable" } } });
  await expect(sitemapPages()).rejects.toThrow("Sitemap enumeration unavailable");
});
