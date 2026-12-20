import { beforeEach, describe, expect, it, vi } from "vitest";

/** Add a car, a car's Manage page and the VIN: what each one saves about which car it is. */
const db = vi.hoisted(() => ({
  writes: [] as { table: string; kind: "insert" | "update"; row: Record<string, unknown> }[],
  car: { slug: "m3", make: "BMW", model: "M3 Competition", catalog_make_id: 1 as number | null, catalog_model_id: 10 as number | null },
}));
const { decodeVinResult, findNamedCar, allowAction } = vi.hoisted(() => ({ decodeVinResult: vi.fn(), findNamedCar: vi.fn(), allowAction: vi.fn() }));

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`went to ${to}`);
  },
}));
vi.mock("@/lib/revalidate", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ capture: vi.fn() }));
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/media-lifecycle", () => ({ deleteMediaIfUnreferenced: vi.fn(), finalizeMediaUrls: vi.fn(), scheduleMediaCleanup: vi.fn() }));
vi.mock("@/lib/media-public-copies", () => ({ schedulePublicPhotoSync: vi.fn() }));
vi.mock("@/lib/rate-limit", async (load) => ({ ...(await load<object>()), allowAction }));
vi.mock("@/lib/vehicles/vpic", () => ({
  decodeVinResult,
  decodeVin: async (vin: string) => {
    const result = await decodeVinResult(vin);
    return result.status === "ok" ? result.decoded : null;
  },
}));
vi.mock("@/lib/vehicles/catalog", () => ({
  findNamedCar,
  // Exactly a listed car's words, as the list compares them: capitals aside.
  findTypedCar: async (make: string, model: string) => {
    const words = `${make} ${model}`.toLowerCase();
    return words === "bmw m3" ? { makeId: 1, make: "BMW", modelId: 10, model: "M3" } : words === "toyota supra" ? { makeId: 2, make: "Toyota", modelId: 20, model: "Supra" } : null;
  },
  resolveCatalogSelection: async (make: number, model: number) =>
    make === 1 && model === 10 ? { make: "BMW", model: "M3" } : make === 2 && model === 20 ? { make: "Toyota", model: "Supra" } : null,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "owner" } } }) },
    rpc: async () => ({ data: null, error: null }),
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        insert: (row: Record<string, unknown>) => (db.writes.push({ table, kind: "insert", row }), query),
        update: (row: Record<string, unknown>) => (db.writes.push({ table, kind: "update", row }), query),
        single: async () => ({ data: { id: "car-1" }, error: null }),
        maybeSingle: async () => ({ data: { id: "car-1", ...db.car }, error: null }),
      };
      return query;
    },
  }),
}));

import { createCar, readVin, updateCar } from "./actions";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};
const VIN = "WBSWD93508PX00000";
const read = { make: "Bmw", model: "M3", year: 2008, trim: "Base", engine: "4.0L 8cyl", drivetrain: "RWD", bodyClass: "Coupe" };

beforeEach(() => {
  db.writes = [];
  vi.clearAllMocks();
  allowAction.mockResolvedValue(true);
  decodeVinResult.mockResolvedValue({ status: "ok", decoded: read });
});

describe("Add a car", () => {
  it("saves a listed car with the list's names and ids", async () => {
    await expect(createCar({}, form({ catalog_make_id: "1", catalog_model_id: "10", make: "x", year: "2003" }))).rejects.toThrow("/garage/car-1/edit");
    expect(db.writes[0].row).toMatchObject({ make: "BMW", model: "M3", year: 2003, catalog_make_id: 1, catalog_model_id: 10, identity_source: "picker", vin: null });
    expect(decodeVinResult).not.toHaveBeenCalled();
  });

  it("saves a car that isn't listed as its words, with no ids", async () => {
    await expect(createCar({}, form({ make: "Lada", model: "Niva" }))).rejects.toThrow("/garage/car-1/edit");
    expect(db.writes[0].row).toMatchObject({ make: "Lada", model: "Niva", catalog_make_id: null, catalog_model_id: null, identity_source: "manual" });
  });

  it("saves a car typed by hand as the listed car when the words are exactly its make and model", async () => {
    await expect(createCar({}, form({ make: "toyota", model: "supra" }))).rejects.toThrow("/garage/car-1/edit");
    expect(db.writes[0].row).toMatchObject({ make: "Toyota", model: "Supra", catalog_make_id: 2, catalog_model_id: 20 });
  });

  it("adds what the VIN knows, and the year only when none was given", async () => {
    await expect(createCar({}, form({ catalog_make_id: "1", catalog_model_id: "10", vin: VIN.toLowerCase() }))).rejects.toThrow();
    expect(db.writes[0].row).toMatchObject({ vin: VIN, year: 2008, trim: "Base", identity_source: "vin", catalog_model_id: 10 });
    decodeVinResult.mockResolvedValue({ status: "unavailable" });
    await expect(createCar({}, form({ catalog_make_id: "1", catalog_model_id: "10", vin: VIN, year: "2009" }))).rejects.toThrow();
    expect(db.writes[1].row).toMatchObject({ vin: VIN, year: 2009, trim: null, vin_decoded_at: null, identity_source: "picker" });
  });

  it("saves nothing without a car, or with a VIN of the wrong length", async () => {
    expect(await createCar({}, form({ year: "2003" }))).toHaveProperty("error");
    expect(await createCar({}, form({ make: "BMW", vin: "123" }))).toHaveProperty("error");
    expect(db.writes).toEqual([]);
  });
});

