import { describe, expect, it } from "vitest";

import { timeLeftSaid } from "./format";

const now = Date.parse("2026-12-16T12:00:00Z");
const later = (ms: number) => now + ms;
const MIN = 60_000;
const HOUR = 60 * MIN;

describe("time left, in words (Tuner 6.3a)", () => {
  it("minutes under an hour, never zero", () => {
    expect(timeLeftSaid(later(20 * 1000), now)).toBe("1 minute");
    expect(timeLeftSaid(later(45 * MIN + 30_000), now)).toBe("45 minutes");
  });

  it("hours up to two days, rounded down", () => {
    expect(timeLeftSaid(later(HOUR), now)).toBe("1 hour");
    expect(timeLeftSaid(later(20 * HOUR + 59 * MIN), now)).toBe("20 hours");
    expect(timeLeftSaid(later(48 * HOUR), now)).toBe("48 hours");
  });

  it("days past two days", () => {
    expect(timeLeftSaid(later(49 * HOUR), now)).toBe("2 days");
    expect(timeLeftSaid(later(7 * 24 * HOUR), now)).toBe("7 days");
  });

  it("nothing once the moment has passed, or for a date it can't read", () => {
    expect(timeLeftSaid(now, now)).toBeNull();
    expect(timeLeftSaid(later(-HOUR), now)).toBeNull();
    expect(timeLeftSaid("not a date", now)).toBeNull();
  });

  it("takes the ISO string a database row gives", () => {
    expect(timeLeftSaid("2026-12-17T08:00:00Z", now)).toBe("20 hours");
  });
});
