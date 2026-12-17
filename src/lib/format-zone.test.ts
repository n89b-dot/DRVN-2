import { describe, expect, it } from "vitest";

import { dayIn, dayTimeIn } from "./format";

// 2:30 in the morning of Dec 19 in UTC is the evening of Dec 18 in New York.
const LATE = "2026-12-19T02:30:00Z";
const NOW = new Date("2026-12-16T12:00:00Z");

describe("a date or a deadline in the reader's zone (review of #342)", () => {
  it("a day is the reader's day", () => {
    expect(dayIn(LATE, "America/New_York", NOW)).toBe("Dec 18");
    expect(dayIn(LATE, "Europe/London", NOW)).toBe("Dec 19");
  });

  it("with the zone not known, a day is UTC's, with no label", () => {
    expect(dayIn(LATE, null, NOW)).toBe("Dec 19");
  });

  it("a time is the reader's; with the zone not known it is UTC's and says so", () => {
    expect(dayTimeIn(LATE, "America/New_York")).toBe("Dec 18, 9:30 PM");
    expect(dayTimeIn(LATE, null)).toBe("Dec 19, 2:30 AM UTC");
  });

});
