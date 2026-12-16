import { beforeEach, describe, expect, it, vi } from "vitest";

const reportError = vi.fn();
vi.mock("@/lib/monitoring", () => ({ reportError: (...args: unknown[]) => reportError(...args) }));

import { loadProfileView } from "./profile-data";
import { forSaleCount } from "@/features/store/store-panel";
import { modsLine, profileFacts } from "@/components/profile/helpers";

type Result = { data?: unknown; error?: unknown; count?: number | null };

/** A Supabase client whose every chained call returns itself, and whose
 *  result is the one given for its table or function. */
function fakeClient(results: Record<string, Result>) {
  const chain = (key: string) => {
    const result = { data: null, error: null, count: null, ...(results[key] ?? {}) };
    const proxy: object = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === "then") return (resolve: (v: unknown) => void) => resolve(result);
          return () => proxy;
        },
      },
    );
    return proxy;
  };
  return { from: (table: string) => chain(table), rpc: (name: string) => chain(name) } as never;
}

const CAR = {
  id: "car-1",
  slug: "golf",
  year: 2019,
  make: "Volkswagen",
  model: "Golf R",
  created_at: "2026-01-01T00:00:00Z",
  cover_image_url: null,
  car_images: [{ url: "https://x.test/1.jpg", position: 0 }],
  mod_items: [
    { brand: "Cusco", product: null, position: 0 },
    { brand: "cusco", product: "Strut bar", position: 1 },
    { brand: null, product: "Wing", position: 2 },
  ],
};

const fine: Record<string, Result> = {
  cars: { data: [CAR] },
  listings: { data: [{ source_car_id: "car-1" }] },
  profiles: { data: { main_car_id: "car-1" } },
  reviews: { data: [], count: 0 },
  profile_sales_count: { data: 2 },
  profile_follow_counts: { data: { followers: 5, following: 1 } },
  seller_review_summaries: { data: null },
};

beforeEach(() => reportError.mockClear());

describe("a profile's reads say when they failed (6.2d)", () => {
  it("reads every car's first photo, what is on it and the parts off it", async () => {
    const view = await loadProfileView(fakeClient(fine), "p", { publicOnly: true });
    expect(view.carsFailed).toBe(false);
    expect(view.vehicles[0]).toMatchObject({ cover: "https://x.test/1.jpg", partsForSale: 1, modNames: ["Cusco", "cusco", "Wing"], modCount: 3 });
    expect(reportError).not.toHaveBeenCalled();
  });

  it("a failed cars read is reported and marked, never an empty garage", async () => {
    const view = await loadProfileView(fakeClient({ ...fine, cars: { error: { message: "down" } } }), "p", { publicOnly: true });
    expect(view.carsFailed).toBe(true);
    expect(view.vehicles).toEqual([]);
    expect(reportError).toHaveBeenCalledWith("[profile] cars could not be read", expect.anything());
    // The facts line leaves the car count out rather than saying 0 cars.
    expect(profileFacts(view).find((f) => f.label === "cars" || f.label === "car")?.n).toBeNull();
  });

  it("a failed reviews read is reported and marked, never 'No reviews yet'", async () => {
    const view = await loadProfileView(fakeClient({ ...fine, reviews: { error: { message: "down" } } }), "p", { publicOnly: true });
    expect(view.reviewsFailed).toBe(true);
    expect(view.reviewCount).toBeNull();
    expect(reportError).toHaveBeenCalledWith("[profile] reviews could not be read", expect.anything());
  });

  it("a failed count leaves its fact out of the line", async () => {
    const view = await loadProfileView(
      fakeClient({ ...fine, profile_sales_count: { error: { message: "down" } }, profile_follow_counts: { error: { message: "down" } } }),
      "p",
      { publicOnly: true },
    );
    expect(view.salesCount).toBeNull();
    expect(view.followerCount).toBeNull();
    const labels = profileFacts(view).filter((f) => f.n !== null && f.n !== 0).map((f) => f.label);
    expect(labels).toEqual(["car"]);
  });

  it("parts for sale that can't be counted are null and reported, not 0", async () => {
    expect(await forSaleCount(fakeClient({ listings: { error: { message: "down" } } }), "p")).toBeNull();
    expect(reportError).toHaveBeenCalledWith("[profile] parts for sale could not be counted", expect.anything());
    expect(await forSaleCount(fakeClient({ listings: { count: 0 } }), "p")).toBe(0);
  });
});

describe("modsLine: what is on a car in one line", () => {
  it("names up to three, once each, then how many more", () => {
    expect(modsLine(["Cusco", "HKS", "Apexi", "Tein", "Bride", "Nardi"], 6)).toEqual({ names: "Cusco · HKS · Apexi", more: 3 });
    expect(modsLine(["Cusco", "cusco", "Wing"], 3)).toEqual({ names: "Cusco · Wing", more: 1 });
  });
  it("says nothing with nothing on it, and counts mods with no name", () => {
    expect(modsLine([], 0)).toBeNull();
    expect(modsLine([], 2)).toEqual({ names: "2 mods", more: 0 });
  });
});