describe("changing a car on its Manage page", () => {
  it("leaves the car's words and ids out of the save when the car is the same", async () => {
    expect(await updateCar({}, form({ id: "car-1", catalog_make_id: "1", catalog_model_id: "10", make: "BMW", model: "M3 Competition", year: "2021" }))).toEqual({ ok: "Changes saved." });
    for (const column of ["make", "model", "catalog_make_id", "catalog_model_id", "identity_source"]) expect(db.writes[0].row).not.toHaveProperty(column);
    expect(db.writes[0].row).toMatchObject({ year: 2021 });
  });

  it("takes another listed car whole, and writes its ids so the old generation is dropped", async () => {
    await updateCar({}, form({ id: "car-1", catalog_make_id: "2", catalog_model_id: "20" }));
    expect(db.writes[0].row).toMatchObject({ make: "Toyota", model: "Supra", catalog_make_id: 2, catalog_model_id: 20, identity_source: "picker" });
  });

  it("clears the ids of a car typed by hand, however close its words are", async () => {
    await updateCar({}, form({ id: "car-1", make: "BMW", model: "M3 CS" }));
    expect(db.writes[0].row).toMatchObject({ make: "BMW", model: "M3 CS", catalog_make_id: null, catalog_model_id: null, identity_source: "manual" });
  });

  it("takes the listed car when the words typed by hand are exactly its make and model", async () => {
    await updateCar({}, form({ id: "car-1", make: "Toyota", model: "Supra" }));
    expect(db.writes[0].row).toMatchObject({ make: "Toyota", model: "Supra", catalog_make_id: 2, catalog_model_id: 20, identity_source: "picker" });
  });
});

describe("Fill in the car from its VIN", () => {
  it("answers with the listed car and saves nothing", async () => {
    findNamedCar.mockResolvedValue({ makeId: 1, make: "BMW", modelId: 10, model: "M3" });
    expect(await readVin(` ${VIN.toLowerCase()} `)).toEqual({ car: { listed: true, makeId: 1, make: "BMW", modelId: 10, model: "M3" }, year: 2008, said: "The VIN says 2008 Bmw M3." });
    expect(decodeVinResult).toHaveBeenCalledWith(VIN);
    expect(db.writes).toEqual([]);
  });

  it("asks for the model when the list names it another way", async () => {
    decodeVinResult.mockResolvedValue({ status: "ok", decoded: { ...read, model: "328i" } });
    findNamedCar.mockResolvedValue({ makeId: 1, make: "BMW", modelId: null, model: null });
    expect(await readVin(VIN)).toMatchObject({ car: { listed: true, modelId: null }, said: expect.stringContaining("Now choose its model.") });
  });

  it("types the words in for a make that isn't listed", async () => {
    findNamedCar.mockResolvedValue(null);
    expect(await readVin(VIN)).toMatchObject({ car: { listed: false, make: "Bmw", model: "M3" } });
  });

  it("tells a lookup that is down from a VIN nothing was found for, and stops at the limit", async () => {
    decodeVinResult.mockResolvedValue({ status: "unavailable" });
    expect(await readVin(VIN)).toEqual({ error: expect.stringContaining("right now") });
    decodeVinResult.mockResolvedValue({ status: "undecoded" });
    expect(await readVin(VIN)).toEqual({ error: expect.stringContaining("Nothing was found") });
    allowAction.mockResolvedValue(false);
    decodeVinResult.mockClear();
    expect(await readVin(VIN)).toHaveProperty("error");
    expect(decodeVinResult).not.toHaveBeenCalled();
  });
});
