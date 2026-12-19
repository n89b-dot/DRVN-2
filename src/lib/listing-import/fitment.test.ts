import { beforeEach, describe, expect, it, vi } from "vitest";

const { matchCatalogByName } = vi.hoisted(() => ({ matchCatalogByName: vi.fn() }));
vi.mock("@/lib/vehicles/catalog", () => ({ matchCatalogByName }));

import { resolveImportFitments } from "./fitment";
import { parseExtraction, type ListingImportExtraction } from "./schema";

const advert = (...cars: [string, string][]) =>
  ({
    rawFitmentMentions: cars.map((car) => car.join(" ")),
    candidateFitments: cars.map(([make, model]) => ({ make, model, year_start: 2001, year_end: 2006, sourceText: `${make} ${model}`, confidence: 1 })),
    needsReview: [],
  }) as unknown as ListingImportExtraction;

beforeEach(() => {
  matchCatalogByName.mockImplementation(async (make: string, model: string) => ({ makeId: make === "BMW" ? 1 : null, modelId: make === "BMW" && model === "M3" ? 10 : null }));
});

describe("what an imported advert says a part fits", () => {
  it("makes a row of a car the list has, with its ids, and leaves the rest as words", async () => {
    expect(await resolveImportFitments(advert(["BMW", "M3"], ["BMW", "E46"], ["Lada", "Niva"]))).toEqual({
      rows: [{ make: "BMW", model: "M3", year_start: 2001, year_end: 2006, catalog_make_id: 1, catalog_model_id: 10 }],
      unresolved: ["BMW E46", "Lada Niva"],
    });
  });

  it("claims nothing when the list can't be read", async () => {
    matchCatalogByName.mockRejectedValue(new Error("down"));
    expect(await resolveImportFitments(advert(["BMW", "M3"]))).toEqual({ rows: [], unresolved: ["BMW M3"] });
  });

  it("keeps the ids through storage, only as a pair", () => {
    const stored = { isSalePost: true, title: "Coilovers", ...advert(), resolvedFitments: [{ make: "BMW", model: "M3", catalog_make_id: 1, catalog_model_id: 10 }, { make: "BMW", model: "M5", catalog_make_id: 1 }] };
    expect(parseExtraction(stored)?.resolvedFitments).toEqual([
      { make: "BMW", model: "M3", year_start: null, year_end: null, catalog_make_id: 1, catalog_model_id: 10 },
      { make: "BMW", model: "M5", year_start: null, year_end: null },
    ]);
  });
});
