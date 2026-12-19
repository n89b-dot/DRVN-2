import { describe, expect, it, vi } from "vitest";

import { readCarIdentity } from "./car-identity";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};
const list = () => vi.fn(async (makeId: number, modelId: number) => (makeId === 1 && modelId === 10 ? { make: "BMW", model: "M3" } : null));
const M3 = { catalog_make_id: 1, catalog_model_id: 10 };

describe("a saved car is a row of the list or it isn't listed", () => {
  it("takes the list's own names with the ids, whatever words came along", async () => {
    expect(await readCarIdentity(form({ catalog_make_id: "1", catalog_model_id: "10", make: "Lada", model: "Niva" }), list())).toEqual({
      identity: { make: "BMW", model: "M3", ...M3 },
    });
  });

  it("gives typed words no ids, even when they name a listed car", async () => {
    const listed = list();
    expect(await readCarIdentity(form({ catalog_make_id: "", catalog_model_id: "", make: " BMW ", model: "M3  Competition" }), listed, M3)).toEqual({
      identity: { make: "BMW", model: "M3 Competition", catalog_make_id: null, catalog_model_id: null },
    });
    expect(listed).not.toHaveBeenCalled();
  });

  it("leaves a car alone when it is the one already stored", async () => {
    const listed = list();
    expect(await readCarIdentity(form({ catalog_make_id: "1", catalog_model_id: "10" }), listed, M3)).toEqual({ identity: null });
    expect(listed).not.toHaveBeenCalled();
  });

  it("takes a make alone for a car that isn't listed, and nothing less", async () => {
    expect(await readCarIdentity(form({ make: "Lada" }), list())).toMatchObject({ identity: { make: "Lada", model: null } });
    expect(await readCarIdentity(form({ model: "Niva" }), list())).toHaveProperty("error");
    expect(await readCarIdentity(form({}), list())).toHaveProperty("error");
  });

  it("refuses a make with no model, and ids the list doesn't have", async () => {
    expect(await readCarIdentity(form({ catalog_make_id: "1", make: "BMW" }), list())).toHaveProperty("error");
    expect(await readCarIdentity(form({ catalog_make_id: "1", catalog_model_id: "99" }), list())).toHaveProperty("error");
  });
});
