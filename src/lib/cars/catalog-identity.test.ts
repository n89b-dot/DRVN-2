import { describe, expect, it, vi } from "vitest";

import { nextCatalogIds } from "./catalog-identity";

const BMW = 1, M330I = 10, M3 = 11, TOYOTA = 2, SUPRA = 20;
const catalogue = () => ({
  match: vi.fn(async (make: string, model: string | null) => {
    const m = make.toLowerCase(), n = (model ?? "").toLowerCase();
    if (m === "bmw") return { makeId: BMW, modelId: n === "330i" ? M330I : n === "m3" ? M3 : null };
    if (m === "toyota") return { makeId: TOYOTA, modelId: n === "supra" ? SUPRA : null };
    return { makeId: null, modelId: null };
  }),
  modelName: vi.fn(async (id: number) => ({ [M330I]: "330i", [M3]: "M3", [SUPRA]: "Supra" })[id] ?? null),
});
const bmw330i = { make: "BMW", model: "330i", makeId: BMW, modelId: M330I };

describe("a saved car's catalogue ids never name a vehicle its words don't (6.2b)", () => {
  it("keeps the ids when the make and model are unchanged, ignoring case and spaces", async () => {
    const c = catalogue();
    expect(await nextCatalogIds(bmw330i, { make: " bmw ", model: "330I" }, c)).toEqual({});
    expect(c.match).not.toHaveBeenCalled();
  });

  it("takes the new ids when the new words name a catalogue vehicle", async () => {
    expect(await nextCatalogIds(bmw330i, { make: "Toyota", model: "Supra" }, catalogue())).toEqual({ catalog_make_id: TOYOTA, catalog_model_id: SUPRA });
    expect(await nextCatalogIds(bmw330i, { make: "BMW", model: "M3" }, catalogue())).toEqual({ catalog_make_id: BMW, catalog_model_id: M3 });
  });

  it("keeps the ids when the same make's model only gains words (M3 to M3 Competition)", async () => {
    const m3 = { make: "BMW", model: "M3", makeId: BMW, modelId: M3 };
    expect(await nextCatalogIds(m3, { make: "BMW", model: "M3  Competition" }, catalogue())).toEqual({});
  });

  it("clears both ids when the words name nothing the catalogue knows", async () => {
    // The 330i retyped as a Toyota the catalogue has no model for.
    expect(await nextCatalogIds(bmw330i, { make: "Toyota", model: "Supra MkIV hand built" }, catalogue())).toEqual({ catalog_make_id: null, catalog_model_id: null });
    // The same make, but a model that isn't the old one with words added.
    expect(await nextCatalogIds(bmw330i, { make: "BMW", model: "Z4" }, catalogue())).toEqual({ catalog_make_id: null, catalog_model_id: null });
    // The old model's name inside a longer word is another model.
    const m3 = { make: "BMW", model: "M3", makeId: BMW, modelId: M3 };
    expect(await nextCatalogIds(m3, { make: "BMW", model: "M340i" }, catalogue())).toEqual({ catalog_make_id: null, catalog_model_id: null });
    // A make the catalogue doesn't have at all.
    expect(await nextCatalogIds(bmw330i, { make: "Datsun", model: "240Z" }, catalogue())).toEqual({ catalog_make_id: null, catalog_model_id: null });
  });

  it("writes catalog_model_id whenever the model changes or clears, so the generation trigger drops the old model's generation", async () => {
    // car_generation_before_write runs on an update OF catalog_model_id and
    // keeps a generation only when it belongs to the new catalog_model_id.
    const changed = await nextCatalogIds(bmw330i, { make: "Toyota", model: "Supra" }, catalogue());
    const cleared = await nextCatalogIds(bmw330i, { make: "Datsun", model: "240Z" }, catalogue());
    expect(changed).toHaveProperty("catalog_model_id", SUPRA);
    expect(cleared).toHaveProperty("catalog_model_id", null);
    expect(await nextCatalogIds(bmw330i, { make: "BMW", model: "330i" }, catalogue())).not.toHaveProperty("catalog_model_id");
  });

  it("matches a car the catalogue didn't know once its words name a catalogue vehicle, and leaves it alone otherwise", async () => {
    const typed = { make: "BMW", model: "330 i", makeId: null, modelId: null };
    expect(await nextCatalogIds(typed, { make: "BMW", model: "330i" }, catalogue())).toEqual({ catalog_make_id: BMW, catalog_model_id: M330I });
    expect(await nextCatalogIds(typed, { make: "BMW", model: "330 i" }, catalogue())).toEqual({});
    // A make id alone stays while the make does, and goes when it changes.
    const makeOnly = { make: "BMW", model: "Isetta", makeId: BMW, modelId: null };
    expect(await nextCatalogIds(makeOnly, { make: "BMW", model: "Isetta 300" }, catalogue())).toEqual({});
    expect(await nextCatalogIds(makeOnly, { make: "Messerschmitt", model: "KR200" }, catalogue())).toEqual({ catalog_make_id: null, catalog_model_id: null });
  });
});
