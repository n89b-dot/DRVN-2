import { describe, expect, it } from "vitest";

import { addressProblem, stateRequired } from "./address";

describe("one rule for when an address needs a state", () => {
  it("needs one in the United States, Canada and Australia, however the code is typed", () => {
    for (const country of ["US", "CA", "AU", "us", " ca "]) expect(stateRequired(country), country).toBe(true);
  });

  it("needs none anywhere else, or before a country is chosen", () => {
    for (const country of ["GB", "DE", "JP", "", null, undefined]) expect(stateRequired(country), String(country)).toBe(false);
  });
});

describe("what is wrong with an address's state and ZIP code", () => {
  it("passes a US address with both", () => {
    expect(addressProblem({ country: "US", state: "NV", postalCode: "89501" })).toBeNull();
  });

  it("refuses a US address with no state", () => {
    expect(addressProblem({ country: "US", state: "  ", postalCode: "89501" })).toBe("State is required for an address in this country.");
    expect(addressProblem({ country: "CA", state: null, postalCode: "M5V 2T6" })).toBe("State is required for an address in this country.");
  });

  it("passes an address elsewhere with no state, and a postal code with letters", () => {
    expect(addressProblem({ country: "GB", state: null, postalCode: "M1 3HE" })).toBeNull();
  });

  it("refuses an address with no ZIP code, in any country", () => {
    expect(addressProblem({ country: "US", state: "NV", postalCode: " " })).toBe("ZIP code is required.");
    expect(addressProblem({ country: "GB", state: null, postalCode: null })).toBe("ZIP code is required.");
  });

  it("refuses a ZIP code longer than 20 characters", () => {
    expect(addressProblem({ country: "GB", state: null, postalCode: "1".repeat(21) })).toBe("Keep the ZIP code to 20 characters or fewer.");
    expect(addressProblem({ country: "GB", state: null, postalCode: "1".repeat(20) })).toBeNull();
  });
});
