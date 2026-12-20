import { describe, expect, it } from "vitest";

import { noticeDays } from "./notice-days";

const at = (iso: string) => ({ created_at: iso });

describe("notices grouped by the reader's days (7.2d)", () => {
  const now = new Date("2026-12-16T15:00:00Z");

  it("groups Today, Yesterday and Earlier, leaving out an empty group", () => {
    const groups = noticeDays([at("2026-12-16T14:02:00Z"), at("2026-12-15T09:00:00Z"), at("2026-12-09T10:00:00Z")], now, "UTC");
    expect(groups.map((g) => g.label)).toEqual(["Today", "Yesterday", "Earlier"]);
    expect(noticeDays([at("2026-12-09T10:00:00Z")], now, "UTC").map((g) => g.label)).toEqual(["Earlier"]);
  });

  it("says a clock time today and yesterday, never a weekday, and the date before", () => {
    const [today, yesterday, earlier] = noticeDays([at("2026-12-16T14:02:00Z"), at("2026-12-15T09:15:00Z"), at("2026-12-09T10:00:00Z")], now, "UTC");
    expect(today.rows[0].when).toMatch(/2:02/);
    expect(yesterday.rows[0].when).toMatch(/9:15/);
    expect(yesterday.rows[0].when).not.toMatch(/Mon|Tue|Wed/);
    expect(earlier.rows[0].when).toBe("Dec 9");
  });

  it("adds the year once it isn't this one", () => {
    expect(noticeDays([at("2025-11-30T10:00:00Z")], now, "UTC")[0].rows[0].when).toBe("Nov 30, 2025");
  });

  it("uses the reader's day, not the server's", () => {
    // 02:00 UTC on the 16th is still the 15th in Los Angeles.
    const late = new Date("2026-12-16T02:30:00Z");
    expect(noticeDays([at("2026-12-16T02:00:00Z")], late, "UTC")[0].label).toBe("Today");
    expect(noticeDays([at("2026-12-15T23:00:00Z")], late, "America/Los_Angeles")[0].label).toBe("Today");
    expect(noticeDays([at("2026-12-15T07:00:00Z")], late, "America/Los_Angeles")[0].label).toBe("Yesterday");
  });
});
