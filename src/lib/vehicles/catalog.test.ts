import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A car staff add shows in the picker within a minute, not when a day's copy runs out. */

type Model = { id: number; make_id: number; name: string; aliases?: string[] };
const mocks = vi.hoisted(() => ({ revalidateTag: vi.fn(), models: [] as Model[], away: [] as Model[], awayFails: false, reads: 0 }));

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
        limit: async () =>
          table === "catalog_models"
            ? mocks.awayFails
              ? { data: null, error: { code: "57014" } }
              : { data: [...mocks.away], error: null }
            : { data: [{ id: 1, name: "Zastava", popularity_decile: null, picker_order: null }], error: null },
        range: async () => {
          if (table === "catalog_models") mocks.reads += 1;
          return { data: [...mocks.models], error: null };
        },
      };
      return query;
    },
  }),
}));

import { CAR_LIST_CACHE, carListChanged, findTypedCar, getPickerModels } from "./catalog";

const names = async () => (await getPickerModels(1)).map((model) => model.name);

beforeEach(() => {
  vi.useFakeTimers();
  mocks.models = [{ id: 10, make_id: 1, name: "Yugo" }];
  mocks.away = [];
  mocks.awayFails = false;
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

describe("a car typed by hand that is in the list", () => {
  it("is the listed car when the words are exactly its make and model", async () => {
    expect(await findTypedCar(" zastava ", "YUGO")).toEqual({ makeId: 1, make: "Zastava", modelId: 10, model: "Yugo" });
    expect(await findTypedCar("Zastava", "Yugo 55")).toBeNull();
    expect(await findTypedCar("Lada", "Yugo")).toBeNull();
    expect(await findTypedCar("Zastava", " ")).toBeNull();
  });

  it("is the listed car too when the picker leaves it out for not being a US car, by its name or another name for it", async () => {
    mocks.away = [{ id: 20, make_id: 1, name: "Skala 55", aliases: ["Yugo Skala"] }];
    expect(await findTypedCar("Zastava", "skala-55")).toEqual({ makeId: 1, make: "Zastava", modelId: 20, model: "Skala 55" });
    expect(await findTypedCar("Zastava", "Yugo Skala")).toEqual({ makeId: 1, make: "Zastava", modelId: 20, model: "Skala 55" });
    // The picker still doesn't offer it.
    expect(await names()).toEqual(["Yugo"]);
  });

  it("is saved as typed when the rows left out can't be read", async () => {
    mocks.away = [{ id: 20, make_id: 1, name: "Skala 55" }];
    mocks.awayFails = true;
    expect(await findTypedCar("Zastava", "Skala 55")).toBeNull();
  });
});
