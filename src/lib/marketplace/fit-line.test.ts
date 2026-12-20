import { describe, expect, it } from "vitest";

import { explainMatch, firstFit, fitLine, type PartFit } from "./fitment";

const m4 = { year: 2022, make: "BMW", model: "M4" };
const fit = (kind: PartFit["kind"], car: PartFit["car"] = m4): PartFit => ({ kind, car });

describe("the fit line on a part card says only what the listing's own fitment shows (FT-1 to FT-4)", () => {
  it("says each row of the PRD's table in its words", () => {
    expect(fitLine(fit("seller_stated"))).toEqual({ text: "Fits your 2022 BMW M4", stated: true });
    expect(fitLine(fit("source_model"))).toEqual({ text: "Same model as yours, check it fits", stated: false });
    expect(fitLine(fit("year_needed", { ...m4, year: null }))).toEqual({ text: "Add your car's year to check", stated: false });
    expect(fitLine(fit("outside_years"))).toEqual({ text: "Listed for other years", stated: false });
    expect(fitLine(fit("unknown"))).toBeNull();
    expect(fitLine(null)).toBeNull();
  });

  it("claims a fit only when the seller listed the car", () => {
    for (const kind of ["source_model", "year_needed", "outside_years", "unknown"] as const) {
      expect(fitLine(fit(kind))?.stated ?? false).toBe(false);
      expect(fitLine(fit(kind))?.text ?? "").not.toMatch(/^Fits/);
    }
  });

  it("says nothing from a shared make alone (FT-4)", () => {
    for (const kind of ["seller_stated", "source_model", "year_needed", "outside_years"] as const) {
      expect(fitLine(fit(kind, { year: 2022, make: "BMW", model: null }))).toBeNull();
    }
  });

  it("names a car with no year without one", () => {
    expect(fitLine(fit("seller_stated", { ...m4, year: null }))?.text).toBe("Fits your BMW M4");
  });

  it("follows the rule from the seller's rows to the words", () => {
    const claims = [{ make: "BMW", model: "M4", year_start: 2021, year_end: 2024 }];
    const line = (car: PartFit["car"], source: { make: string; model: string } | null = null) =>
      fitLine({ kind: explainMatch(car, claims, source).kind, car })?.text ?? null;
    expect(line(m4)).toBe("Fits your 2022 BMW M4");
    expect(line({ ...m4, year: null })).toBe("Add your car's year to check");
    expect(line({ ...m4, year: 2018 })).toBe("Listed for other years");
    expect(line({ year: 2022, make: "BMW", model: "M3" })).toBeNull();
    // Off the same model, the seller listed nothing for it: described, not claimed.
    const off = (car: PartFit["car"]) => fitLine({ kind: explainMatch(car, [], { make: "BMW", model: "M3" }).kind, car })?.text ?? null;
    expect(off({ year: 2003, make: "BMW", model: "M3" })).toBe("Same model as yours, check it fits");
    // The same make is not the same car.
    expect(off({ year: 2003, make: "BMW", model: "M5" })).toBeNull();
  });

  it("picks the first car a part is for, else the first a year rules on", () => {
    const cars = [{ year: 2003, make: "BMW", model: "M3" }, m4];
    expect(firstFit(cars, (car) => (car.model === "M4" ? "seller_stated" : "outside_years"))).toEqual({ kind: "seller_stated", car: m4 });
    expect(firstFit(cars, (car) => (car.model === "M4" ? "year_needed" : "outside_years"))).toEqual({ kind: "outside_years", car: cars[0] });
    expect(firstFit(cars, () => "unknown")).toBeNull();
  });

  it("where the page has named the car, a stated fit says only Fits; the rest are unchanged", () => {
    expect(fitLine({ kind: "seller_stated", car: m4 }, { carNamed: true })).toEqual({ text: "Fits", stated: true });
    expect(fitLine({ kind: "source_model", car: m4 }, { carNamed: true })?.text).toBe("Same model as yours, check it fits");
    expect(fitLine({ kind: "seller_stated", car: m4 })?.text).toMatch(/^Fits your /);
  });
});
