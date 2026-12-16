import { describe, expect, it } from "vitest";

import { dateSaid } from "./format";

describe("dateSaid, the app's short date (7.2d)", () => {
  const now = new Date("2026-12-16T15:00:00Z");
  it("says month then day, without the year this year", () => {
    expect(dateSaid("2026-12-11T10:00:00Z", "UTC", now)).toBe("Dec 11");
  });
  it("adds the year once it isn't this one", () => {
    expect(dateSaid("2025-11-24T10:00:00Z", "UTC", now)).toBe("Nov 24, 2025");
  });
  it("goes by the reader's zone", () => {
    // 02:30 UTC on Dec 12 is still Dec 11 in Los Angeles.
    expect(dateSaid("2026-12-12T02:30:00Z", "America/Los_Angeles", now)).toBe("Dec 11");
  });
});
