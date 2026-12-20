import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A car staff add shows in the picker within a minute, not when a day's copy runs out. */

const mocks = vi.hoisted(() => ({ revalidateTag: vi.fn(), models: [] as { id: number; make_id: number; name: string }[], reads: 0 }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidateTag: mocks.revalidateTag }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/supabase/public", () => ({
  createPublicClient: () => ({
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        limit: async () => ({ data: [{ id: 1, name: "Zastava", popularity_decile: null, picker_order: null }], error: null }),
        range: async () => {
          if (table === "catalog_models") mocks.reads += 1;
          return { data: [...mocks.models], error: null };
        },
      };
      return query;
    },
  }),
}));

import { CAR_LIST_CACHE, carListChanged, getPickerModels } from "./catalog";

const names = async () => (await getPickerModels(1)).map((model) => model.name);

beforeEach(() => {
  vi.useFakeTimers();
  mocks.models = [{ id: 10, make_id: 1, name: "Yugo" }];
  carListChanged();
  mocks.reads = 0;
  mocks.revalidateTag.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("how old the picker's list can be", () => {
  it("is under a minute: half of it in a server's memory, half in the CDN and browser together", async () => {
    expect(await names()).toEqual(["Yugo"]);
    mocks.models.push({ id: 11, make_id: 1, name: "Florida" });
    expect(await names()).toEqual(["Yugo"]);
    expect(mocks.reads).toBe(1);
    vi.advanceTimersByTime(30_000);
    expect(await names()).toEqual(["Yugo", "Florida"]);
    expect(CAR_LIST_CACHE["Cache-Control"]).toBe("public, max-age=30, s-maxage=30");
  });

  it("is read again at once where the list was changed, with the shared copy cleared for every other server", async () => {
    expect(await names()).toEqual(["Yugo"]);
    mocks.models.push({ id: 11, make_id: 1, name: "Florida" });
    carListChanged();
    expect(mocks.revalidateTag).toHaveBeenCalledExactlyOnceWith("vehicle-catalog", { expire: 0 });
    expect(await names()).toEqual(["Yugo", "Florida"]);
  });
});
