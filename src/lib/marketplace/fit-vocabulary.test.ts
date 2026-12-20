import { describe, expect, it } from "vitest";

import { explainMatch, fitIsStated, matchEvidence, matchEvidenceForCar, shownForCar, type MatchEvidence } from "./fitment";

const golf = { make: "Volkswagen", model: "Golf R" };
const KINDS: MatchEvidence["kind"][] = ["seller_stated", "source_model", "year_needed", "outside_years", "unknown"];

describe("the fit vocabulary (PRD FT-1 to FT-4)", () => {
  it("FT-2: a part whose stated years do not cover the car is never a fit, even off the same model", () => {
    const claim = { ...golf, year_start: 2010, year_end: 2013 };
    const evidence = explainMatch({ ...golf, year: 2018 }, [claim], golf);
    expect(evidence.kind).toBe("outside_years");
    expect(fitIsStated(evidence)).toBe(false);
    expect(shownForCar(evidence)).toBe(false);
  });

  it("FT-2: a seller-stated fit covers the car's year, and only that is called a fit", () => {
    const claim = { ...golf, year_start: 2015, year_end: 2019 };
    const evidence = explainMatch({ ...golf, year: 2018 }, [claim], null);
    expect(evidence.kind).toBe("seller_stated");
    expect(fitIsStated(evidence)).toBe(true);
    expect(shownForCar(evidence)).toBe(true);
  });

  it("FT-4: a shared make and model alone is shown for the car but never called a fit", () => {
    const evidence = explainMatch({ ...golf, year: 2018 }, [], golf);
    expect(evidence.kind).toBe("source_model");
    expect(shownForCar(evidence)).toBe(true);
    expect(fitIsStated(evidence)).toBe(false);
    expect(evidence.label).not.toMatch(/\bfits?\b/i);
    expect(matchEvidenceForCar("source_model", golf).label).toBe("From the same vehicle model · Volkswagen Golf R");
  });

  it("FT-1: explainMatch writes every kind's words from the one vocabulary", () => {
    const year = { ...golf, year_start: 2015, year_end: 2019 };
    const cases: [MatchEvidence, MatchEvidence][] = [
      [explainMatch({ ...golf, year: 2018 }, [year], null), matchEvidence("seller_stated")],
      [explainMatch({ make: "Volkswagen", model: null, year: null }, [{ ...golf, year_start: null, year_end: null }], null), matchEvidence("seller_stated", false)],
      [explainMatch({ ...golf, year: 2018 }, [], golf), matchEvidence("source_model")],
      [explainMatch({ ...golf, year: null }, [year], golf), matchEvidence("year_needed")],
      [explainMatch({ ...golf, year: 2022 }, [year], golf), matchEvidence("outside_years")],
      [explainMatch(null, [year], golf), matchEvidence("unknown")],
    ];
    for (const [got, vocabulary] of cases) expect(got).toEqual(vocabulary);
    // Only a seller-stated fit may be worded as a fit; no kind says "Fits".
    for (const kind of KINDS) {
      expect(matchEvidence(kind).label).not.toMatch(/^fits\b/i);
      expect(fitIsStated({ kind })).toBe(kind === "seller_stated");
    }
  });
});
