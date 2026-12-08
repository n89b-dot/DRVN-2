import { describe, expect, it } from "vitest";

import { recommendationEvidence } from "./recommendations";

const golf = { make: "Volkswagen", model: "Golf R" };

describe("what a recommended card says about the member's car (PRD FT-2, FT-3)", () => {
  it("says Fits only for a seller-stated fit", () => {
    const card = recommendationEvidence("seller_stated", golf);
    expect(card.match_evidence?.kind).toBe("seller_stated");
    expect(card.fits_car_name).toBe("Volkswagen Golf R");
  });

  it("describes a part off the same model and never calls it a fit", () => {
    const card = recommendationEvidence("source_model", golf);
    expect(card.match_evidence?.kind).toBe("source_model");
    expect(card.match_evidence?.label).toBe("From the same vehicle model · Volkswagen Golf R");
    expect(card.fits_car_name).toBeNull();
  });

  it("says nothing about a car for the co-save and popularity picks, or without a car", () => {
    for (const kind of ["saved_alike", "popular", null, undefined, "Fits your Volkswagen Golf R"]) {
      expect(recommendationEvidence(kind, golf)).toEqual({ match_evidence: null, fits_car_name: null });
    }
    expect(recommendationEvidence("seller_stated", null)).toEqual({ match_evidence: null, fits_car_name: null });
  });
});
