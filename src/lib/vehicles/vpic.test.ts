import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));

import { decodeVin, decodeVinResult } from "./vpic";

const VIN = "WBSWD93508PX00000";
const answers = (results: Record<string, string>[] | null) =>
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: results !== null, json: async () => ({ Count: 1, Results: results }) })));
afterEach(() => vi.unstubAllGlobals());

describe("reading a VIN", () => {
  it("says what the car is, in words a person would write", async () => {
    answers([{ Make: "BMW", Model: "M3", ModelYear: "2008", DisplacementL: "3.999", EngineCylinders: "8", BodyClass: "Coupe" }]);
    expect(await decodeVin(VIN)).toEqual({ make: "Bmw", model: "M3", year: 2008, trim: null, engine: "4.0L 8cyl", drivetrain: null, bodyClass: "Coupe" });
  });

  it("tells a registry that is down from a VIN it can't place", async () => {
    answers(null);
    expect(await decodeVinResult(VIN)).toEqual({ status: "unavailable" });
    answers([{ Make: "", ModelYear: "" }]);
    expect(await decodeVinResult(VIN)).toEqual({ status: "undecoded" });
  });
});
